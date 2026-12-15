import { NextRequest, NextResponse } from "next/server";
import { hasOssMedia, type DashService } from "@/lib/dashscope";
import { ApiErrorLike, errorStatus } from "@/lib/errors";
import { requireModel } from "@/lib/config";
import { checkVideo } from "@/lib/policy-check";
import { editStyle, upstreamModelId } from "@/lib/model-catalog";
import type { MediaPayload, MediaType } from "@/lib/types";
import { retryRequest, seedSentFor, sendVideo, timeSeed } from "@/lib/video-retry";

export const maxDuration = 60;

const REFERENCE_TYPES: MediaType[] = [
  "video",
  "reference_image",
  "reference_video",
  "reference_audio",
];
const FRAME_TYPES: MediaType[] = ["first_frame", "last_frame"];
const ALLOWED_TYPES = new Set<string>([...REFERENCE_TYPES, ...FRAME_TYPES]);

type Body = {
  prompt?: string;
  model?: string;
  media?: MediaPayload[];
  resolution?: string;
  ratio?: string;
  duration?: number;
  taskType?: string;
  keepAudio?: boolean;
  audio?: boolean;
  promptExtend?: boolean;
  watermark?: boolean;
  seed?: number;
  retry?: { id?: string; max?: number | null };
};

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
  const media = (body.media || []).filter(
    (m) =>
      m &&
      ALLOWED_TYPES.has(m.type) &&
      typeof m.url === "string" &&
      m.url.length > 0
  );

  if (!prompt && media.length === 0) {
    return NextResponse.json(
      { code: "BadRequest", message: "Either a prompt or reference media is required." },
      { status: 400 }
    );
  }
  const hasFrames = media.some((m) => FRAME_TYPES.includes(m.type));
  const hasRefs = media.some((m) => REFERENCE_TYPES.includes(m.type));
  if (hasFrames && hasRefs) {
    return NextResponse.json(
      {
        code: "BadRequest",
        message:
          "first_frame/last_frame cannot be combined with reference_image/reference_video/reference_audio in the same request.",
      },
      { status: 400 }
    );
  }
  try {
    const entry = await requireModel(body.model, "video");
    if (entry.provider === "openrouter")
      throw new ApiErrorLike("BadRequest", `${entry.label} is an OpenRouter model.`);
    const model = upstreamModelId(entry);
    const provider: DashService =
      entry.provider === "tokenplan"
        ? "tokenplan"
        : entry.provider === "alibaba-global"
          ? "dsglobal"
          : "dashscope";
    const policy = entry.policy;
    const style = editStyle(entry);
    const isHH = style === "happyhorse";
    const taskType = isHH
      ? "edit"
      : body.taskType === "edit" || body.taskType === "extend"
        ? body.taskType
        : null;
    if (media.some((m) => m.type === "video") && !isHH)
      throw new ApiErrorLike("BadRequest", `${entry.label} takes the clip as a reference video.`);
    if (taskType) {
      if (!style) throw new ApiErrorLike("BadRequest", `${entry.label} cannot edit or extend a video.`);
      if (taskType === "extend" && style !== "happywan")
        throw new ApiErrorLike("BadRequest", `${entry.label} cannot extend a video.`);
      if (hasFrames)
        throw new ApiErrorLike("BadRequest", "Edit and extend take a source video, not frames.");
      const sourceType = isHH ? "video" : "reference_video";
      if (media.filter((m) => m.type === sourceType).length !== 1)
        throw new ApiErrorLike(
          "BadRequest",
          `${taskType === "edit" ? "Edit" : "Extend"} needs exactly one source video.`
        );
      if (isHH && media.some((m) => m.type === "reference_video" || m.type === "reference_audio"))
        throw new ApiErrorLike("BadRequest", `${entry.label} takes one video plus reference images only.`);
      body.ratio = "adaptive";
      if (taskType === "edit") body.duration = -1;
    }
    checkVideo(entry, {
      prompt,
      duration: isHH ? undefined : body.duration,
      resolution: body.resolution,
      ratio: body.ratio,
      media,
      refVideoSec: media
        .filter((m) => m.type === "reference_video" || m.type === "video")
        .reduce((s, m) => s + (Number(m.durationSec) || 0), 0),
    });

    const input: Record<string, unknown> = {};
    if (prompt) input.prompt = prompt;
    if (media.length) {
      input.media = media.map(({ type, url }) => ({ type, url }));
    }

    const parameters: Record<string, unknown> = {
      resolution: body.resolution || policy.resolutions[policy.resolutions.length - 1],
    };
    const seed = typeof body.seed === "number" ? body.seed : body.retry ? timeSeed() : undefined;
    const sendSeed = seed !== undefined && seedSentFor(provider, policy.seed);
    if (isHH) {
      parameters.watermark = policy.watermark && Boolean(body.watermark);
      if (sendSeed) parameters.seed = seed;
      parameters.audio_setting = body.keepAudio === false ? "auto" : "origin";
    }
    const ratioFollowsInput =
      policy.ratios.length === 1 && policy.ratios[0] === "adaptive";
    if (!isHH) {
      if (!ratioFollowsInput) parameters.ratio = body.ratio || policy.ratios[0];
      if (model.startsWith("wan")) parameters.prompt_extend = body.promptExtend === true;
      if (entry.provider === "tokenplan") {
        if (policy.watermark) parameters.watermark = Boolean(body.watermark);
      } else {
        parameters.watermark = policy.watermark && Boolean(body.watermark);
      }
      if (typeof body.duration === "number") parameters.duration = body.duration;
      if (typeof body.audio === "boolean" && policy.audio) parameters.audio = body.audio;
      if (sendSeed) parameters.seed = seed;
      if (taskType && style === "happywan") parameters.reference_task_type = taskType;
    }

    const headers: Record<string, string> = {
      "X-DashScope-Async": "enable",
    };
    if (hasOssMedia(media)) {
      headers["X-DashScope-OssResourceResolve"] = "enable";
    }

    const request = {
      service: provider,
      path: "/api/v1/services/aigc/video-generation/video-synthesis",
      headers,
      json: { model, input, parameters },
    };
    const sent = await sendVideo(request);
    if (!sent.ok) return NextResponse.json(sent.error, { status: sent.status });

    const retry = await retryRequest(
      body.retry,
      seed,
      request,
      sent.taskId,
      !policy.seed
    );
    return NextResponse.json({
      taskId: sent.taskId,
      status: sent.status,
      requestId: sent.requestId,
      provider,
      retry,
    });
  } catch (err) {
    if (err instanceof ApiErrorLike) {
      return NextResponse.json(err.toApiError(), { status: errorStatus(err) });
    }
    return NextResponse.json(
      {
        code: "InternalError",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
