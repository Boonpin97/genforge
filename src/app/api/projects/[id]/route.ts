import { NextRequest, NextResponse } from "next/server";
import { deleteProject, getProject, updateProject } from "@/lib/projects";
import { hasPassword, requestUnlocked } from "@/lib/project-lock";

export const runtime = "nodejs";

const notFound = () => NextResponse.json(
  { code: "NotFound", message: "Project not found." },
  { status: 404 }
);

async function visible(req: NextRequest, id: string) {
  const project = await getProject(id);
  if (!project) return null;
  if (project.hidden && !(await requestUnlocked(req))) return null;
  return project;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const project = await visible(req, id);
  if (!project) return notFound();
  return NextResponse.json({ project });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let body: { name?: string; description?: string; hidden?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { code: "BadRequest", message: "Invalid JSON body." },
      { status: 400 }
    );
  }
  if (!(await visible(req, id))) return notFound();
  const hidden = typeof body.hidden === "boolean" ? body.hidden : undefined;
  if (hidden && !(await hasPassword()))
    return NextResponse.json(
      {
        code: "NoPassword",
        message: "Set a password first, so hidden projects can be shown again.",
      },
      { status: 409 }
    );
  try {
    const project = await updateProject(id, {
      name: body.name,
      description: body.description,
      hidden,
    });
    if (!project) return notFound();
    return NextResponse.json({ project });
  } catch (err) {
    return NextResponse.json(
      {
        code: "BadRequest",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 400 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!(await visible(req, id))) return notFound();
  const ok = await deleteProject(id);
  if (!ok) return notFound();
  return NextResponse.json({ ok: true });
}
