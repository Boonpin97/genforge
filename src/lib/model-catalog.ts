export type ModelKind = "video" | "image" | "text";

export type ModelProvider = "alibaba" | "alibaba-global" | "openrouter" | "tokenplan" | "custom";

export type ProviderId = "dashscope" | "dsglobal" | "openrouter" | "tokenplan";

export type ServiceId = ProviderId | "custom";

export type ApiTemplate = {
  method: "POST" | "GET" | "PUT";
  path: string;
  body: string;
  mode: "sync" | "async";
  resultPath: string;
  resultIsBase64: boolean;
  textPath: string;
  taskIdPath: string;
  pollUrl: string;
  pollUrlPath: string;
  statusPath: string;
  doneValues: string[];
  failedValues: string[];
  errorPath: string;
  costPath: string;
};

export type ModelApi = { customApi: string; template: ApiTemplate };

export type CustomApi = {
  id: string;
  label: string;
  baseUrl: string;
  apiKey: string;
  authHeader: string;
  authPrefix: string;
  headers: Record<string, string>;
};

export type PublicCustomApi = Omit<CustomApi, "apiKey"> & {
  hasKey: boolean;
  last4: string | null;
};

export type DefaultModels = { video: string; image: string };

export type FrameType = "first_frame" | "last_frame";

export type DurationPolicy = { min: number; max: number } | { values: number[] };

export type VideoRefPolicy = {
  minImages: number;
  maxImages: number;
  maxVideos: number;
  maxVideoTotalSec: number;
  maxAudio: number;
  maxAudioSec: number;
  maxImageMB: number;
  minImageSide: number;
  maxImageSide: number;
  maxImageAspect: number;
  minClipSec: number;
  maxVideoMB: number;
  maxAudioMB: number;
  videoCountsTowardDuration: boolean;
  totalBudgetSec: number;
  framesExclusiveWithRefs: boolean;
};

export type VideoPolicy = {
  durations: DurationPolicy;
  longestDurationOnly: string[];
  firstFrameRequired: boolean;
  maxPromptChars: number;
  smartDuration: boolean;
  resolutions: string[];
  ratios: string[];
  audio: boolean;
  frames: FrameType[];
  refs: VideoRefPolicy;
  watermark: boolean;
  seed: boolean;
};

export type ImagePolicy = {
  maxRefs: number;
  maxRefMB: number;
  minRefSide: number;
  maxRefSide: number;
  maxRefAspect: number;
  refNoAlpha: boolean;
  maxN: number;
  sizes: string[];
  textOnlySizes: string[];
  maxPromptChars: number;
  maxNegativeChars: number;
  negativePrompt: boolean;
  promptExtend: boolean;
  watermark: boolean;
  seed: boolean;
};

export type TextPolicy = {
  vision: boolean;
  maxTokens: number;
};

export type ModelPricing = {
  perSecond?: Record<string, number>;
  perSecondNoAudio?: Record<string, number>;
  perImage?: Record<string, number>;
  perInputImage?: Record<string, number>;
  per1KInput?: number;
  per1KOutput?: number;
  free?: boolean;
};

type Base = {
  id: string;
  label: string;
  provider: ModelProvider;
  upstreamId?: string;
  enabled: boolean;
  pricing: ModelPricing;
  notes?: string;
  deprecated?: boolean;
  custom?: boolean;
  api?: ModelApi;
};

export type VideoModel = Base & { kind: "video"; policy: VideoPolicy };
export type ImageModel = Base & { kind: "image"; policy: ImagePolicy };
export type TextModel = Base & { kind: "text"; policy: TextPolicy };
export type ModelEntry = VideoModel | ImageModel | TextModel;

export type Roles = { director: string; rewrite: string; appearance: string };

export type ProviderConfig = { apiKey: string; baseUrl: string };

export type GenforgeConfig = {
  version: 2;
  providers: Record<ProviderId, ProviderConfig>;
  customApis: CustomApi[];
  roles: Roles;
  defaults: DefaultModels;
  models: ModelEntry[];
};

export type PublicProvider = {
  hasKey: boolean;
  last4: string | null;
  baseUrl: string;
};

export type PublicModel = ModelEntry & {
  resolvedProvider: ServiceId;
  available: boolean;
};

export type PublicConfig = {
  providers: Record<ProviderId, PublicProvider>;
  customApis: PublicCustomApi[];
  roles: Roles;
  defaults: DefaultModels;
  models: PublicModel[];
};

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  dashscope: "Alibaba DashScope",
  dsglobal: "Alibaba DashScope (Global)",
  openrouter: "OpenRouter",
  tokenplan: "Alibaba Token Plan",
};

export const DEFAULT_BASE_URLS: Record<ProviderId, string> = {
  dashscope: "https://dashscope-intl.aliyuncs.com",
  dsglobal: "https://dashscope-intl.aliyuncs.com",
  openrouter: "https://openrouter.ai/api/v1",
  tokenplan: "https://token-plan.ap-southeast-1.maas.aliyuncs.com",
};

export function resolveProvider(m: Pick<ModelEntry, "provider">): ServiceId {
  if (m.provider === "custom") return "custom";
  if (m.provider === "openrouter") return "openrouter";
  if (m.provider === "tokenplan") return "tokenplan";
  if (m.provider === "alibaba-global") return "dsglobal";
  return "dashscope";
}

export function upstreamModelId(m: Pick<ModelEntry, "id" | "upstreamId">): string {
  return m.upstreamId || m.id;
}

export function isOpenRouterId(id: string): boolean {
  return id.includes("/");
}

export function durationBounds(d: DurationPolicy): { min: number; max: number } {
  if ("values" in d) {
    const v = [...d.values].sort((a, b) => a - b);
    return { min: v[0] ?? 1, max: v[v.length - 1] ?? 1 };
  }
  return { min: d.min, max: d.max };
}

export function durationAllowed(d: DurationPolicy, sec: number): boolean {
  if ("values" in d) return d.values.includes(sec);
  return sec >= d.min && sec <= d.max;
}

