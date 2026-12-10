import type { ApiTemplate, ModelKind } from "./model-catalog";

export const TEMPLATE_VARS: Record<ModelKind, string[]> = {
  image: ["model", "prompt", "negative_prompt", "images", "image", "size", "n", "seed"],
  video: [
    "model",
    "prompt",
    "images",
    "image",
    "first_frame",
    "last_frame",
    "duration",
    "ratio",
    "resolution",
    "audio",
    "seed",
  ],
  text: ["model", "messages", "prompt", "system", "max_tokens", "temperature"],
};

export const SAMPLE_VARS: Record<string, unknown> = {
  model: "vendor-model-id",
  prompt: "A red fox running through fresh snow at dawn",
  negative_prompt: "blurry",
  images: ["data:image/png;base64,iVBORw0KGgo…"],
  image: "data:image/png;base64,iVBORw0KGgo…",
  first_frame: "data:image/png;base64,iVBORw0KGgo…",
  last_frame: undefined,
  size: "1024x1024",
  n: 1,
  seed: 42,
  duration: 5,
  ratio: "16:9",
  resolution: "720p",
  audio: true,
  messages: [
    { role: "system", content: "You are a helpful writer." },
    { role: "user", content: "Write one sentence about foxes." },
  ],
  system: "You are a helpful writer.",
  max_tokens: 4000,
  temperature: 0.4,
};

export function blankTemplate(kind: ModelKind): ApiTemplate {
  return {
    method: "POST",
    path: "",
    body: "{\n  \"model\": \"{{model}}\",\n  \"prompt\": \"{{prompt}}\"\n}",
    mode: kind === "video" ? "async" : "sync",
    resultPath: "",
    resultIsBase64: false,
    textPath: "",
    taskIdPath: "",
    pollUrl: "",
    pollUrlPath: "",
    statusPath: "",
    doneValues: [],
    failedValues: [],
    errorPath: "",
    costPath: "",
  };
}

export type ApiPreset = {
  id: string;
  label: string;
  kind: ModelKind;
  template: ApiTemplate;
};

export const API_PRESETS: ApiPreset[] = [
  {
    id: "openai-images",
    label: "OpenAI-compatible images",
    kind: "image",
    template: {
      ...blankTemplate("image"),
      path: "/v1/images/generations",
      body: "{\n  \"model\": \"{{model}}\",\n  \"prompt\": \"{{prompt}}\",\n  \"n\": 1,\n  \"size\": \"1024x1024\",\n  \"response_format\": \"b64_json\"\n}",
      resultPath: "data.0.b64_json",
      resultIsBase64: true,
      errorPath: "error.message",
    },
  },
  {
    id: "openai-chat",
    label: "OpenAI-compatible chat",
    kind: "text",
    template: {
      ...blankTemplate("text"),
      path: "/v1/chat/completions",
      body: "{\n  \"model\": \"{{model}}\",\n  \"messages\": \"{{messages}}\",\n  \"max_tokens\": \"{{max_tokens}}\",\n  \"temperature\": \"{{temperature}}\"\n}",
      textPath: "choices.0.message.content",
      errorPath: "error.message",
    },
  },
  {
    id: "replicate-image",
    label: "Replicate prediction (image)",
    kind: "image",
    template: {
      ...blankTemplate("image"),
      path: "/v1/models/OWNER/MODEL/predictions",
      body: "{\n  \"input\": {\n    \"prompt\": \"{{prompt}}\"\n  }\n}",
      mode: "async",
      taskIdPath: "id",
      pollUrlPath: "urls.get",
      statusPath: "status",
      doneValues: ["succeeded"],
      failedValues: ["failed", "canceled"],
      resultPath: "output.0",
      errorPath: "error",
    },
  },
  {
    id: "replicate-video",
    label: "Replicate prediction (video)",
    kind: "video",
    template: {
      ...blankTemplate("video"),
      path: "/v1/models/OWNER/MODEL/predictions",
      body: "{\n  \"input\": {\n    \"prompt\": \"{{prompt}}\",\n    \"duration\": \"{{duration}}\",\n    \"aspect_ratio\": \"{{ratio}}\",\n    \"image\": \"{{first_frame}}\"\n  }\n}",
      mode: "async",
      taskIdPath: "id",
      pollUrlPath: "urls.get",
      statusPath: "status",
      doneValues: ["succeeded"],
      failedValues: ["failed", "canceled"],
      resultPath: "output",
      errorPath: "error",
    },
  },
  {
    id: "generic-async-video",
    label: "Generic async video (submit, then poll)",
    kind: "video",
    template: {
      ...blankTemplate("video"),
      path: "/v1/videos",
      body: "{\n  \"model\": \"{{model}}\",\n  \"prompt\": \"{{prompt}}\",\n  \"duration\": \"{{duration}}\",\n  \"aspect_ratio\": \"{{ratio}}\",\n  \"image\": \"{{first_frame}}\"\n}",
      mode: "async",
      taskIdPath: "id",
      pollUrl: "{{base}}/v1/videos/{{task_id}}",
      statusPath: "status",
      doneValues: ["succeeded", "completed"],
      failedValues: ["failed", "error"],
      resultPath: "video_url",
      errorPath: "error.message",
    },
  },
];

