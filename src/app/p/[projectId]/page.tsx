import { redirect } from "next/navigation";
import { ClassicPlus } from "@/app/classic-plus/studio";
import { getProject } from "@/lib/projects";

export default async function ProjectStudio({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (projectId === "none") return <ClassicPlus projectId={null} name="Unassigned" />;
  const project = await getProject(projectId);
  if (!project) redirect("/");
  return <ClassicPlus key={project.id} projectId={project.id} name={project.hidden ? null : project.name} />;
}