export function longestDurationReasons(
  longestDurationOnly: string[],
  req: { resolution?: string; refImages: number; lastFrame: boolean }
): string[] {
  const rules = longestDurationOnly.map((r) => r.toLowerCase());
  const out: string[] = [];
  if (req.resolution && rules.includes(req.resolution.toLowerCase()))
    out.push(req.resolution);
  if (req.refImages > 0 && rules.includes("refs")) out.push("reference images");
  if (req.lastFrame && rules.includes("last_frame")) out.push("a last frame");
  return out;
}

export function snapDuration(d: DurationPolicy, sec: number, cap?: number): number {
  if ("values" in d) {
    const vals = [...d.values]
      .sort((a, b) => a - b)
      .filter((v) => cap === undefined || v <= cap);
    if (!vals.length) return durationBounds(d).min;
    return vals.reduce((best, v) =>
      Math.abs(v - sec) < Math.abs(best - sec) ? v : best
    );
  }
  const max = cap === undefined ? d.max : Math.min(d.max, cap);
  return Math.min(Math.max(sec, d.min), Math.max(d.min, max));
}

export function rateFor(
  table: Record<string, number> | undefined,
  key?: string
): number | undefined {
  if (!table) return undefined;
  if (key) {
    const k = key.toLowerCase();
    for (const [name, v] of Object.entries(table))
      if (name.toLowerCase() === k) return v;
  }
  return table.default;
}

export function policySummary(m: ModelEntry): string {
  if (m.kind === "video") {
    const p = m.policy;
    const d = p.durations;
    const parts = [
      "values" in d ? `${d.values.join(", ")}s` : `${d.min}–${d.max}s`,
      p.resolutions.length > 1
        ? `${p.resolutions[0]}–${p.resolutions[p.resolutions.length - 1]}`
        : p.resolutions[0] || "",
    ];
    if (p.audio) parts.push("audio");
    if (p.frames.length === 2) parts.push("first and last frame");
    else if (p.frames.length === 1) parts.push("first frame");
    const refs: string[] = [];
    if (p.refs.maxImages) refs.push(`${p.refs.maxImages} images`);
    if (p.refs.maxVideos) refs.push(`${p.refs.maxVideos} videos`);
    if (p.refs.maxAudio) refs.push("audio");
    parts.push(refs.length ? `refs: ${refs.join(", ")}` : "no reference media");
    if (p.refs.videoCountsTowardDuration && p.refs.maxVideos)
      parts.push(`reference video counts toward ${p.refs.totalBudgetSec}s`);
    return parts.filter(Boolean).join(", ");
  }
  if (m.kind === "image") {
    const p = m.policy;
    return [
      p.maxRefs ? `${p.maxRefs} reference images` : "text only",
      `up to ${p.maxN} per run`,
      p.negativePrompt ? "negative prompt" : "",
      p.seed ? "seed" : "",
    ]
      .filter(Boolean)
      .join(", ");
  }
  return [m.policy.vision ? "reads images" : "text only", `${m.policy.maxTokens} max output tokens`].join(", ");
}

const WAN_RATIOS = ["adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];
const WIDE_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "9:21"];
const QWEN_SIZES = ["auto", "1333*750", "750*1333", "1155*866", "866*1155", "1000*1000"];
const OR_SIZES = ["auto", "1333*750", "750*1333", "1155*866", "866*1155", "1000*1000"];

function orRefs(
  maxImages: number,
  limits: Partial<VideoRefPolicy> = {}
): VideoRefPolicy {
  return {
    minImages: 0,
    maxImages,
    maxVideos: 0,
    maxVideoTotalSec: 0,
    maxAudio: 0,
    maxAudioSec: 0,
    maxImageMB: 20,
    minImageSide: 0,
    maxImageSide: 0,
    maxImageAspect: 0,
    minClipSec: 0,
    maxVideoMB: 0,
    maxAudioMB: 0,
    videoCountsTowardDuration: false,
    totalBudgetSec: 0,
    framesExclusiveWithRefs: false,
    ...limits,
  };
}

const OR_REF_NOTE =
  "OpenRouter's video API takes images only, so reference video and audio are not sent even where the vendor supports them.";

function orVideo(
  id: string,
  label: string,
  policy: Omit<
    VideoPolicy,
    | "smartDuration"
    | "watermark"
    | "refs"
    | "longestDurationOnly"
    | "firstFrameRequired"
    | "maxPromptChars"
  > & {
    maxImages: number;
    limits?: Partial<VideoRefPolicy>;
    longestDurationOnly?: string[];
    maxPromptChars?: number;
  },
  pricing: ModelPricing,
  extra: Partial<Base> = {}
): VideoModel {
  const { maxImages, limits, longestDurationOnly, maxPromptChars, ...rest } = policy;
  return {
    id,
    label,
    kind: "video",
    provider: "openrouter",
    enabled: false,
    policy: {
      ...rest,
      longestDurationOnly: longestDurationOnly ?? [],
      firstFrameRequired: false,
      maxPromptChars: maxPromptChars ?? 0,
      smartDuration: false,
      watermark: false,
      refs: orRefs(maxImages, limits),
    },
    pricing,
    ...extra,
    notes: [extra.notes, OR_REF_NOTE].filter(Boolean).join(" "),
  };
}

const WAN_IMAGE_NOTE =
  "Frames cannot be mixed with reference media. Images (references and frames) must be 240–8000px per side and no wider than 8:1 — smaller ones are upscaled and larger ones downscaled at submit. Prompts up to 20,000 characters.";

const GLOBAL_NOTE =
  "Runs on the DashScope (Global) key: a workspace created with the Global deployment scope (Tokyo, or Singapore for Wan), priced lower than International because inference may run anywhere, including the Chinese mainland. Images and frames only: Global workspaces have no temporary upload for reference video and audio.";

