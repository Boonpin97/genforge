import { notFound } from "next/navigation";
import { getProject } from "@/lib/projects";
import { ProjectPreview } from "../studio-preview";

export default async function PreviewProject({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  if (projectId === "none")
    return <ProjectPreview projectId={null} name="Unassigned" />;

  const project = await getProject(projectId);
  if (!project) notFound();
  return (
    <ProjectPreview
      key={projectId}
      projectId={projectId}
      name={project.hidden ? null : project.name}
    />
  );
}
