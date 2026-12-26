"use client";

import { useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import Studio, { type VideoWorkspace } from "@/components/studio";
import { HiddenProjectGate } from "@/components/hidden-lock";
import { Btn, IconBtn } from "@/components/ui";
import { Brand, Choices, Glyph, useDesign } from "./designs";
import { Library } from "./library";
import s from "./preview.module.css";

export function ProjectPreview({ projectId, name }: { projectId: string | null; name: string | null }) {
  const open = (projectName: string) => (
    <Studio key={projectId} projectId={projectId} projectName={projectName}
      renderVideo={(workspace) => <Preview workspace={workspace} />} />
  );
  if (projectId && name === null)
    return <HiddenProjectGate projectId={projectId} renderProject={open} />;
  return open(name ?? "Unassigned");
}

function Divider({ side, width, resize }: {
  side: "library" | "settings";
  width: number;
  resize: (width: number) => void;
}) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  const direction = side === "library" ? 1 : -1;
  const set = (value: number) => resize(Math.round(Math.max(22, Math.min(30, value))));
  return (
    <div role="separator" aria-orientation="vertical" tabIndex={0}
      aria-label={`Resize ${side}`} aria-valuemin={22} aria-valuemax={30}
      aria-valuenow={width} className={s.divider} data-side={side}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, width };
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (start) set(start.width + direction * (e.clientX - start.x) / window.innerWidth * 100);
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          set(width + (e.key === "ArrowLeft" ? -direction : direction));
        }
      }}
    />
  );
}

function Preview({ workspace }: { workspace: VideoWorkspace }) {
  const { projectId, projectName, activeCount, form, configured, banner } = workspace;
  const { design, choose } = useDesign();
  const [libraryWidth, setLibraryWidth] = useState(25);
  const [settingsWidth, setSettingsWidth] = useState(25);
  const [references, setReferences] = useState(false);
  const [settings, setSettings] = useState(false);
  const [compact, setCompact] = useState(false);
  const [jobsOnly, setJobsOnly] = useState(false);
  const desk = design === "workspace";
  const gallery = design === "gallery";
  const folded = gallery && compact;
  const classic = `/p/${projectId ?? "none"}`;
  const toPicker = (event: { preventDefault: () => void }) => workspace.navigate(event, "/preview");
  const editor = useRef<HTMLDivElement>(null);
  const library = useRef<HTMLDivElement>(null);

  function showEditor(withReferences: boolean) {
    setCompact(false);
    if (withReferences) {
      setReferences(true);
      if (gallery) setSettings(false);
    }
    requestAnimationFrame(() => {
      editor.current?.scrollTo({ top: 0 });
      editor.current?.scrollIntoView({ block: "nearest" });
    });
  }

  function toggleSection(section: "media" | "output") {
    const opening = section === "media" ? !references : !settings;
    if (section === "media") {
      setReferences(opening);
      if (gallery) setSettings(false);
    } else {
      setSettings(opening);
      if (gallery) setReferences(false);
    }
    if (opening && gallery) requestAnimationFrame(() => {
      document.getElementById(section + "-panel")?.scrollIntoView({ block: "start" });
    });
  }

  return (
    <div className={s.studio} data-design={design}>
      <header className={s.top}>
        <Link href="/preview" onNavigate={toPicker} title="Preview projects" aria-label="Preview projects"><Brand /></Link>
        <Link className={s.project} href="/preview" onNavigate={toPicker} title={projectName}><Glyph name="folder" />
          <span>{projectName}</span><Glyph name="down" />
        </Link>
        <Choices design={design} choose={choose} />
        <div className={s.tools}>
          <span className={s.live} title="Rewrites and generations may cost credits"><i />Live</span>
          {activeCount > 0 && (
            <Btn variant="ghost" size="sm" onClick={() => {
              workspace.setAssetPane("generated");
              setJobsOnly(true);
              library.current?.scrollTo({ top: 0 });
              library.current?.scrollIntoView({ block: "nearest" });
            }}>{activeCount} running</Btn>
          )}
          <Link className={s.link} href={classic} onNavigate={(event) => workspace.navigate(event, classic)} prefetch={false}>
            <Glyph name="back" />Classic
          </Link>
        </div>
      </header>
      {configured === false && (
        <p className={s.alert}>No models available. <Link href="/models">Check models and API keys</Link></p>
      )}
      {banner && <div className={s.alert} role="status">
        {banner}
        <IconBtn title="Dismiss message" onClick={workspace.dismissBanner}><Glyph name="close" /></IconBtn>
      </div>}
      <main className={s.surface} style={{
        "--left": libraryWidth + "vw", "--right": settingsWidth + "vw",
      } as CSSProperties}>
        <div className={s.library} ref={library}>
          <Library workspace={workspace} design={design} showEditor={showEditor}
            jobsOnly={jobsOnly} setJobsOnly={setJobsOnly} />
        </div>
        {desk && <Divider side="library" width={libraryWidth} resize={setLibraryWidth} />}
        <div className={s.composer} ref={editor} data-folded={folded}>
          <div className={s.heading}>
            <h1>{gallery ? "Compose" : desk ? "Video editor" : "Create a video"}</h1>
            {gallery && <Btn size="sm" variant="ghost" onClick={() => setCompact(!compact)}>
              <Glyph name={folded ? "pen" : "down"} />{folded ? "Write prompt" : "Minimize"}
            </Btn>}
          </div>
          {form.undo}
          <div className={s.prompt} hidden={folded}>{form.prompt}</div>
          <div className={s.controls} hidden={folded}>
            <button type="button" aria-expanded={desk || references} aria-controls="media-panel"
              onClick={() => toggleSection("media")}>
              <Glyph name="images" />References <b>{form.referenceCount}</b><Glyph name="down" />
            </button>
            <button type="button" aria-expanded={desk || settings} aria-controls="output-panel"
              title="Output settings" onClick={() => toggleSection("output")}>
              <Glyph name="sliders" /><strong>{form.model}</strong>
              <span>{form.resolution}</span><span>{form.ratio}</span><span>{form.duration}</span><Glyph name="down" />
            </button>
          </div>
          <div className={s.references} id="media-panel" hidden={folded || (!desk && !references)}>
            {form.references}
          </div>
          <div className={s.inspector} id="output-panel" hidden={folded || (!desk && !settings)}>
            {form.settings}
          </div>
          <div className={s.submit} hidden={folded}>
            <span>Live generation uses your provider’s credits.</span>
            {form.actions}
          </div>
        </div>
        {desk && <Divider side="settings" width={settingsWidth} resize={setSettingsWidth} />}
      </main>
      {form.notices.length > 0 && <div role="status" className={s.toasts}>
        {form.notices.map((text, i) => <p key={i}>{text}</p>)}
      </div>}
    </div>
  );
}