function wan(
  id: string,
  label: string,
  pricing: ModelPricing,
  provider: "alibaba" | "alibaba-global" | "tokenplan" = "alibaba",
  extra: Partial<Base> = {}
): VideoModel {
  const tokenPlan = provider === "tokenplan";
  const global = provider === "alibaba-global";
  const imagesOnly = tokenPlan || global;
  return {
    id,
    label,
    kind: "video",
    provider,
    enabled: !imagesOnly,
    policy: {
      durations: { min: 2, max: 30 },
      longestDurationOnly: [],
      firstFrameRequired: false,
      maxPromptChars: 20000,
      smartDuration: true,
      resolutions: ["480P", "720P", "1080P"],
      ratios: WAN_RATIOS,
      audio: true,
      frames: ["first_frame", "last_frame"],
      refs: {
        minImages: 0,
        maxImages: 10,
        maxVideos: imagesOnly ? 0 : 5,
        maxVideoTotalSec: imagesOnly ? 0 : 15,
        maxAudio: imagesOnly ? 0 : 1,
        maxAudioSec: imagesOnly ? 0 : 15,
        maxImageMB: 20,
        minImageSide: 240,
        maxImageSide: 8000,
        maxImageAspect: 8,
        minClipSec: 1,
        maxVideoMB: imagesOnly ? 0 : 100,
        maxAudioMB: imagesOnly ? 0 : 15,
        videoCountsTowardDuration: true,
        totalBudgetSec: 30,
        framesExclusiveWithRefs: true,
      },
      watermark: true,
      seed: true,
    },
    pricing,
    notes: global
      ? `${WAN_IMAGE_NOTE} ${GLOBAL_NOTE}`
      : tokenPlan
      ? `Frames cannot be mixed with reference media. Images (references and frames) must be 240–8000px per side and no wider than 8:1 — smaller ones are upscaled and larger ones downscaled at submit. Prompts up to 20,000 characters. Images only here: Token Plan takes media as URLs or Base64, not the temporary uploads GenForge uses for video and audio, so use the DashScope Wan 3.0 for reference video, audio or editing. ${TP_CREDIT_NOTE}`
      : "Reference video length is taken out of the 30s total, so a 10s reference leaves 20s of output. Frames cannot be mixed with reference media. Images (references and frames) must be 240–8000px per side and no wider than 8:1 — smaller ones are upscaled and larger ones downscaled at submit. Reference video and audio clips must each be at least 1s (videos also at least 16fps and 240–4096px per side). Prompts up to 20,000 characters.",
    ...extra,
  };
}

function happyWan(
  id: string,
  label: string,
  provider: "alibaba" | "alibaba-global" | "tokenplan",
  pricing: ModelPricing,
  notes: string,
  extra: Partial<Base> = {}
): VideoModel {
  const tokenPlan = provider === "tokenplan" || provider === "alibaba-global";
  return {
    id,
    label,
    kind: "video",
    provider,
    enabled: provider !== "alibaba-global",
    policy: {
      durations: { min: 2, max: 45 },
      longestDurationOnly: [],
      firstFrameRequired: false,
      maxPromptChars: 25000,
      smartDuration: true,
      resolutions: ["480P", "720P", "1080P"],
      ratios: WAN_RATIOS,
      audio: true,
      frames: ["first_frame", "last_frame"],
      refs: {
        minImages: 0,
        maxImages: 50,
        maxVideos: tokenPlan ? 0 : 10,
        maxVideoTotalSec: tokenPlan ? 0 : 45,
        maxAudio: tokenPlan ? 0 : 10,
        maxAudioSec: tokenPlan ? 0 : 45,
        maxImageMB: 30,
        minImageSide: 240,
        maxImageSide: 8000,
        maxImageAspect: 8,
        minClipSec: 2,
        maxVideoMB: tokenPlan ? 0 : 200,
        maxAudioMB: tokenPlan ? 0 : 15,
        videoCountsTowardDuration: false,
        totalBudgetSec: 0,
        framesExclusiveWithRefs: true,
      },
      watermark: true,
      seed: false,
    },
    pricing,
    notes,
    ...extra,
  };
}

const HAPPYWAN_NOTE =
  "All-in-one reference video: text-to-video, first and/or last frame, and reference-to-video, 2–45s or smart duration, audio on by default (same price with or without it). Up to 50 reference images (240–8000px per side, up to 8:1, 30MB — rescaled at submit); frames cannot be mixed with reference media. Prompts up to 25,000 characters. There is no seed or prompt rewriting upstream, so Seed is not offered; Retry on fail sends the same request again.";

export function isHappyWan(upstreamId: string): boolean {
  return upstreamId.startsWith("happywan");
}

export const HAPPYHORSE_EDIT_ID = "happyhorse-1.0-video-edit";

export type EditStyle = "wan" | "happywan" | "happyhorse";

export function editStyle(m: ModelEntry | undefined | null): EditStyle | null {
  if (!m || m.kind !== "video" || m.provider === "custom" || m.provider === "openrouter")
    return null;
  const id = upstreamModelId(m);
  if (id === HAPPYHORSE_EDIT_ID) return "happyhorse";
  if (m.policy.refs.maxVideos <= 0) return null;
  if (isHappyWan(id)) return "happywan";
  if (id.startsWith("wan3.0-video")) return "wan";
  return null;
}

export function editSourceLimits(style: EditStyle): { min: number; max: number; used?: number } {
  if (style === "happyhorse") return { min: 3, max: 60, used: 15 };
  if (style === "happywan") return { min: 2, max: 45 };
  return { min: 1, max: 15 };
}

const HH_RATIOS =["16:9", "9:16", "1:1", "4:3", "3:4", "4:5", "5:4", "9:21", "21:9"];

const TP_CREDIT_NOTE =
  "Runs on the Token Plan subscription and bills Credits, not dollars — the USD figures here are Singapore pay-as-you-go equivalents.";

function hhRefs(
  maxImages: number,
  minImageSide: number,
  minImages = 0
): VideoRefPolicy {
  return {
    minImages,
    maxImages,
    maxVideos: 0,
    maxVideoTotalSec: 0,
    maxAudio: 0,
    maxAudioSec: 0,
    maxImageMB: 20,
    minImageSide,
    maxImageSide: 0,
    maxImageAspect: 2.5,
    minClipSec: 0,
    maxVideoMB: 0,
    maxAudioMB: 0,
    videoCountsTowardDuration: false,
    totalBudgetSec: 0,
    framesExclusiveWithRefs: false,
  };
}