const PATH_RE = /^[A-Za-z0-9_$-]+(\.[A-Za-z0-9_$-]+)*$/;

export function validPath(p: string): boolean {
  return p === "" || PATH_RE.test(p);
}

export function getPath(obj: unknown, path: string): unknown {
  if (!path) return undefined;
  let cur: unknown = obj;
  for (const key of path.split(".")) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) {
      const i = Number(key);
      cur = Number.isInteger(i) ? cur[i] : undefined;
    } else if (typeof cur === "object") {
      cur = (cur as Record<string, unknown>)[key];
    } else return undefined;
  }
  return cur;
}

const WHOLE = /^\{\{\s*([a-z_]+)\s*\}\}$/;
const INLINE = /\{\{\s*([a-z_]+)\s*\}\}/g;

function asText(v: unknown): string {
  if (v === undefined || v === null) return "";
  return typeof v === "string" ? v : JSON.stringify(v);
}

function walk(node: unknown, vars: Record<string, unknown>): unknown {
  if (typeof node === "string") {
    const whole = node.match(WHOLE);
    if (whole) return vars[whole[1]];
    return node.replace(INLINE, (_, k: string) => asText(vars[k]));
  }
  if (Array.isArray(node))
    return node.map((x) => walk(x, vars)).filter((x) => x !== undefined);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      const r = walk(v, vars);
      if (r !== undefined) out[k] = r;
    }
    return out;
  }
  return node;
}

export function renderBody(
  body: string,
  vars: Record<string, unknown>
): { ok: true; value: unknown } | { ok: false; error: string } {
  if (!body.trim()) return { ok: true, value: undefined };
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch (e) {
    return {
      ok: false,
      error: `The body is not valid JSON: ${e instanceof Error ? e.message : String(e)}. Put placeholders in quotes, like "{{prompt}}".`,
    };
  }
  return { ok: true, value: walk(parsed, vars) };
}

export function fillUrl(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(INLINE, (_, k: string) =>
    k === "base" ? vars.base ?? "" : encodeURIComponent(vars[k] ?? "")
  );
}

export function templateProblems(t: ApiTemplate, kind: ModelKind): string[] {
  const out: string[] = [];
  if (!t.path.startsWith("/") && !/^https?:\/\//i.test(t.path))
    out.push("The path must start with / (or be a full https:// URL).");
  const r = renderBody(t.body, {});
  if (!r.ok) out.push(r.error);
  for (const [name, p] of [
    ["Result path", t.resultPath],
    ["Text path", t.textPath],
    ["Task id path", t.taskIdPath],
    ["Poll URL path", t.pollUrlPath],
    ["Status path", t.statusPath],
    ["Error path", t.errorPath],
    ["Cost path", t.costPath],
  ] as const)
    if (!validPath(p)) out.push(`${name} must look like data.0.url (keys and indexes joined by dots).`);
  if (kind === "text") {
    if (!t.textPath) out.push("Text path is required — where the reply text is in the response.");
  } else if (!t.resultPath) out.push("Result path is required — where the image or video is in the response.");
  if (t.mode === "async" && kind !== "text") {
    if (!t.taskIdPath && !t.pollUrlPath) out.push("Async mode needs a task id path or a poll URL path.");
    if (!t.pollUrl && !t.pollUrlPath) out.push("Async mode needs a poll URL or a poll URL path.");
    if (!t.statusPath) out.push("Async mode needs a status path.");
    if (!t.doneValues.length) out.push("Async mode needs at least one done value.");
  }
  return out;
}
