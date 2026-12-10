import { NextRequest, NextResponse } from "next/server";
import { ApiErrorLike } from "@/lib/errors";
import {
  errorResult,
  resultResponse,
  startImageJob,
  type ImageRunResult,
} from "@/lib/image-jobs";
import { requireModel } from "@/lib/config";
import { checkImage } from "@/lib/policy-check";
import { estimateImage, priced } from "@/lib/estimate";
import { runCustomToResult } from "@/lib/custom-api";

export const maxDuration = 300;

type Body = {
  prompt?: string;
  model?: string;
  images?: string[];
  size?: string;
  n?: number;
  seed?: number;
  negativePrompt?: string;
  assetId?: string;
};

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ code: "BadRequest", message: "Invalid JSON body." }, { status: 400 });
  }
  const prompt = (body.prompt || "").trim();
  if (!prompt)
    return NextResponse.json({ code: "BadRequest", message: "Prompt is required." }, { status: 400 });
  const refs = (body.images || []).filter(
    (u) => typeof u === "string" && (u.startsWith("data:") || /^https?:\/\//i.test(u))
  );
  const n = Math.max(1, Number(body.n) || 1);

  let run: () => Promise<ImageRunResult>;
  try {
    const entry = await requireModel(body.model, "image");
    if (entry.provider !== "custom")
      throw new ApiErrorLike("BadRequest", `${entry.label} does not use a custom API.`);
    checkImage(entry, { refs, n, prompt, negativePrompt: body.negativePrompt, size: body.size });
    run = async () => {
      const images: string[] = [];
      let cost: number | null = null;
      for (let i = 0; i < n; i++) {
        const r = await runCustomToResult(entry, {
          prompt,
          negative_prompt: body.negativePrompt || undefined,
          images: refs.length ? refs : undefined,
          image: refs[0],
          size: body.size && body.size !== "auto" ? body.size.replace("*", "x") : undefined,
          n: 1,
          seed: typeof body.seed === "number" ? body.seed : undefined,
        });
        if (!r.ok) {
          if (images.length) break;
          return { ok: false, status: r.status, error: r.error };
        }
        images.push(r.result);
        if (r.cost !== null) cost = (cost ?? 0) + r.cost;
      }
      return {
        ok: true,
        images,
        usage: null,
        requestId: null,
        estimate: priced(entry, cost ?? estimateImage(entry, { count: images.length })),
      };
    };
  } catch (err) {
    return resultResponse(errorResult(err));
  }

  if (typeof body.assetId === "string" && body.assetId) return startImageJob(body.assetId, run);
  try {
    return resultResponse(await run());
  } catch (err) {
    return resultResponse(errorResult(err));
  }
}