type HappyHorseKind = "t2v" | "i2v" | "r2v";

function happyHorse(
  kind: HappyHorseKind,
  label: string,
  policy: Pick<VideoPolicy, "ratios" | "frames" | "refs"> &
    Partial<Pick<VideoPolicy, "firstFrameRequired">>,
  notes: string,
  provider: "alibaba" | "alibaba-global" | "tokenplan" = "tokenplan",
  pricing: ModelPricing = { perSecond: { "480P": 0.07, "720P": 0.14, "1080P": 0.18 } }
): VideoModel {
  const upstream = `happyhorse-1.1-${kind}`;
  const tokenPlan = provider === "tokenplan";
  const global = provider === "alibaba-global";
  return {
    id: tokenPlan ? upstream : `${upstream}-${global ? "global" : "dashscope"}`,
    ...(tokenPlan ? {} : { upstreamId: upstream }),
    label,
    kind: "video",
    provider,
    enabled: tokenPlan,
    policy: {
      durations: { min: 3, max: 15 },
      longestDurationOnly: [],
      firstFrameRequired: false,
      maxPromptChars: 0,
      smartDuration: false,
      resolutions: ["480P", "720P", "1080P"],
      audio: false,
      watermark: true,
      seed: true,
      ...policy,
    },
    pricing,
    notes: tokenPlan ? `${notes} ${TP_CREDIT_NOTE}` : global ? `${notes} ${GLOBAL_NOTE}` : notes,
  };
}

function orImage(
  id: string,
  label: string,
  maxRefs: number,
  perImage: number,
  extra: Partial<Base> = {}
): ImageModel {
  return {
    id,
    label,
    kind: "image",
    provider: "openrouter",
    enabled: false,
    policy: {
      maxRefs,
      maxRefMB: 10,
      minRefSide: 0,
      maxRefSide: 0,
      maxRefAspect: 0,
      refNoAlpha: false,
      maxN: 6,
      textOnlySizes: [],
      maxPromptChars: 0,
      maxNegativeChars: 0,
      sizes: OR_SIZES,
      negativePrompt: true,
      promptExtend: false,
      watermark: false,
      seed: false,
    },
    pricing: { perImage: { default: perImage } },
    ...extra,
  };
}

function text(
  id: string,
  label: string,
  provider: ModelProvider,
  vision: boolean,
  per1KInput: number,
  per1KOutput: number,
  enabled = false
): TextModel {
  return {
    id,
    label,
    kind: "text",
    provider,
    enabled,
    policy: { vision, maxTokens: 8000 },
    pricing: { per1KInput, per1KOutput },
  };
}

const HH_T2V_NOTE =
  "Text-to-video only — HappyHorse takes no reference video or audio, so nothing is deducted from the output duration. Upstream adds a Happy Horse watermark unless it is turned off.";

const HH_I2V_NOTE =
  "Exactly one first-frame image (JPEG/PNG/WEBP, sides at least 300px — smaller frames are upscaled automatically at submit — ratio between 1:2.5 and 2.5:1, up to 20MB); the output follows the frame's aspect ratio, so there is no ratio choice. Upstream adds a Happy Horse watermark unless it is turned off.";

const HH_R2V_NOTE =
  "Reference-to-video with 1–9 images (shortest side at least 400px, ratio between 1:2.5 and 2.5:1, up to 20MB each — smaller images are upscaled automatically at submit), bound in the prompt as [Image 1], [Image 2]… exactly like the character chips do. Reference images never shorten the output — HappyHorse has no reference-video budget. Upstream adds a Happy Horse watermark unless it is turned off.";

