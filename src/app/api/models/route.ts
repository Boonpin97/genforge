import { NextRequest, NextResponse } from "next/server";
import {
  readConfig,
  serviceLabel,
  serviceReady,
  toPublic,
  updateConfig,
} from "@/lib/config";
import { ApiErrorLike, errorStatus } from "@/lib/errors";
import {
  DEFAULT_BASE_URLS,
  DEFAULT_MODELS,
  blankModel,
  type GenforgeConfig,
  type ModelEntry,
  type ModelKind,
  type ProviderId,
  type Roles,
} from "@/lib/model-catalog";
import {
  sanitizeCustomApi,
  sanitizePolicy,
  sanitizePricing,
  sanitizeTemplate,
} from "@/lib/model-sanitize";
import { templateProblems } from "@/lib/custom-api-shared";

export const dynamic = "force-dynamic";

const PROVIDERS: ProviderId[] = ["dashscope", "dsglobal", "openrouter", "tokenplan"];
const ID_RE = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._:-]+)?$/;

type ModelPatch = {
  id?: unknown;
  enabled?: unknown;
  label?: unknown;
  notes?: unknown;
  policy?: unknown;
  pricing?: unknown;
  reset?: unknown;
  remove?: unknown;
  template?: unknown;
};

type CustomApiPatch = {
  id?: unknown;
  label?: unknown;
  baseUrl?: unknown;
  apiKey?: unknown;
  authHeader?: unknown;
  authPrefix?: unknown;
  headers?: unknown;
  remove?: unknown;
};

type Body = {
  providers?: Partial<Record<ProviderId, { apiKey?: unknown; baseUrl?: unknown }>>;
  roles?: Partial<Record<keyof Roles, unknown>>;
  defaults?: { video?: unknown; image?: unknown };
  customApis?: CustomApiPatch[];
  models?: ModelPatch[];
  add?: {
    id?: unknown;
    kind?: unknown;
    label?: unknown;
    policy?: unknown;
    pricing?: unknown;
    notes?: unknown;
    customApi?: unknown;
    template?: unknown;
  };
};

function bad(message: string): never {
  throw new ApiErrorLike("BadRequest", message);
}

function applyModelPatch(c: GenforgeConfig, patch: ModelPatch): void {
  if (typeof patch.id !== "string") bad("Each model change needs an id.");
  const idx = c.models.findIndex((m) => m.id === patch.id);
  if (idx < 0) bad(`Unknown model ${patch.id}.`);
  const current = c.models[idx];
  if (patch.remove === true) {
    if (!current.custom) bad(`${current.label} is a built-in model — turn it off instead.`);
    c.models.splice(idx, 1);
    return;
  }
  let next: ModelEntry = { ...current };
  if (patch.reset === true) {
    const def = DEFAULT_MODELS.find((d) => d.id === current.id);
    if (def) next = { ...structuredClone(def), enabled: current.enabled };
  }
  if (typeof patch.label === "string" && patch.label.trim())
    next.label = patch.label.trim().slice(0, 60);
  if (typeof patch.notes === "string") next.notes = patch.notes.trim().slice(0, 2000) || undefined;
  if (patch.policy !== undefined)
    next = { ...next, policy: sanitizePolicy(next, patch.policy) } as ModelEntry;
  if (patch.pricing !== undefined) next.pricing = sanitizePricing(patch.pricing);
  if (patch.template !== undefined) {
    if (next.provider !== "custom" || !next.api) bad(`${next.label} does not use a custom API.`);
    const template = sanitizeTemplate(patch.template, next.kind);
    const problems = templateProblems(template, next.kind);
    if (problems.length) bad(problems.join(" "));
    next = { ...next, api: { ...next.api, template } };
  }
  if (typeof patch.enabled === "boolean") next.enabled = patch.enabled;
  c.models[idx] = next;
}

export async function GET() {
  try {
    return NextResponse.json(toPublic(await readConfig()));
  } catch (err) {
    if (err instanceof ApiErrorLike)
      return NextResponse.json(err.toApiError(), { status: errorStatus(err) });
    throw err;
  }
}

