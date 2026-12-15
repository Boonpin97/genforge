import { NextRequest, NextResponse } from "next/server";
import { ApiErrorLike, errorStatus } from "@/lib/errors";
import { buildRewriteUserPrompt, fillLooks } from "@/lib/rewrite";
import { chat, type ChatContent } from "@/lib/chat";
import {
  rewriteSystemPrompt,
  skillFor,
  splitNotes,
  type SkillId,
} from "@/lib/skills";
import { getModel, roleModel } from "@/lib/config";
import { estimateText, priced } from "@/lib/estimate";
import {
  createRewriteJob,
  latestOpenRewriteJob,
  patchRewriteJob,
} from "@/lib/rewrite-jobs";
import { recordDirectorRun } from "@/lib/analytics";
import type { RewriteJob, RewriteSettings, SavedLook } from "@/lib/types";

export const maxDuration = 120;

type Body = {
  prompt?: string;
  inventory?: unknown;
  sig?: unknown;
  thinking?: unknown;
  keepLooks?: unknown;
  looks?: unknown;
  projectId?: string | null;
  model?: unknown;
  editing?: unknown;
  settings?: unknown;
  images?: unknown;
};

type RewriteImage = { label: string; url: string };

const MAX_IMAGES = 10;
const MAX_IMAGE_CHARS = 1_500_000;
const SETTING_KEYS: (keyof RewriteSettings)[] = [
  "model",
  "task",
  "duration",
  "ratio",
  "resolution",
  "audio",
];

function readSettings(raw: unknown): RewriteSettings | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: RewriteSettings = {};
  for (const k of SETTING_KEYS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, 120);
  }
  return Object.keys(out).length ? out : undefined;
}

function readLooks(raw: unknown): SavedLook[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedLook[] = [];
  for (const x of raw) {
    if (!x || typeof x !== "object") continue;
    const { name, description } = x as Record<string, unknown>;
    if (typeof name === "string" && name.trim() && typeof description === "string" && description.trim())
      out.push({ name: name.trim().slice(0, 120), description: description.trim().slice(0, 4000) });
    if (out.length >= 20) break;
  }
  return out;
}

function readImages(raw: unknown): RewriteImage[] {
  if (!Array.isArray(raw)) return [];
  const out: RewriteImage[] = [];
  for (const x of raw) {
    if (!x || typeof x !== "object") continue;
    const { label, url } = x as Record<string, unknown>;
    if (
      typeof label === "string" &&
      label.trim() &&
      typeof url === "string" &&
      url.startsWith("data:image/") &&
      url.length <= MAX_IMAGE_CHARS
    )
      out.push({ label: label.trim().slice(0, 80), url });
    if (out.length >= MAX_IMAGES) break;
  }
  return out;
}

async function runRewrite(job: RewriteJob, images: RewriteImage[]): Promise<void> {
  try {
    const entry = await getModel(job.model);
    if (!entry || entry.kind !== "text") {
      await patchRewriteJob(job.id, {
        status: "failed",
        error: `${job.model} is no longer a writing model in the config.`,
      });
      return;
    }
    const skill: SkillId = job.skill === "happywan" ? "happywan" : "wan3";
    const system = await rewriteSystemPrompt(skill, { keepLooks: job.keepLooks });
    const text = buildRewriteUserPrompt(job.prompt, job.inventory, job.settings);
    const seen = entry.policy.vision ? images : [];
    const content: ChatContent = seen.length
      ? [
          { type: "text", text },
          ...seen.flatMap((img) => [
            { type: "text" as const, text: `${img.label}:` },
            { type: "image_url" as const, image_url: { url: img.url } },
          ]),
        ]
      : text;
    const res = await chat(
      entry,
      [
        { role: "system", content: system.prompt },
        { role: "user", content },
      ],
      {
        temperature: 0.4,
        maxTokens: system.fromSkill && skill === "happywan" ? 8000 : 4000,
        enableThinking: job.thinking,
      }
    );

    if (!res.ok) {
      await patchRewriteJob(job.id, { status: "failed", error: res.error.message });
      return;
    }

    const split = splitNotes(res.text || "");
    const notes = split.notes;
    const rewrote = job.keepLooks ? fillLooks(split.body, job.looks ?? []) : split.body;
    if (!rewrote) {
      await patchRewriteJob(job.id, {
        status: "failed",
        error: "Model returned success but no rewritten prompt.",
      });
      return;
    }

    const usage = res.usage;
    const estimate = priced(entry, res.cost ?? estimateText(entry, usage));

    await patchRewriteJob(job.id, {
      status: "succeeded",
      rewrote,
      notes: notes || undefined,
      skill: system.fromSkill ? skill : "builtin",
      estimate,
    });

    await recordDirectorRun({
      model: job.model,
      premise: job.prompt,
      estimate,
      tokens: usage
        ? (usage.input_tokens || 0) + (usage.output_tokens || 0)
        : null,
      kind: "rewrite",
      projectId: job.projectId,
    }).catch(() => null);
  } catch (err) {
    const message =
      err instanceof ApiErrorLike
        ? err.toApiError().message
        : err instanceof Error
          ? err.message
          : String(err);
    await patchRewriteJob(job.id, { status: "failed", error: message });
  }
}

export async function GET(req: NextRequest) {
  const project = req.nextUrl.searchParams.get("project");
  const projectId = !project || project === "none" ? null : project;
  const job = await latestOpenRewriteJob(projectId);
  return NextResponse.json({ job });
}

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { code: "BadRequest", message: "Invalid JSON body." },
      { status: 400 }
    );
  }

  const prompt = (body.prompt || "").trim();
  if (!prompt) {
    return NextResponse.json(
      { code: "BadRequest", message: "A prompt is required." },
      { status: 400 }
    );
  }
  const inventory = Array.isArray(body.inventory)
    ? body.inventory.filter((x): x is string => typeof x === "string" && x.trim() !== "")
    : [];

  let model: string;
  try {
    model = (await roleModel("rewrite")).id;
  } catch (err) {
    if (err instanceof ApiErrorLike)
      return NextResponse.json(err.toApiError(), { status: errorStatus(err) });
    throw err;
  }

  const videoEntry =
    typeof body.model === "string" ? await getModel(body.model) : undefined;
  const images = readImages(body.images);
  const job = await createRewriteJob({
    prompt,
    inventory,
    sig: typeof body.sig === "string" ? body.sig : "",
    model,
    thinking: body.thinking === true,
    keepLooks: body.keepLooks === true,
    looks: body.keepLooks === true ? readLooks(body.looks) : [],
    skill:
      body.editing === true
        ? "happywan"
        : skillFor(videoEntry?.kind === "video" ? videoEntry : undefined),
    settings: readSettings(body.settings),
    imageCount: images.length,
    projectId: typeof body.projectId === "string" ? body.projectId : null,
  });

  void runRewrite(job, images);

  return NextResponse.json({ job }, { status: 202 });
}