export const DEFAULT_MODELS: ModelEntry[] = [
  wan("wan3.0-video", "Wan 3.0", {
    perSecond: { "480P": 0.05, "720P": 0.1, "1080P": 0.2 },
  }),
  wan("wan3.0-video-prime", "Wan 3.0 Prime", {
    perSecond: { "480P": 0.068, "720P": 0.14, "1080P": 0.28 },
  }),
  wan(
    "wan3.0-video-tokenplan",
    "Wan 3.0 (Token Plan)",
    { perSecond: { "480P": 0.05, "720P": 0.1, "1080P": 0.2 } },
    "tokenplan",
    { upstreamId: "wan3.0-video" }
  ),
  happyWan(
    "happywan",
    "HappyWan",
    "alibaba",
    { perSecond: { "480P": 0.05, "720P": 0.1, "1080P": 0.2 } },
    `${HAPPYWAN_NOTE} Reference video and audio: up to 10 clips each, 2–45s per clip and 45s combined; they do not shorten the output. Upstream also bills input video seconds at the same rate, which this estimate leaves out.`
  ),
  happyWan(
    "happywan-prime",
    "HappyWan Prime",
    "alibaba",
    { perSecond: { "480P": 0.068, "720P": 0.14, "1080P": 0.28 } },
    `The faster HappyWan with the same capabilities, at a higher price. ${HAPPYWAN_NOTE} Reference video and audio: up to 10 clips each, 2–45s per clip and 45s combined; they do not shorten the output. Upstream also bills input video seconds, which this estimate leaves out.`
  ),
  happyWan(
    "happywan-tokenplan",
    "HappyWan (Token Plan)",
    "tokenplan",
    { perSecond: { "480P": 0.05, "720P": 0.1, "1080P": 0.2 } },
    `${HAPPYWAN_NOTE} Images only here: Token Plan takes media as URLs or Base64, not the temporary uploads GenForge uses for video and audio, so use the DashScope HappyWan for reference video or audio. ${TP_CREDIT_NOTE}`,
    { upstreamId: "happywan" }
  ),
  happyHorse(
    "t2v",
    "HappyHorse 1.1 (Token Plan)",
    { ratios: HH_RATIOS, frames: [], refs: hhRefs(0, 0) },
    HH_T2V_NOTE
  ),
  happyHorse(
    "i2v",
    "HappyHorse 1.1 i2v (Token Plan)",
    {
      ratios: ["adaptive"],
      frames: ["first_frame"],
      firstFrameRequired: true,
      refs: hhRefs(0, 300),
    },
    HH_I2V_NOTE
  ),
  happyHorse(
    "r2v",
    "HappyHorse 1.1 r2v (Token Plan)",
    { ratios: HH_RATIOS, frames: [], refs: hhRefs(9, 400, 1) },
    HH_R2V_NOTE
  ),
  happyHorse(
    "t2v",
    "HappyHorse 1.1 (DashScope)",
    { ratios: HH_RATIOS, frames: [], refs: hhRefs(0, 0) },
    HH_T2V_NOTE,
    "alibaba"
  ),
  happyHorse(
    "i2v",
    "HappyHorse 1.1 i2v (DashScope)",
    {
      ratios: ["adaptive"],
      frames: ["first_frame"],
      firstFrameRequired: true,
      refs: hhRefs(0, 300),
    },
    HH_I2V_NOTE,
    "alibaba"
  ),
  happyHorse(
    "r2v",
    "HappyHorse 1.1 r2v (DashScope)",
    { ratios: HH_RATIOS, frames: [], refs: hhRefs(9, 400, 1) },
    HH_R2V_NOTE,
    "alibaba"
  ),
  wan(
    "wan3.0-video-global",
    "Wan 3.0 (Global)",
    { perSecond: { "480P": 0.041256, "720P": 0.082513, "1080P": 0.165025 } },
    "alibaba-global",
    { upstreamId: "wan3.0-video" }
  ),
  wan(
    "wan3.0-video-prime-global",
    "Wan 3.0 Prime (Global)",
    { perSecond: { "480P": 0.0636, "720P": 0.127199, "1080P": 0.254399 } },
    "alibaba-global",
    { upstreamId: "wan3.0-video-prime" }
  ),
  happyWan(
    "happywan-global",
    "HappyWan (Global)",
    "alibaba-global",
    { perSecond: { "480P": 0.05, "720P": 0.1, "1080P": 0.2 } },
    `${HAPPYWAN_NOTE} No Global HappyWan price is published, so this estimate uses the International rates; check your bill. ${GLOBAL_NOTE}`,
    { upstreamId: "happywan" }
  ),
  happyWan(
    "happywan-prime-global",
    "HappyWan Prime (Global)",
    "alibaba-global",
    { perSecond: { "480P": 0.068, "720P": 0.14, "1080P": 0.28 } },
    `The faster HappyWan with the same capabilities, at a higher price. ${HAPPYWAN_NOTE} No Global HappyWan price is published, so this estimate uses the International rates; check your bill. ${GLOBAL_NOTE}`,
    { upstreamId: "happywan-prime" }
  ),
  happyHorse(
    "t2v",
    "HappyHorse 1.1 (Global)",
    { ratios: HH_RATIOS, frames: [], refs: hhRefs(0, 0) },
    HH_T2V_NOTE,
    "alibaba-global",
    { perSecond: { "480P": 0.07, "720P": 0.14, "1080P": 0.18 } }
  ),
  happyHorse(
    "i2v",
    "HappyHorse 1.1 i2v (Global)",
    {
      ratios: ["adaptive"],
      frames: ["first_frame"],
      firstFrameRequired: true,
      refs: hhRefs(0, 300),
    },
    HH_I2V_NOTE,
    "alibaba-global",
    { perSecond: { "480P": 0.07, "720P": 0.14, "1080P": 0.18 } }
  ),
  happyHorse(
    "r2v",
    "HappyHorse 1.1 r2v (Global)",
    { ratios: HH_RATIOS, frames: [], refs: hhRefs(9, 400, 1) },
    HH_R2V_NOTE,
    "alibaba-global",
    { perSecond: { "480P": 0.07, "720P": 0.14, "1080P": 0.18 } }
  ),
  {
    id: HAPPYHORSE_EDIT_ID,
    label: "HappyHorse 1.0 Video Edit",
    kind: "video",
    provider: "alibaba",
    enabled: true,
    policy: {
      durations: { min: 3, max: 15 },
      longestDurationOnly: [],
      firstFrameRequired: false,
      maxPromptChars: 5000,
      smartDuration: false,
      resolutions: ["720P", "1080P"],
      ratios: ["adaptive"],
      audio: false,
      frames: [],
      refs: {
        minImages: 0,
        maxImages: 5,
        maxVideos: 1,
        maxVideoTotalSec: 60,
        maxAudio: 0,
        maxAudioSec: 0,
        maxImageMB: 20,
        minImageSide: 300,
        maxImageSide: 0,
        maxImageAspect: 2.5,
        minClipSec: 3,
        maxVideoMB: 100,
        maxAudioMB: 0,
        videoCountsTowardDuration: false,
        totalBudgetSec: 0,
        framesExclusiveWithRefs: true,
      },
      watermark: true,
      seed: true,
    },
    pricing: { perSecond: { "720P": 0.14, "1080P": 0.24 } },
    notes:
      "Edit-only: one source video (3–60s, MP4 or MOV, short side at least 360px, between 1:2.5 and 2.5:1, up to 100MB) plus up to 5 reference images (at least 300px, between 1:2.5 and 2.5:1, up to 20MB). Only the first 15 seconds of the source are used, and the output matches that length. No aspect ratio or duration setting; choose whether to keep the source audio. Upstream adds a Happy Horse watermark unless it is turned off, and also bills the input video seconds, which this estimate leaves out. Prompts up to 5,000 characters.",
  },
  orVideo(
    "alibaba/happyhorse-1.1",
    "HappyHorse 1.1",
    {
      durations: { min: 3, max: 15 },
      resolutions: ["720p", "1080p"],
      ratios: WIDE_RATIOS,
      audio: false,
      frames: ["first_frame"],
      seed: true,
      maxImages: 9,
      limits: { minImageSide: 400, maxImageAspect: 2.5 },
    },
    { perSecond: { "720p": 0.0988, "1080p": 0.1278 } },
    { notes: "Images at least 400px on the shortest side, between 1:2.5 and 2.5:1." }
  ),
  orVideo(
    "bytedance/seedance-2.5",
    "Seedance 2.5",
    {
      durations: { min: 4, max: 30 },
      resolutions: ["480p", "720p"],
      ratios: ["16:9", "4:3", "1:1", "3:4", "9:16", "21:9"],
      audio: true,
      frames: ["first_frame", "last_frame"],
      seed: true,
      maxImages: 9,
      limits: { minImageSide: 300, maxImageSide: 6000, maxImageAspect: 2.5, maxImageMB: 30 },
    },
    { perSecond: { "480p": 0.1, "720p": 0.23 } },
    { notes: "Priced per video token upstream; the per-second rates here are estimates. Images must be 300–6000px per side, between 0.4 and 2.5 in aspect ratio, under 30MB." }
  ),
  orVideo(
    "bytedance/seedance-2.0",
    "Seedance 2.0",
    {
      durations: { min: 4, max: 15 },
      resolutions: ["480p", "720p", "1080p", "4K"],
      ratios: WIDE_RATIOS,
      audio: true,
      frames: ["first_frame", "last_frame"],
      seed: true,
      maxImages: 9,
      limits: { minImageSide: 300, maxImageSide: 6000, maxImageAspect: 2.5, maxImageMB: 30 },
    },
    { perSecond: { "480p": 0.067, "720p": 0.15, "1080p": 0.37, "4K": 0.8 } },
    { notes: "Priced per video token upstream; the per-second rates here are estimates. Images must be 300–6000px per side, between 0.4 and 2.5 in aspect ratio, under 30MB." }
  ),
  orVideo(
    "bytedance/seedance-2.0-fast",
    "Seedance 2.0 Fast",
    {
      durations: { min: 4, max: 15 },
      resolutions: ["480p", "720p"],
      ratios: WIDE_RATIOS,
      audio: true,
      frames: ["first_frame", "last_frame"],
      seed: true,
      maxImages: 9,
      limits: { minImageSide: 300, maxImageSide: 6000, maxImageAspect: 2.5, maxImageMB: 30 },
    },
    { perSecond: { "480p": 0.04, "720p": 0.091 } },
    { notes: "Priced per video token upstream; the per-second rates here are estimates. Images must be 300–6000px per side, between 0.4 and 2.5 in aspect ratio, under 30MB." }
  ),
  orVideo(
    "kwaivgi/kling-v3.0-pro",
    "Kling 3.0 Pro",
    {
      durations: { min: 3, max: 15 },
      resolutions: ["720p"],
      ratios: ["16:9", "9:16", "1:1"],
      audio: true,
      frames: ["first_frame", "last_frame"],
      seed: false,
      maxImages: 7,
      limits: { minImageSide: 300, maxImageAspect: 2.5, maxImageMB: 10 },
      maxPromptChars: 2500,
    },
    { perSecond: { default: 0.168 }, perSecondNoAudio: { default: 0.112 } },
    { notes: "Images at least 300px per side, between 1:2.5 and 2.5:1, up to 10MB. Prompts up to 2,500 characters." }
  ),
  orVideo(
    "kwaivgi/kling-v3.0-std",
    "Kling 3.0 Standard",
    {
      durations: { min: 3, max: 15 },
      resolutions: ["720p"],
      ratios: ["16:9", "9:16", "1:1"],
      audio: true,
      frames: ["first_frame", "last_frame"],
      seed: false,
      maxImages: 7,
      limits: { minImageSide: 300, maxImageAspect: 2.5, maxImageMB: 10 },
      maxPromptChars: 2500,
    },
    { perSecond: { default: 0.126 }, perSecondNoAudio: { default: 0.084 } },
    { notes: "Images at least 300px per side, between 1:2.5 and 2.5:1, up to 10MB. Prompts up to 2,500 characters." }
  ),
  orVideo(
    "google/veo-3.1",
    "Veo 3.1",
    {
      durations: { values: [4, 6, 8] },
      resolutions: ["720p", "1080p", "4K"],
      ratios: ["16:9", "9:16"],
      audio: true,
      frames: ["first_frame", "last_frame"],
      seed: true,
      maxImages: 3,
      longestDurationOnly: ["1080p", "4K", "refs", "last_frame"],
    },
    {
      perSecond: { default: 0.4, "4K": 0.6 },
      perSecondNoAudio: { default: 0.2, "4K": 0.4 },
    },
    { notes: "1080p and 4K render 8s clips only, and reference images or a last frame also need 8s — the duration choice narrows to 8s automatically. Prompts are capped at 1,024 tokens upstream." }
  ),
  orVideo(
    "google/veo-3.1-fast",
    "Veo 3.1 Fast",
    {
      durations: { values: [4, 6, 8] },
      resolutions: ["720p", "1080p", "4K"],
      ratios: ["16:9", "9:16"],
      audio: true,
      frames: ["first_frame", "last_frame"],
      seed: true,
      maxImages: 3,
      longestDurationOnly: ["1080p", "4K", "refs", "last_frame"],
    },
    {
      perSecond: { default: 0.12, "720p": 0.1, "4K": 0.3 },
      perSecondNoAudio: { default: 0.1, "720p": 0.08, "4K": 0.25 },
    },
    { notes: "1080p and 4K render 8s clips only, and reference images or a last frame also need 8s — the duration choice narrows to 8s automatically. Prompts are capped at 1,024 tokens upstream." }
  ),
  orVideo(
    "google/veo-3.1-lite",
    "Veo 3.1 Lite",
    {
      durations: { values: [4, 6, 8] },
      resolutions: ["720p", "1080p"],
      ratios: ["16:9", "9:16"],
      audio: true,
      frames: ["first_frame"],
      seed: true,
      maxImages: 0,
      longestDurationOnly: ["1080p"],
    },
    {
      perSecond: { default: 0.08, "720p": 0.05 },
      perSecondNoAudio: { default: 0.05, "720p": 0.03 },
    },
    { notes: "Lite takes a first frame only — no last frame and no reference images (Google lists both as Veo 3.1 and Fast only). 1080p renders 8s clips only." }
  ),
  orVideo(
    "minimax/hailuo-3",
    "Hailuo 3",
    {
      durations: { min: 5, max: 15 },
      resolutions: ["2K"],
      ratios: ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"],
      audio: true,
      frames: ["first_frame", "last_frame"],
      seed: false,
      maxImages: 4,
      limits: { minImageSide: 300, maxImageAspect: 2.5, maxImageMB: 20 },
      maxPromptChars: 2000,
    },
    { perSecond: { default: 0.13 } },
    { notes: "Images at least 300px on the short side, between 2:5 and 5:2, under 20MB. Prompts up to 2,000 characters." }
  ),
  orVideo(
    "minimax/hailuo-3-max",
    "Hailuo 3 Max",
    {
      durations: { min: 5, max: 15 },
      resolutions: ["480p", "768p"],
      ratios: ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"],
      audio: false,
      frames: ["first_frame", "last_frame"],
      seed: false,
      maxImages: 4,
      limits: { minImageSide: 300, maxImageAspect: 2.5, maxImageMB: 20 },
      maxPromptChars: 2000,
    },
    { perSecond: { "480p": 0.05, "768p": 0.08 } },
    { notes: "Images at least 300px on the short side, between 2:5 and 5:2, under 20MB. Prompts up to 2,000 characters." }
  ),
  orVideo(
    "runway/gen-4.5",
    "Runway Gen-4.5",
    {
      durations: { min: 2, max: 10 },
      resolutions: ["720p"],
      ratios: ["16:9", "9:16"],
      audio: false,
      frames: ["first_frame"],
      seed: true,
      maxImages: 0,
      limits: { maxImageAspect: 2.35 },
      maxPromptChars: 1000,
    },
    { perSecond: { default: 0.12 } },
    { notes: "The first frame's aspect ratio must be within 2.35:1. Prompts up to 1,000 characters." }
  ),
  orVideo(
    "x-ai/grok-imagine-video-1.5",
    "Grok Imagine 1.5",
    {
      durations: { min: 1, max: 15 },
      resolutions: ["480p", "720p", "1080p"],
      ratios: ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3"],
      audio: false,
      frames: ["first_frame"],
      seed: false,
      maxImages: 0,
    },
    { perSecond: { "480p": 0.08, "720p": 0.14, "1080p": 0.25 } },
    { enabled: true }
  ),
  orVideo(
    "openai/sora-2-pro",
    "Sora 2 Pro",
    {
      durations: { values: [4, 8, 12, 16, 20] },
      resolutions: ["720p", "1080p"],
      ratios: ["16:9", "9:16"],
      audio: true,
      frames: [],
      seed: false,
      maxImages: 0,
    },
    { perSecond: { "720p": 0.3, "1080p": 0.5 } },
    {
      deprecated: true,
      notes: "OpenAI deprecated Sora 2 in April 2026 and shut its API down on 24 September 2026.",
    }
  ),

  {
    id: "qwen-image-3.0-pro",
    label: "Qwen Image Pro",
    kind: "image",
    provider: "alibaba",
    enabled: true,
    policy: {
      maxRefs: 3,
      maxRefMB: 10,
      minRefSide: 384,
      maxRefSide: 0,
      maxRefAspect: 8,
      refNoAlpha: false,
      maxN: 6,
      textOnlySizes: [],
      maxPromptChars: 0,
      maxNegativeChars: 500,
      sizes: QWEN_SIZES,
      negativePrompt: true,
      promptExtend: true,
      watermark: true,
      seed: true,
    },
    pricing: {
      perImage: { "1k": 0.05, "2k": 0.1 },
      perInputImage: { "1k": 0.01, "2k": 0.02 },
    },
  },
  {
    id: "qwen-image-3.0",
    label: "Qwen Image Fast",
    kind: "image",
    provider: "alibaba",
    enabled: true,
    policy: {
      maxRefs: 3,
      maxRefMB: 10,
      minRefSide: 384,
      maxRefSide: 0,
      maxRefAspect: 8,
      refNoAlpha: false,
      maxN: 6,
      textOnlySizes: [],
      maxPromptChars: 0,
      maxNegativeChars: 500,
      sizes: QWEN_SIZES,
      negativePrompt: true,
      promptExtend: true,
      watermark: true,
      seed: true,
    },
    pricing: {
      perImage: { "1k": 0.05, "2k": 0.1 },
      perInputImage: { "1k": 0.01, "2k": 0.02 },
    },
  },
  {
    id: "wan2.7-image-pro",
    label: "Wan 2.7 Image Pro (Token Plan)",
    kind: "image",
    provider: "tokenplan",
    enabled: true,
    policy: {
      maxRefs: 9,
      maxRefMB: 20,
      minRefSide: 240,
      maxRefSide: 8000,
      maxRefAspect: 0,
      refNoAlpha: true,
      maxN: 4,
      textOnlySizes: ["4K"],
      maxPromptChars: 5000,
      maxNegativeChars: 0,
      sizes: ["auto", "1K", "2K", "4K"],
      negativePrompt: false,
      promptExtend: false,
      watermark: true,
      seed: true,
    },
    pricing: { perImage: { default: 0.075 } },
    notes: `Text-to-image plus image editing and multi-image reference (up to 9 images, each up to 20MB, sides 240–8000px, no alpha channel — out-of-range images are rescaled and transparent ones flattened onto white at submit). 4K output is text-to-image only — editing and reference runs cap at 2K, and when an image is supplied the output matches the last input image's aspect ratio. ${TP_CREDIT_NOTE}`,
  },
  {
    id: "qwen-image-2.0-pro",
    label: "Qwen Image 2.0 Pro (Token Plan)",
    kind: "image",
    provider: "tokenplan",
    enabled: false,
    policy: {
      maxRefs: 3,
      maxRefMB: 10,
      minRefSide: 384,
      maxRefSide: 3072,
      maxRefAspect: 0,
      refNoAlpha: false,
      maxN: 6,
      textOnlySizes: [],
      maxPromptChars: 0,
      maxNegativeChars: 500,
      sizes: [
        "auto",
        "2048*2048",
        "2688*1536",
        "1536*2688",
        "2368*1728",
        "1728*2368",
      ],
      negativePrompt: true,
      promptExtend: true,
      watermark: true,
      seed: true,
    },
    pricing: { perImage: { default: 0.075 } },
    notes: `Team Edition only — the Personal Token Plan does not include qwen-image-2.0-pro (it has qwen-image-3.0-pro instead), so this stays off unless the key is a Team key. 1–3 reference images up to 10MB for editing (sides 384–3072px, rescaled at submit); negative prompt up to 500 characters; prompts up to 1,300 tokens; the upstream rate limit is 2 requests per minute. ${TP_CREDIT_NOTE}`,
  },
  orImage("google/gemini-3.1-flash-image", "Nano Banana 2", 14, 0.134, { enabled: true }),
  orImage("google/gemini-3-pro-image", "Nano Banana Pro", 14, 0.15),
  orImage("openai/gpt-image-2", "GPT Image 2", 10, 0.05),
  orImage("bytedance-seed/seedream-5-0-pro", "Seedream 5 Pro", 10, 0.04),
  orImage("black-forest-labs/flux.2-pro", "FLUX.2 Pro", 8, 0.03),
  orImage("x-ai/grok-imagine-image-2.0", "Grok Imagine Image 2", 1, 0.03),
  orImage("recraft/recraft-v4.1", "Recraft V4.1", 0, 0.04),

  {
    ...text("qwen3.8-max-tokenplan", "Qwen 3.8 Max (Token Plan)", "tokenplan", true, 0.002, 0.002, true),
    upstreamId: "qwen3.8-max",
    policy: { vision: true, maxTokens: 8000 },
    notes: TP_CREDIT_NOTE,
  },
  text("qwen3.8-max", "Qwen 3.8 Max", "alibaba", true, 0.002, 0.002, true),
  text("qwen3.8-flash", "Qwen 3.8 Flash", "alibaba", true, 0.002, 0.002, true),
  text("qwen3-vl-plus", "Qwen 3 VL Plus", "alibaba", true, 0.002, 0.002),
  text("anthropic/claude-opus-5.5", "Claude Opus 5.5", "openrouter", true, 0.004, 0.02),
  text("anthropic/claude-sonnet-5", "Claude Sonnet 5", "openrouter", true, 0.002, 0.01),
  text("openai/gpt-5.6-sol", "GPT-5.6 Sol", "openrouter", true, 0.002, 0.01),
  text("google/gemini-3.8-flash", "Gemini 3.8 Flash", "openrouter", true, 0.00075, 0.00375),
  text("deepseek/deepseek-v4.1-flash", "DeepSeek V4.1 Flash", "openrouter", true, 0.000035, 0.00029),
  text("moonshotai/kimi-k3", "Kimi K3", "openrouter", true, 0.003, 0.015),
];

