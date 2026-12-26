"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { VideoSections } from "@/components/video-panel";
import type { ImageSections } from "@/components/image-panel";
import SettingsMenu from "@/components/settings-menu";
import { ModelSettings } from "./model-settings";
import Link from "next/link";
import Studio, { type StudioWorkspace } from "@/components/studio";
import { HiddenProjectGate } from "@/components/hidden-lock";
import { Btn, IconBtn } from "@/components/ui";
import { Brand, Choices, Glyph, useDesign, type Design } from "./designs";
import { Library } from "./library";
import s from "./preview.module.css";

export function ProjectPreview({ projectId, name }: { projectId: string | null; name: string | null }) {
  const open = (projectName: string) => (
    <Studio key={projectId} projectId={projectId} projectName={projectName}
      renderWorkspace={(workspace) => <Preview workspace={workspace} />} />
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

const modes = [
  ["video", "Video", "film"],
  ["image", "Images", "images"],
  ["director", "Director", "director"],
  ["characters", "Characters", "characters"],
  ["library", "Library", "library"],
  ["analytics", "Analytics", "analytics"],
] as const;

type Widths = {
  left: number;
  right: number;
  setLeft: (width: number) => void;
  setRight: (width: number) => void;
};

function Split({ widths, left, children, right, centerRef, kind }: {
  widths: Widths;
  left: ReactNode;
  children: ReactNode;
  right: ReactNode;
  centerRef?: (el: HTMLDivElement | null) => void;
  kind: "director" | "characters";
}) {
  return (
    <div className={s.surface} data-mode={kind}>
      <aside className={s.side}>{left}</aside>
      <Divider side="library" width={widths.left} resize={widths.setLeft} />
      <div ref={centerRef} className={s.center}>{children}</div>
      <Divider side="settings" width={widths.right} resize={widths.setRight} />
      <aside className={s.right}>{right}</aside>
    </div>
  );
}

function Preview({ workspace: w }: { workspace: StudioWorkspace }) {
  const { projectId, projectName, activeCount, configured, banner, tab, setTab } = w;
  const { design, choose } = useDesign();
  const [left, setLeft] = useState(25);
  const [right, setRight] = useState(25);
  const widths = { left, right, setLeft, setRight };
  const [jobsOnly, setJobsOnly] = useState(false);
  const classic = `/p/${projectId ?? "none"}`;
  const toPicker = (event: { preventDefault: () => void }) => w.navigate(event, "/preview");
  const mode = tab === "video" ? design : "workspace";
  const openModels = () => setTab("models");
  const memory = "genforge.workspace.tab." + (projectId ?? "none");
  const restored = useRef(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const stored = sessionStorage.getItem(memory);
        const found = modes.find(([value]) => value === stored);
        if (found) setTab(found[0]);
      } catch {}
      restored.current = true;
    });
    return () => cancelAnimationFrame(id);
  }, [memory, setTab]);

  useEffect(() => {
    if (!restored.current || tab === "models") return;
    try { sessionStorage.setItem(memory, tab); } catch {}
  }, [memory, tab]);

  function select(value: StudioWorkspace["tab"]) {
    setTab(value);
    setJobsOnly(false);
  }

  const jumpToJobs = () => {
    if (tab !== "video" && tab !== "image") select("video");
    w.setAssetPane("generated");
    setJobsOnly(true);
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>("[data-active=true] [data-library]");
      el?.scrollTo({ top: 0 });
      el?.scrollIntoView({ block: "nearest" });
    });
  };

  const generation = (form: VideoSections | ImageSections, video: boolean) => (
    <GenerationSurface
      w={w} form={form} widths={widths}
      active={tab === (video ? "video" : "image")}
      design={video ? design : "workspace"}
      layoutPicker={video ? <Choices design={design} choose={choose} /> : null}
      jobsOnly={jobsOnly} setJobsOnly={setJobsOnly}
    />
  );

  return (
    <div className={s.studio} data-design={mode} style={{
      "--left": left + "vw", "--right": right + "vw",
    } as CSSProperties}>
      <header className={s.top}>
        <Link href="/preview" onNavigate={toPicker} title="Workspace projects" aria-label="Workspace projects"><Brand /></Link>
        <Link className={s.project} href="/preview" onNavigate={toPicker} title={projectName}>
          <Glyph name="folder" /><span>{projectName}</span><Glyph name="down" />
        </Link>
        <nav className={s.modes} aria-label="Studio modes">
          {modes.map(([id, label, icon]) => (
            <button type="button" key={id} aria-current={tab === id ? "page" : undefined} onClick={() => select(id)}>
              <Glyph name={icon} />{label}
            </button>
          ))}
        </nav>
        <div className={s.tools}>
          {activeCount > 0 ? (
            <Btn variant="ghost" size="sm" onClick={jumpToJobs}>{activeCount} running</Btn>
          ) : <span className={s.live} title="Rewrites and generations may cost credits"><i />Live</span>}
          <IconBtn title="Models and API keys" active={tab === "models"} onClick={openModels}><Glyph name="sliders" /></IconBtn>
          <SettingsMenu previewHref={classic} navigate={w.navigate} onModels={openModels} />
          <Link className={s.link} href={classic} onNavigate={(event) => w.navigate(event, classic)} prefetch={false}>
            <Glyph name="back" />Classic
          </Link>
        </div>
      </header>
      {configured === false && tab !== "models" && (
        <p className={s.alert}>No models available. <Btn size="sm" variant="ghost" onClick={openModels}>Check models and API keys</Btn></p>
      )}
      {banner && <div className={s.alert} role="status">
        {banner}
        <IconBtn title="Dismiss message" onClick={w.dismissBanner}><Glyph name="close" /></IconBtn>
      </div>}
      <div hidden={tab !== "video"} data-active={tab === "video"} className={s.mode}>
        {w.video((form) => generation(form, true))}
      </div>
      <div hidden={tab !== "image"} data-active={tab === "image"} className={s.mode}>
        {w.image((form) => generation(form, false))}
      </div>
      <div hidden={tab !== "director"} className={s.mode}>
        {w.director((form) => (
          <Split widths={widths} kind="director" centerRef={w.setDirectorSlot}
            left={form.history || (
              <div className={s.historyEmpty}>
                <h2>Storyboards</h2>
                <Glyph name="director" />
                <p>Your saved storyboards and revisions will appear here.</p>
              </div>
            )}
            right={<>{form.actions}{form.cast}</>}>
            <h1>Director</h1>
            {form.premise}
            {form.error}
            {form.script}
          </Split>
        ))}
      </div>
      <div hidden={tab !== "characters"} className={s.mode}>
        {w.characters((form) => (
          <Split widths={widths} kind="characters" left={form.list}
            right={<>
              <h2>Reference images</h2>
              {tab === "characters" && (
                <Library workspace={w} form={form} design="workspace" jobsOnly={false} setJobsOnly={setJobsOnly}
                  showEditor={() => document.getElementById("character-editor")?.scrollIntoView({ block: "nearest" })} />
              )}
            </>}>
            <h1 id="character-editor">Characters</h1>
            {form.editor}
          </Split>
        ))}
      </div>
      <div className={s.reports} hidden={tab !== "analytics"}>
        <h1>Analytics</h1>
        {w.analytics}
      </div>
      {tab === "library" && (
        <main className={s.manager}>
          <div className={s.libraryHead}>
            <h1>Library</h1>
            <div className={s.tabs}>
              {(["generated", "uploaded", "prompts"] as const).map((id) => (
                <button key={id} type="button" aria-pressed={w.assetPane === id}
                  onClick={() => w.setAssetPane(id)}>
                  {id === "prompts" ? "Saved prompts" : id === "generated" ? "Generated" : "Uploads"}
                </button>
              ))}
            </div>
          </div>
          {w.libraryContent}
        </main>
      )}
      {tab === "models" && <ModelSettings onSaved={w.refreshModels} />}
    </div>
  );
}

