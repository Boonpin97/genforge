import type { ApiTemplate, CustomApi, ModelEntry, ModelKind, ModelPricing } from "./model-catalog";
import { blankTemplate, validPath } from "./custom-api-shared";

function isObj(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;

function cleanValue(template: unknown, raw: unknown): unknown {
  if (raw === undefined) return template;
  if (typeof template === "number") return num(raw) ? raw : template;
  if (typeof template === "boolean") return typeof raw === "boolean" ? raw : template;
  if (Array.isArray(template)) {
    if (!Array.isArray(raw)) return template;
    return [
      ...new Set(
        raw
          .filter((x): x is string => typeof x === "string" && x.trim() !== "")
          .map((x) => x.trim())
      ),
    ];
  }
  if (isObj(template)) {
    if (!isObj(raw)) return template;
    if ("min" in template || "values" in template) {
      if (Array.isArray(raw.values)) {
        const values = raw.values.filter(num) as number[];
        return values.length ? { values: [...new Set(values)].sort((a, b) => a - b) } : template;
      }
      if (num(raw.min) && num(raw.max) && (raw.min as number) <= (raw.max as number))
        return { min: raw.min, max: raw.max };
      return template;
    }
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(template)) out[k] = cleanValue(template[k], raw[k]);
    return out;
  }
  return template;
}

export function sanitizePolicy<M extends ModelEntry>(base: M, raw: unknown): M["policy"] {
  const out = cleanValue(base.policy, raw) as M["policy"];
  if ("frames" in out)
    out.frames = out.frames.filter((f) => f === "first_frame" || f === "last_frame");
  return out;
}

function cleanTable(raw: unknown): Record<string, number> | undefined {
  if (!isObj(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) if (num(v) && k.trim()) out[k.trim()] = v as number;
  return Object.keys(out).length ? out : undefined;
}

export function sanitizePricing(raw: unknown): ModelPricing {
  if (!isObj(raw)) return {};
  const out: ModelPricing = {};
  for (const k of ["perSecond", "perSecondNoAudio", "perImage", "perInputImage"] as const) {
    const t = cleanTable(raw[k]);
    if (t) out[k] = t;
  }
  if (num(raw.per1KInput)) out.per1KInput = raw.per1KInput as number;
  if (num(raw.per1KOutput)) out.per1KOutput = raw.per1KOutput as number;
  if (raw.free === true) out.free = true;
  return out;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function strList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [
    ...new Set(
      v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().slice(0, 40))
    ),
  ].slice(0, 12);
}

export function sanitizeTemplate(raw: unknown, kind: ModelKind): ApiTemplate {
  const base = blankTemplate(kind);
  if (!isObj(raw)) return base;
  const path = (v: unknown) => {
    const p = str(v, 200);
    return validPath(p) ? p : "";
  };
  return {
    method: raw.method === "GET" || raw.method === "PUT" ? raw.method : "POST",
    path: str(raw.path, 500),
    body: typeof raw.body === "string" ? raw.body.slice(0, 20000) : base.body,
    mode: raw.mode === "async" ? "async" : "sync",
    resultPath: path(raw.resultPath),
    resultIsBase64: raw.resultIsBase64 === true,
    textPath: path(raw.textPath),
    taskIdPath: path(raw.taskIdPath),
    pollUrl: str(raw.pollUrl, 500),
    pollUrlPath: path(raw.pollUrlPath),
    statusPath: path(raw.statusPath),
    doneValues: strList(raw.doneValues),
    failedValues: strList(raw.failedValues),
    errorPath: path(raw.errorPath),
    costPath: path(raw.costPath),
  };
}

const API_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const HEADER_RE = /^[A-Za-z0-9-]{1,60}$/;

export function sanitizeCustomApi(raw: unknown): CustomApi | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id, 40).toLowerCase();
  if (!API_ID_RE.test(id)) return null;
  const headers: Record<string, string> = {};
  if (isObj(raw.headers))
    for (const [k, v] of Object.entries(raw.headers))
      if (HEADER_RE.test(k) && typeof v === "string") headers[k] = v.slice(0, 500);
  const authHeader = str(raw.authHeader, 60);
  return {
    id,
    label: str(raw.label, 60) || id,
    baseUrl: str(raw.baseUrl, 300).replace(/\/+$/, ""),
    apiKey: str(raw.apiKey, 500),
    authHeader: authHeader === "" || HEADER_RE.test(authHeader) ? authHeader : "Authorization",
    authPrefix: typeof raw.authPrefix === "string" ? raw.authPrefix.slice(0, 40) : "Bearer ",
    headers,
  };
}
