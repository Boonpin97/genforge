import Link from "next/link";
import { Brand, Glyph } from "../designs";
import { ModelSettings } from "../model-settings";
import s from "../preview.module.css";

export default function WorkspaceModels() {
  return (
    <div className={s.studio} data-design="workspace">
      <header className={s.top}>
        <Link href="/preview"><Brand /></Link>
        <Link href="/preview" className={s.link}><Glyph name="folder" />Projects</Link>
        <Link href="/models" className={s.link + " ml-auto"}>Classic</Link>
      </header>
      <ModelSettings />
    </div>
  );
}
