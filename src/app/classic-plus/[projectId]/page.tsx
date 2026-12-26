import { notFound } from "next/navigation";
import { getProject } from "@/lib/projects";
import { ClassicPlus } from "../studio";

export default async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (projectId === "none") return <ClassicPlus projectId={null} name="Unassigned" />;
  const project = await getProject(projectId);
  if (!project) notFound();
  return <ClassicPlus key={project.id} projectId={project.id} name={project.hidden ? null : project.name} />;
}
