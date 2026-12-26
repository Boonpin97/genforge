"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Studio, { type StudioWorkspace } from "@/components/studio";
import type { VideoSections } from "@/components/video-panel";
import type { ImageSections } from "@/components/image-panel";
import { HiddenProjectGate } from "@/components/hidden-lock";
import ProjectName from "@/components/project-name";
import SettingsMenu from "@/components/settings-menu";
import { Btn, IconBtn } from "@/components/ui";
import { formatSGD } from "@/lib/pricing";
import s from "./classic-plus.module.css";

export function ClassicPlus({ projectId, name }: { projectId: string | null; name: string | null }) {
  const open = (projectName: string) => (
    <Studio key={projectId} projectId={projectId} projectName={projectName}
      renderWorkspace={w => <SplitStudio w={w} />} />
  );
  if (projectId && name === null) return <HiddenProjectGate projectId={projectId} renderProject={open} />;
  return open(name ?? "Unassigned");
}

const tools = [
  ["video", "Video"], ["image", "Images"], ["characters", "Characters"],
  ["director", "Director"], ["analytics", "Analytics"],
] as const;
const panes = [["generated", "Generated"], ["uploaded", "Uploaded"], ["prompts", "Prompts"]] as const;
const splitKey = "genforge.classicPlus.split";

function SplitStudio({ w }: { w: StudioWorkspace }) {
  const { projectId, projectName, tab, setTab, activeCount, assetPane, setAssetPane } = w;
  const classic = "/p/" + (projectId ?? "none");
  const [split, setSplit] = useState(45);
  const [story, setStory] = useState<HTMLDivElement | null>(null);
  const { setDirectorSlot } = w;
  const storyRef = useCallback((node: HTMLDivElement | null) => {
    setStory(node);
    setDirectorSlot(node);
  }, [setDirectorSlot]);
  const main = useRef<HTMLElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const assets = useRef<HTMLElement>(null);
  const cost = w.gallery.reduce((sum, item) =>
    sum + (item.status === "succeeded" ? item.estimate ?? 0 : 0), 0);
  const resize = (value: number) => {
    const percent = Math.min(74, Math.max(30, Math.round(value)));
    setSplit(percent);
    try { localStorage.setItem(splitKey, String(percent)); } catch {}
  };
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const saved = Number(localStorage.getItem(splitKey) ?? localStorage.getItem("genforge.split"));
        if (saved >= 30 && saved <= 74) setSplit(saved);
      } catch {}
    });
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const panel = column.current;
    if (!panel) return;
    panel.scrollTo({ top: 0 });
    if (panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: "start" });
  }, [tab]);

  useEffect(() => {
    if (w.banner) column.current?.scrollTo({ top: 0 });
  }, [w.banner]);

  function showResults() {
    if (tab === "director") setTab("video");
    setAssetPane("generated");
    requestAnimationFrame(() => {
      assets.current?.scrollIntoView({ block: "nearest" });
      assets.current?.lastElementChild?.scrollTo({ top: 0 });
    });
  }

  return (
    <div className={s.studio}>
      <header className={s.header}>
        <Link className={s.back} href="/classic-plus" aria-label="Back to projects"
          onNavigate={e => w.navigate(e, "/classic-plus")}>←</Link>
        <strong className={s.brand}>GENFORGE</strong>
        <span className={s.edition}>Classic+</span>
        <ProjectName projectId={projectId} initialName={projectName} />
        <div className={s.tools}>
          {activeCount > 0 && <Btn size="sm" variant="ghost" onClick={showResults}>{activeCount} running</Btn>}
          <span className={s.status} data-ready={w.configured}>
            {w.configured === null ? "Checking" : w.configured ? "Keys ready" : "No key"}
          </span>
          <span className={s.cost} title="Estimated project cost in SGD. USD × 1.3 unless the provider reports charges.">
            Est. <b>{formatSGD(cost)}</b>
          </span>
          <SettingsMenu previewHref={"/preview/" + (projectId ?? "none")} navigate={w.navigate} />
          <Link href={classic} prefetch={false} onNavigate={e => w.navigate(e, classic)} className={s.link}>Classic</Link>
        </div>
      </header>
      <main ref={main} className={s.split} style={{ "--split": split + "%" } as CSSProperties}>
        <div className={s.column} ref={column}>
          <nav className={s.tabs} aria-label="Studio tools">
            {tools.map(([id, label]) => (
              <button key={id} type="button" aria-current={tab === id ? "page" : undefined}
                onClick={() => setTab(id)}>{label}</button>
            ))}
          </nav>
          {w.configured === false && <Link href="/models" className={s.message}>Add a key and enable a model</Link>}
          {w.banner && <div role="status" className={s.message}>
            {w.banner}<IconBtn title="Dismiss" onClick={w.dismissBanner}>×</IconBtn>
          </div>}
          <div hidden={tab !== "video"}>{w.video(form => <Composer form={form} />)}</div>
          <div hidden={tab !== "image"}>{w.image(form => <Composer form={form} />)}</div>
          <div hidden={tab !== "characters"} className={s.extra}>{w.characters()}</div>
          <div hidden={tab !== "director"} className={s.director}>
            {w.director(form => (
              <div>
                {form.premise}
                {form.cast}
                {form.actions}
                {form.error}
                {story && createPortal(<>{form.history}{form.script}</>, story)}
              </div>
            ))}
          </div>
          <div hidden={tab !== "analytics"} className={s.extra}>{w.analytics}</div>
        </div>
        <div role="separator" aria-orientation="vertical" tabIndex={0} className={s.divider}
          title="Drag to resize. Double-click to reset." aria-label="Resize panels"
          aria-valuemin={30} aria-valuemax={74} aria-valuenow={split}
          onDoubleClick={() => resize(45)}
          onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e => {
            const rect = main.current?.getBoundingClientRect();
            if (rect && e.currentTarget.hasPointerCapture(e.pointerId))
              resize(100 * (e.clientX - rect.left) / rect.width);
          }}
          onKeyDown={e => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            resize(split + (e.key === "ArrowLeft" ? -1 : 1));
          }}
        />
        <aside className={s.library} ref={assets}>
          {tab === "director" ? (
            <div key="story" className={s.story} ref={storyRef} />
          ) : (
            <>
              <nav className={s.panes} aria-label="Library">
                {panes.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={assetPane === id}
                    onClick={() => setAssetPane(id)}>{label}</button>
                ))}
              </nav>
              {w.libraryContent}
            </>
          )}
        </aside>
      </main>
    </div>
  );
}