function GenerationSurface({ w, form, widths, design, active, layoutPicker, jobsOnly, setJobsOnly }: {
  w: StudioWorkspace;
  form: VideoSections | ImageSections;
  widths: Widths;
  design: Design;
  active: boolean;
  layoutPicker: ReactNode;
  jobsOnly: boolean;
  setJobsOnly: (value: boolean) => void;
}) {
  const [references, setReferences] = useState(false);
  const [settings, setSettings] = useState(false);
  const [compact, setCompact] = useState(false);
  const desk = design === "workspace";
  const gallery = design === "gallery";
  const folded = gallery && compact;
  const video = "model" in form;
  const editor = useRef<HTMLDivElement>(null);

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
    <>
      <main className={s.surface} data-mode={video ? "video" : "image"}>
        <div className={s.library} data-library>
          {active && <Library workspace={w} form={form} design={design} showEditor={showEditor}
            jobsOnly={jobsOnly} setJobsOnly={setJobsOnly} />}
        </div>
        {desk && <Divider side="library" width={widths.left} resize={widths.setLeft} />}
        <div className={s.composer} ref={editor} data-folded={folded}>
          <div className={s.heading}>
            <h1>{!video ? "Image editor" : gallery ? "Compose" : desk ? "Video editor" : "Create a video"}</h1>
            {layoutPicker}
            {gallery && <Btn size="sm" variant="ghost" onClick={() => setCompact(!compact)}>
              <Glyph name={folded ? "pen" : "down"} />{folded ? "Write prompt" : "Minimize"}
            </Btn>}
          </div>
          {form.undo}
          <div className={s.prompt} hidden={folded}>{form.prompt}</div>
          {video && <div className={s.controls} hidden={folded}>
            <button type="button" aria-expanded={desk || references} aria-controls="media-panel"
              onClick={() => toggleSection("media")}>
              <Glyph name="images" />References <b>{form.referenceCount}</b><Glyph name="down" />
            </button>
            <button type="button" aria-expanded={desk || settings} aria-controls="output-panel"
              title="Output settings" onClick={() => toggleSection("output")}>
              <Glyph name="sliders" /><strong>{form.model}</strong>
              <span>{form.resolution}</span><span>{form.ratio}</span><span>{form.duration}</span><Glyph name="down" />
            </button>
          </div>}
          <div className={s.references} id={video ? "media-panel" : "image-media-panel"} hidden={folded || (!desk && !references)}>
            {form.references}
          </div>
          <div className={s.inspector} id={video ? "output-panel" : "image-output-panel"} hidden={folded || (!desk && !settings)}>
            {form.settings}
          </div>
          <div className={s.submit} hidden={folded}>
            <span>Live generation uses your provider’s credits.</span>
            {form.actions}
          </div>
        </div>
        {desk && <Divider side="settings" width={widths.right} resize={widths.setRight} />}
      </main>
      {active && video && form.notices.length > 0 && <div role="status" className={s.toasts}>
        {form.notices.map((text, i) => <p key={i}>{text}</p>)}
      </div>}
    </>
  );
}