export const DEFAULT_ROLES: Roles = {
  director: "qwen3.8-max",
  rewrite: "qwen3.8-flash",
  appearance: "qwen3.8-flash",
};

export const DEFAULT_DEFAULTS: DefaultModels = {
  video: "wan3.0-video",
  image: "qwen-image-3.0",
};

export function defaultConfig(): GenforgeConfig {
  return {
    version: 2,
    providers: {
      dashscope: { apiKey: "", baseUrl: DEFAULT_BASE_URLS.dashscope },
      dsglobal: { apiKey: "", baseUrl: DEFAULT_BASE_URLS.dsglobal },
      openrouter: { apiKey: "", baseUrl: DEFAULT_BASE_URLS.openrouter },
      tokenplan: { apiKey: "", baseUrl: DEFAULT_BASE_URLS.tokenplan },
    },
    customApis: [],
    roles: { ...DEFAULT_ROLES },
    defaults: { ...DEFAULT_DEFAULTS },
    models: DEFAULT_MODELS.map((m) => structuredClone(m)),
  };
}

export type PublicVideoModel = PublicModel & VideoModel;
export type PublicImageModel = PublicModel & ImageModel;
export type PublicTextModel = PublicModel & TextModel;

export function orderedResolution(list: string[], current: string): string {
  const hit = list.find((r) => r.toLowerCase() === current.toLowerCase());
  return hit ?? list[0] ?? current;
}

