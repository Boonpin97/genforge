import { lookup } from "node:dns/promises";
import type { LookupAddress, LookupOptions } from "node:dns";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { customApiFor, readConfig } from "./config";
import { ApiErrorLike } from "./errors";
import { fillUrl, getPath, renderBody } from "./custom-api-shared";
import { upstreamModelId, type CustomApi, type ModelEntry } from "./model-catalog";
import type { ApiError } from "./types";

const TIMEOUT_MS = 300_000;

export type CustomSubmit =
  | { ok: true; result: string; text?: undefined; cost: number | null; raw: unknown }
  | { ok: true; text: string; result?: undefined; cost: number | null; raw: unknown }
  | { ok: true; pollUrl: string; taskId: string; result?: undefined; text?: undefined; cost: null; raw: unknown }
  | { ok: false; status: number; error: ApiError };

export type CustomPoll =
  | { status: "running" }
  | { status: "succeeded"; result: string; cost: number | null }
  | { status: "failed"; error: ApiError };

async function apiFor(entry: ModelEntry): Promise<CustomApi> {
  const api = customApiFor(await readConfig(), entry);
  if (!api || !entry.api)
    throw new ApiErrorLike("MissingConfig", `${entry.label}'s custom API is missing. Fix it on the Models page.`);
  return api;
}

function headersFor(api: CustomApi, json: boolean): Record<string, string> {
  const h: Record<string, string> = { ...api.headers };
  if (json) h["Content-Type"] = "application/json";
  if (api.apiKey && api.authHeader) h[api.authHeader] = `${api.authPrefix}${api.apiKey}`;
  return h;
}

const PRIVATE = (() => {
  const list = new BlockList();
  for (const [net, bits] of [
    ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
    ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
  ] as const)
    list.addSubnet(net, bits, "ipv4");
  for (const [net, bits] of [
    ["::", 127], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["2002::", 16],
    ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
  ] as const)
    list.addSubnet(net, bits, "ipv6");
  return list;
})();

const MAX_POLL_BYTES = 5 * 1024 * 1024;

function isPrivateAddress(address: string, family: number): boolean {
  return PRIVATE.check(address, family === 6 ? "ipv6" : "ipv4");
}

function bareHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[/, "").replace(/\]$/, "");
}

function publicLookup(
  hostname: string,
  options: LookupOptions,
  callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void
) {
  const host = bareHost(hostname);
  const refuse = () => {
    const err: NodeJS.ErrnoException = new Error(`${host} resolves to a local or private address`);
    err.code = "EPRIVATEADDR";
    callback(err, "");
  };
  if (host === "localhost" || host.endsWith(".localhost")) return refuse();
  lookup(host, { all: true, verbatim: true })
    .then((addrs) => {
      if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address, a.family))) return refuse();
      if (options.all) return callback(null, addrs);
      callback(null, addrs[0].address, addrs[0].family);
    })
    .catch((err) => callback(err, ""));
}

function sendPinned(url: string): Promise<{ status: number; body: unknown }> {
  const target = new URL(url);
  const host = bareHost(target.hostname);
  const literal = isIP(host);
  if (literal && isPrivateAddress(host, literal))
    return Promise.reject(new ApiErrorLike("InvalidPollUrl", "The API gave a poll URL on a local or private address, which is not allowed."));
  const request = target.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = request(target, { method: "GET", lookup: publicLookup, timeout: TIMEOUT_MS }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX_POLL_BYTES) req.destroy(new Error("The poll response is too large"));
        else chunks.push(c);
      });
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let body: unknown = text;
        try {
          body = text ? JSON.parse(text) : {};
        } catch {}
        resolve({ status: res.statusCode ?? 0, body });
      });
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("Timed out")));
    req.on("error", (err: NodeJS.ErrnoException) =>
      reject(
        err.code === "EPRIVATEADDR"
          ? new ApiErrorLike("InvalidPollUrl", "The API gave a poll URL on a local or private address, which is not allowed.")
          : new ApiErrorLike("NetworkError", `Failed to reach ${target.host}: ${err.message}`)
      )
    );
    req.end();
  });
}

function urlFor(api: CustomApi, path: string): string {
  return /^https?:\/\//i.test(path) ? path : `${api.baseUrl}${path}`;
}