function Composer({ form }: { form: VideoSections | ImageSections }) {
  const video = "model" in form;
  const settings = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState(false);
  return (
    <div className={s.composer} data-kind={video ? "video" : "image"}>
      {form.undo}
      <div className={s.prompt}>{form.prompt}</div>
      <div className={s.references}>{form.references}</div>
      {video && form.notices.length > 0 && (
        <div className={s.message} role="status">{form.notices.join(" ")}</div>
      )}
      <div ref={settings} className={s.output} tabIndex={-1} data-notes={notes}>
        {form.settings}
        <button type="button" aria-expanded={notes} className={s.notes} onClick={() => {
          setNotes(!notes);
          if (!notes) requestAnimationFrame(() => settings.current?.scrollIntoView({ block: "start" }));
        }}>
          {notes ? "Hide model notes" : "Show model notes"}
        </button>
      </div>
      <div className={s.submit}>
        {form.actions}
        <button type="button" className={s.jump} title="Jump to output settings" aria-label="Output settings"
          onClick={() => {
            settings.current?.focus({ preventScroll: true });
            settings.current?.scrollIntoView({ block: "start" });
          }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
            <path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8" />
            <circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="11" cy="18" r="2"/>
          </svg>
          <span>{video ? form.model : "Output settings"}</span>
          {video && <small>{form.resolution} · {form.ratio === "adaptive" ? "Auto" : form.ratio}</small>}
        </button>
      </div>
    </div>
  );
}
