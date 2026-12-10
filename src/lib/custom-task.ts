import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import fs from "fs";
import path from "path";

const PREFIX = "cx_";
const SECRET_FILE = path.join(process.cwd(), "data", "secrets", "custom-task.key");

let secret: Buffer | null = null;

function getSecret(): Buffer {
  if (secret) return secret;
  try {
    secret = fs.readFileSync(SECRET_FILE);
  } catch {
    fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true, mode: 0o700 });
    try {
      fs.writeFileSync(SECRET_FILE, randomBytes(32), { flag: "wx", mode: 0o600 });
    } catch {}
    secret = fs.readFileSync(SECRET_FILE);
  }
  return secret;
}

function sign(payload: string): string {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

export type CustomTask = { poll?: string; result?: string };

export function encodeCustomTask(t: CustomTask): string {
  const payload = Buffer.from(JSON.stringify(t), "utf8").toString("base64url");
  return `${PREFIX}${payload}.${sign(payload)}`;
}

export function decodeCustomTask(id: string): CustomTask | null {
  if (!id.startsWith(PREFIX)) return null;
  const [payload, mac] = id.slice(PREFIX.length).split(".");
  if (!payload || !mac) return null;
  const want = Buffer.from(sign(payload));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const t = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as CustomTask;
    const ok = (u: unknown) => typeof u === "string" && /^https?:\/\//i.test(u);
    if (t.poll && !ok(t.poll)) return null;
    if (t.result && !ok(t.result)) return null;
    return t.poll || t.result ? t : null;
  } catch {
    return null;
  }
}