async function send(
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string }
): Promise<{ status: number; body: unknown }> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new ApiErrorLike(
      "NetworkError",
      `Failed to reach ${new URL(url).host}: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  const text = await res.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {}
  return { status: res.status, body };
}

function errorOf(entry: ModelEntry, status: number, body: unknown): ApiError {
  const path = entry.api?.template.errorPath;
  const found = path ? getPath(body, path) : undefined;
  const message =
    typeof found === "string"
      ? found
      : found !== undefined
        ? JSON.stringify(found).slice(0, 800)
        : typeof body === "string"
          ? body.slice(0, 800)
          : JSON.stringify(body).slice(0, 800);
  return { code: `HTTP_${status}`, message: message || `The API answered ${status} with no message.` };
}

function costOf(entry: ModelEntry, body: unknown): number | null {
  const p = entry.api?.template.costPath;
  const v = p ? Number(getPath(body, p)) : NaN;
  return Number.isFinite(v) && v >= 0 ? v : null;
}

function asMedia(entry: ModelEntry, v: unknown): string | null {
  const first = Array.isArray(v) ? v[0] : v;
  if (typeof first !== "string" || !first) return null;
  if (/^(https?:|data:)/i.test(first)) return first;
  if (entry.api?.template.resultIsBase64 || /^[A-Za-z0-9+/=\s]{200,}$/.test(first)) {
    const mime = entry.kind === "video" ? "video/mp4" : "image/png";
    return `data:${mime};base64,${first.replace(/\s/g, "")}`;
  }
  return null;
}

export async function callCustom(
  entry: ModelEntry,
  vars: Record<string, unknown>
): Promise<CustomSubmit> {
  const api = await apiFor(entry);
  const t = entry.api!.template;
  const rendered = renderBody(t.body, { ...vars, model: upstreamModelId(entry) });
  if (!rendered.ok) return { ok: false, status: 400, error: { code: "BadTemplate", message: rendered.error } };
  const body = t.method === "GET" ? undefined : JSON.stringify(rendered.value ?? {});
  const res = await send(urlFor(api, t.path), {
    method: t.method,
    headers: headersFor(api, body !== undefined),
    body,
  });
  if (res.status < 200 || res.status >= 300)
    return { ok: false, status: res.status >= 400 ? res.status : 502, error: errorOf(entry, res.status, res.body) };
  if (entry.kind === "text") {
    const text = getPath(res.body, t.textPath);
    if (typeof text !== "string" || !text)
      return {
        ok: false,
        status: 502,
        error: { code: "EmptyResult", message: `No text at "${t.textPath}" in the API's answer.` },
      };
    return { ok: true, text, cost: costOf(entry, res.body), raw: res.body };
  }
  if (t.mode === "async") {
    const taskId = t.taskIdPath ? String(getPath(res.body, t.taskIdPath) ?? "") : "";
    const fromBody = t.pollUrlPath ? getPath(res.body, t.pollUrlPath) : undefined;
    const pollUrl =
      typeof fromBody === "string" && fromBody
        ? fromBody
        : t.pollUrl
          ? fillUrl(t.pollUrl, { base: api.baseUrl, task_id: taskId })
          : "";
    if (!pollUrl || (!taskId && !fromBody))
      return {
        ok: false,
        status: 502,
        error: {
          code: "EmptyResult",
          message: `The API accepted the job but no task id or poll URL was found (${t.taskIdPath || t.pollUrlPath}).`,
        },
      };
    return { ok: true, pollUrl, taskId: taskId || pollUrl, cost: null, raw: res.body };
  }
  const media = asMedia(entry, getPath(res.body, t.resultPath));
  if (!media)
    return {
      ok: false,
      status: 502,
      error: { code: "EmptyResult", message: `No URL or base64 data at "${t.resultPath}" in the API's answer.` },
    };
  return { ok: true, result: media, cost: costOf(entry, res.body), raw: res.body };
}

export async function pollCustom(entry: ModelEntry, pollUrl: string): Promise<CustomPoll> {
  const api = await apiFor(entry);
  const t = entry.api!.template;
  let target: URL;
  let base: URL;
  try {
    target = new URL(pollUrl);
    base = new URL(api.baseUrl);
  } catch {
    return { status: "failed", error: { code: "InvalidPollUrl", message: "The poll URL is not a valid address." } };
  }
  if (target.protocol !== "https:" && target.protocol !== "http:")
    return { status: "failed", error: { code: "InvalidPollUrl", message: "The poll URL must use http or https." } };
  let res: { status: number; body: unknown };
  try {
    if (target.origin === base.origin) res = await send(pollUrl, { method: "GET", headers: headersFor(api, false) });
    else if (target.hostname === base.hostname) res = await send(pollUrl, { method: "GET", headers: {} });
    else res = await sendPinned(pollUrl);
  } catch (err) {
    if (err instanceof ApiErrorLike && err.code === "InvalidPollUrl")
      return { status: "failed", error: { code: err.code, message: err.message } };
    throw err;
  }
  if (res.status === 429 || res.status >= 500) return { status: "running" };
  if (res.status < 200 || res.status >= 300)
    return { status: "failed", error: errorOf(entry, res.status, res.body) };
  const raw = getPath(res.body, t.statusPath);
  const status = typeof raw === "string" ? raw : String(raw ?? "");
  const norm = (v: string) => v.trim().toLowerCase();
  if (t.failedValues.some((v) => norm(v) === norm(status)))
    return { status: "failed", error: errorOf(entry, res.status, res.body) };
  if (!t.doneValues.some((v) => norm(v) === norm(status))) return { status: "running" };
  const media = asMedia(entry, getPath(res.body, t.resultPath));
  if (!media)
    return {
      status: "failed",
      error: { code: "EmptyResult", message: `The job finished but nothing was found at "${t.resultPath}".` },
    };
  return { status: "succeeded", result: media, cost: costOf(entry, res.body) };
}

export async function runCustomToResult(
  entry: ModelEntry,
  vars: Record<string, unknown>,
  opts: { pollEveryMs?: number; timeoutMs?: number } = {}
): Promise<{ ok: true; result: string; cost: number | null } | { ok: false; status: number; error: ApiError }> {
  const sub = await callCustom(entry, vars);
  if (!sub.ok) return sub;
  if (sub.result) return { ok: true, result: sub.result, cost: sub.cost };
  if (!("pollUrl" in sub)) return { ok: false, status: 502, error: { code: "EmptyResult", message: "No result." } };
  const deadline = Date.now() + (opts.timeoutMs ?? 280_000);
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, opts.pollEveryMs ?? 3000));
    const p = await pollCustom(entry, sub.pollUrl);
    if (p.status === "succeeded") return { ok: true, result: p.result, cost: p.cost };
    if (p.status === "failed") return { ok: false, status: 502, error: p.error };
  }
  return { ok: false, status: 504, error: { code: "Timeout", message: "The custom API did not finish within the time limit." } };
}
