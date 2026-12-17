import { createHmac, randomBytes, scrypt, timingSafeEqual } from "crypto";
import fs from "fs/promises";
import path from "path";
import { withFileLock, writeJsonAtomic } from "./json-file";

const LOCK_FILE = path.join(process.cwd(), "data", "secrets", "hidden-lock.json");
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
export const UNLOCK_HEADER = "x-genforge-unlock";
export const MIN_PASSWORD = 4;

type LockFile = { salt: string; hash: string; secret: string };

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 64, (err, key) => (err ? reject(err) : resolve(key)))
  );
}

async function readLock(): Promise<LockFile | null> {
  try {
    const d = JSON.parse(await fs.readFile(LOCK_FILE, "utf8"));
    if (typeof d?.salt === "string" && typeof d?.hash === "string" && typeof d?.secret === "string")
      return d;
    return null;
  } catch {
    return null;
  }
}

export async function hasPassword(): Promise<boolean> {
  return (await readLock()) !== null;
}

async function matches(lock: LockFile, password: string): Promise<boolean> {
  const want = Buffer.from(lock.hash, "hex");
  const got = await derive(password, lock.salt);
  return want.length === got.length && timingSafeEqual(want, got);
}

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function issue(lock: LockFile): string {
  const payload = String(Date.now() + TOKEN_TTL_MS);
  return `${payload}.${sign(lock.secret, payload)}`;
}

export class LockError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export async function unlock(password: string): Promise<string> {
  const lock = await readLock();
  if (!lock) throw new LockError(409, "No password is set yet.");
  if (!(await matches(lock, password))) {
    await new Promise((r) => setTimeout(r, 500));
    throw new LockError(401, "That password is not right.");
  }
  return issue(lock);
}

export async function setPassword(password: string, current?: string): Promise<string> {
  if (password.length < MIN_PASSWORD)
    throw new LockError(400, `Use at least ${MIN_PASSWORD} characters.`);
  return withFileLock(LOCK_FILE, async () => {
    const lock = await readLock();
    if (lock && !(await matches(lock, current ?? ""))) {
      await new Promise((r) => setTimeout(r, 500));
      throw new LockError(401, "The current password is not right.");
    }
    const salt = randomBytes(16).toString("hex");
    const next: LockFile = {
      salt,
      hash: (await derive(password, salt)).toString("hex"),
      secret: randomBytes(32).toString("hex"),
    };
    await writeJsonAtomic(LOCK_FILE, next);
    return issue(next);
  });
}

export async function isUnlocked(token: string | null | undefined): Promise<boolean> {
  if (!token) return false;
  const lock = await readLock();
  if (!lock) return false;
  const dot = token.indexOf(".");
  if (dot < 1) return false;
  const payload = token.slice(0, dot);
  const want = Buffer.from(sign(lock.secret, payload));
  const got = Buffer.from(token.slice(dot + 1));
  if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
  return Number(payload) > Date.now();
}

export function requestUnlocked(req: Request): Promise<boolean> {
  return isUnlocked(req.headers.get(UNLOCK_HEADER));
}