export function blankModel(
  kind: ModelKind,
  id: string,
  label?: string,
  api?: ModelApi
): ModelEntry {
  const provider: ModelProvider = api ? "custom" : isOpenRouterId(id) ? "openrouter" : "alibaba";
  const base = { id, label: label || id, provider, enabled: false, custom: true, ...(api ? { api } : {}) };
  if (kind === "video")
    return {
      ...base,
      kind,
      policy: {
        durations: { min: 4, max: 10 },
        longestDurationOnly: [],
        firstFrameRequired: false,
        maxPromptChars: 0,
        smartDuration: false,
        resolutions: ["720p"],
        ratios: ["16:9", "9:16", "1:1"],
        audio: false,
        frames: ["first_frame"],
        refs: orRefs(0),
        watermark: false,
        seed: false,
      },
      pricing: { perSecond: { default: 0.1 } },
    };
  if (kind === "image")
    return {
      ...base,
      kind,
      policy: {
        maxRefs: 0,
        maxRefMB: 10,
        minRefSide: 0,
        maxRefSide: 0,
        maxRefAspect: 0,
        refNoAlpha: false,
        maxN: 4,
        textOnlySizes: [],
        maxPromptChars: 0,
        maxNegativeChars: 0,
        sizes: OR_SIZES,
        negativePrompt: true,
        promptExtend: false,
        watermark: false,
        seed: false,
      },
      pricing: { perImage: { default: 0.05 } },
    };
  return {
    ...base,
    kind,
    policy: { vision: false, maxTokens: 8000 },
    pricing: { per1KInput: 0.001, per1KOutput: 0.004 },
  };
}
