import ProjectsLanding from "@/components/projects-landing";
import { Brand } from "./designs";
import s from "./preview.module.css";

export default function PreviewPage() {
  return (
    <div className={s.dashboard} data-design="workspace">
      <ProjectsLanding workspaceBrand={<Brand />} />
    </div>
  );
}
