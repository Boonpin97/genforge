import { NextRequest, NextResponse } from "next/server";
import { ApiErrorLike, errorStatus } from "@/lib/errors";
import { requireModel } from "@/lib/config";
import { checkVideo } from "@/lib/policy-check";
import { retryRequest, sendVideo, timeSeed } from "@/lib/video-retry";
import type { MediaPayload } from "@/lib/types";

export const maxDuration = 300;

type Body = {
  prompt?: string;
  model?: string;
  images?: string[];
  firstFrame?: string;
  lastFrame?: string;
  duration?: number;
  ratio?: string;
  resolution?: string;
  audio?: boolean;
  seed?: number;
  retry?: { id?: string; max?: number | null };
};

const isImageUrl = (u: unknown): u is string =>
  typeof u === "string" && (/^https?:/i.test(u) || /^data:image\//i.test(u));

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
  try {
    const entry = await requireModel((body.model || "").trim(), "video");
    if (entry.provider !== "custom")
      throw new ApiErrorLike("BadRequest", `${entry.label} does not use a custom API.`);
    const urls = (body.images || []).filter(isImageUrl);
    const first = isImageUrl(body.firstFrame) ? body.firstFrame : undefined;
    const last = isImageUrl(body.lastFrame) ? body.lastFrame : undefined;
    const media: Pick<MediaPayload, "type" | "url">[] = [
      ...urls.map((url) => ({ type: "reference_image" as const, url })),
      ...(first ? [{ type: "first_frame" as const, url: first }] : []),
      ...(last ? [{ type: "last_frame" as const, url: last }] : []),
    ];
    checkVideo(entry, {
      prompt,
      duration: body.duration,
      resolution: body.resolution,
      ratio: body.ratio,
      media,
      refVideoSec: 0,
    });
    const seed = typeof body.seed === "number" ? body.seed : body.retry ? timeSeed() : undefined;
    const vars: Record<string, unknown> = {
      prompt,
      images: urls.length ? urls : undefined,
      image: urls[0] ?? first,
      first_frame: first,
      last_frame: last,
      duration: typeof body.duration === "number" && body.duration > 0 ? body.duration : undefined,
      ratio: body.ratio,
      resolution: body.resolution,
      audio: typeof body.audio === "boolean" && entry.policy.audio ? body.audio : undefined,
      seed,
    };
    const request = { service: "custom" as const, path: entry.id, json: vars };
    const sent = await sendVideo(request);
    if (!sent.ok) return NextResponse.json(sent.error, { status: sent.status });
    const retry = await retryRequest(
      body.retry,
      seed,
      request,
      sent.taskId,
      !entry.policy.seed
    );
    return NextResponse.json({
      taskId: sent.taskId,
      status: "PENDING",
      requestId: null,
      provider: "custom",
      retry,
    });
  } catch (err) {
    if (err instanceof ApiErrorLike) return NextResponse.json(err.toApiError(), { status: errorStatus(err) });
    return NextResponse.json(
      { code: "InternalError", message: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
