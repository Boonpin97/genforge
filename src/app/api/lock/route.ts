import { NextRequest, NextResponse } from "next/server";
import {
  LockError,
  hasPassword,
  requestUnlocked,
  setPassword,
  unlock,
} from "@/lib/project-lock";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const [has, unlocked] = await Promise.all([hasPassword(), requestUnlocked(req)]);
  return NextResponse.json({ hasPassword: has, unlocked });
}

export async function POST(req: NextRequest) {
  let body: { action?: unknown; password?: unknown; current?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { code: "BadRequest", message: "Invalid JSON body." },
      { status: 400 }
    );
  }
  const password = typeof body.password === "string" ? body.password : "";
  const current = typeof body.current === "string" ? body.current : undefined;
  try {
    if (body.action === "set") {
      const token = await setPassword(password, current);
      return NextResponse.json({ token });
    }
    if (body.action === "unlock") {
      const token = await unlock(password);
      return NextResponse.json({ token });
    }
    return NextResponse.json(
      { code: "BadRequest", message: "Unknown action." },
      { status: 400 }
    );
  } catch (err) {
    if (err instanceof LockError)
      return NextResponse.json(
        { code: "Locked", message: err.message },
        { status: err.status }
      );
    throw err;
  }
}