export async function PUT(req: NextRequest) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { code: "BadRequest", message: "Invalid JSON body." },
      { status: 400 }
    );
  }
  try {
    const updated = await updateConfig((c) => {
      if (body.providers) {
        for (const p of PROVIDERS) {
          const v = body.providers[p];
          if (!v) continue;
          if (v.apiKey === null) c.providers[p].apiKey = "";
          else if (typeof v.apiKey === "string" && v.apiKey.trim()) {
            if (/\s/.test(v.apiKey.trim())) bad("An API key cannot contain spaces.");
            c.providers[p].apiKey = v.apiKey.trim();
          }
          if (typeof v.baseUrl === "string") {
            const url = v.baseUrl.trim().replace(/\/+$/, "");
            if (url && !/^https:\/\/[^\s]+$/i.test(url)) bad("Base URLs must start with https://");
            c.providers[p].baseUrl = url || DEFAULT_BASE_URLS[p];
          }
        }
      }
      if (body.roles)
        for (const k of ["director", "rewrite", "appearance"] as const) {
          const v = body.roles[k];
          if (typeof v !== "string") continue;
          const m = c.models.find((x) => x.id === v && x.kind === "text");
          if (!m) bad(`${v} is not a writing model.`);
          if (k === "appearance" && m.kind === "text" && !m.policy.vision)
            bad(`${m.label} cannot read images, so it cannot describe characters.`);
          c.roles[k] = v;
        }
      if (body.defaults)
        for (const k of ["video", "image"] as const) {
          const v = body.defaults[k];
          if (typeof v !== "string") continue;
          if (!c.models.some((x) => x.id === v && x.kind === k)) bad(`${v} is not ${k === "video" ? "a video" : "an image"} model.`);
          c.defaults[k] = v;
        }
      for (const patch of body.customApis || []) {
        const id = typeof patch.id === "string" ? patch.id.trim().toLowerCase() : "";
        const idx = c.customApis.findIndex((a) => a.id === id);
        if (patch.remove === true) {
          if (idx < 0) bad(`Unknown custom API ${id}.`);
          if (c.models.some((m) => m.api?.customApi === id))
            bad("Remove the models that use this API first.");
          c.customApis.splice(idx, 1);
          continue;
        }
        const current = idx >= 0 ? c.customApis[idx] : null;
        const merged = {
          ...(current ?? { id, label: id, baseUrl: "", apiKey: "", authHeader: "Authorization", authPrefix: "Bearer ", headers: {} }),
        };
        if (typeof patch.label === "string") merged.label = patch.label;
        if (typeof patch.baseUrl === "string") {
          const url = patch.baseUrl.trim().replace(/\/+$/, "");
          if (!/^https?:\/\/[^\s]+$/i.test(url)) bad("The base URL must start with https:// (or http:// for a local server).");
          merged.baseUrl = url;
        }
        if (patch.apiKey === null) merged.apiKey = "";
        else if (typeof patch.apiKey === "string" && patch.apiKey.trim()) {
          if (/\s/.test(patch.apiKey.trim())) bad("An API key cannot contain spaces.");
          merged.apiKey = patch.apiKey.trim();
        }
        if (typeof patch.authHeader === "string") merged.authHeader = patch.authHeader.trim();
        if (typeof patch.authPrefix === "string") merged.authPrefix = patch.authPrefix;
        if (patch.headers !== undefined) {
          if (!patch.headers || typeof patch.headers !== "object" || Array.isArray(patch.headers))
            bad("Extra headers must be a JSON object of name: value.");
          merged.headers = patch.headers as Record<string, string>;
        }
        const clean = sanitizeCustomApi(merged);
        if (!clean) bad("Custom API ids use lowercase letters, digits and dashes (up to 40).");
        if (!clean.baseUrl) bad("Add the API's base URL.");
        if (idx >= 0) c.customApis[idx] = clean;
        else c.customApis.push(clean);
      }
      if (body.add) {
        const id = typeof body.add.id === "string" ? body.add.id.trim() : "";
        const kind = body.add.kind as ModelKind;
        const customApi = typeof body.add.customApi === "string" ? body.add.customApi : "";
        if (!ID_RE.test(id))
          bad(customApi ? "Model ids use letters, digits, dots, dashes and at most one /." : "Model ids look like vendor/model (OpenRouter) or a DashScope model name.");
        if (!["video", "image", "text"].includes(kind)) bad("Pick video, image or writing for the new model.");
        if (c.models.some((m) => m.id === id)) bad(`${id} is already in the list.`);
        let api;
        if (customApi) {
          if (!c.customApis.some((a) => a.id === customApi)) bad(`Unknown custom API ${customApi}.`);
          const template = sanitizeTemplate(body.add.template, kind);
          const problems = templateProblems(template, kind);
          if (problems.length) bad(problems.join(" "));
          api = { customApi, template };
        }
        const blank = blankModel(
          kind,
          id,
          typeof body.add.label === "string" ? body.add.label.trim().slice(0, 60) : undefined,
          api
        );
        const entry = {
          ...blank,
          policy: sanitizePolicy(blank, body.add.policy),
          pricing:
            body.add.pricing !== undefined ? sanitizePricing(body.add.pricing) : blank.pricing,
          notes:
            typeof body.add.notes === "string" ? body.add.notes.slice(0, 2000) : undefined,
        } as ModelEntry;
        c.models.push(entry);
      }
      for (const patch of body.models || []) applyModelPatch(c, patch);
      for (const m of c.models)
        if (m.enabled && !serviceReady(c, m)) {
          const touched = (body.models || []).some((p) => p.id === m.id && p.enabled === true);
          if (touched)
            bad(
              m.provider === "custom"
                ? `${m.label}'s custom API is missing or has no base URL.`
                : `Add the ${serviceLabel(c, m)} API key before turning on ${m.label}.`
            );
        }
    });
    return NextResponse.json(toPublic(updated));
  } catch (err) {
    if (err instanceof ApiErrorLike)
      return NextResponse.json(err.toApiError(), { status: errorStatus(err) });
    return NextResponse.json(
      { code: "InternalError", message: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
