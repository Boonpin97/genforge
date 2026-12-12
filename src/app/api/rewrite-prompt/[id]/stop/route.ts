import { NextResponse } from "next/server";
import { STOPPED_MESSAGE, patchRewriteJob } from "@/lib/rewrite-jobs";

export const maxDuration = 30;

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const job = await patchRewriteJob(id, { status: "failed", error: STOPPED_MESSAGE });
  if (!job)
    return NextResponse.json(
      { code: "NotFound", message: "Rewrite job not found." },
      { status: 404 }
    );
  const acked = await patchRewriteJob(id, { consumed: true });
  return NextResponse.json({ job: acked ?? job });
}
