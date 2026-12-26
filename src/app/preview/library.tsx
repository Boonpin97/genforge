"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import type { SavedPrompt, TaskRecord, UploadRecord } from "@/lib/types";
import { defaultPromptTitle } from "@/lib/prompt-title";
import type { StudioWorkspace } from "@/components/studio";
import type { CharacterSections } from "@/components/characters-panel";
import { TileVideo } from "@/components/assets-gallery";
import { ASSET_DND } from "@/components/drop-zone";
import TaskCard from "@/components/task-card";
import { Btn, IconBtn } from "@/components/ui";
import { Glyph, type Design } from "./designs";
import s from "./preview.module.css";

function Viewer({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={title} className={s.viewer} onClose={close}
      onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div>
        <header>
          <h2>{title}</h2>
          <IconBtn title="Close" onClick={() => ref.current?.close()}><Glyph name="close" /></IconBtn>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function useLibrary<T>(url: string | null, field: string, revision: number) {
  const [items, setItems] = useState<T[]>([]);
  const [error, setError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!url) return;
    let stale = false;
    fetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!Array.isArray(data[field])) throw new Error();
        if (!stale) { setItems(data[field]); setError(false); }
      })
      .catch(() => { if (!stale) setError(true); })
      .finally(() => { if (!stale) setLoaded(true); });
    return () => { stale = true; };
  }, [url, field, revision]);
  return { items, error, loaded };
}

const panes = [
  { id: "generated", label: "Results" },
  { id: "uploaded", label: "Uploads" },
  { id: "prompts", label: "Prompts" },
] as const;

function Thumb({ task, open }: { task: TaskRecord; open: () => void }) {
  const src = task.videoUrl || task.imageUrls?.[0];
  const duration = task.params?.duration;
  const stamp = new Date(task.createdAt).toLocaleString();
  return (
    <button className={s.tile} type="button" onClick={open}
      title={`${task.model} · ${stamp}`}
      aria-label={`Open ${task.kind} from ${stamp}, ${task.status}`}
      draggable={!!src}
      onDragStart={(e) => {
        if (!src) return;
        e.dataTransfer.setData(ASSET_DND, JSON.stringify({
          url: src, kind: task.kind, name: task.kind + "-" + task.id.slice(0, 8),
        }));
        e.dataTransfer.effectAllowed = "copy";
      }}>
      {task.videoUrl ? <TileVideo src={task.videoUrl} /> : src ? (
        <Image fill unoptimized src={src} alt="" draggable={false} />
      ) : (
        <span data-status={task.status}>{task.status === "failed" ? "Failed" : task.status === "running" ? "Rendering" : task.status}</span>
      )}
      <small><Glyph name={task.kind === "video" ? "film" : "images"} />
        {typeof duration === "number" && duration > 0 && `${duration}s`}</small>
      {task.pinned && <b>Pinned</b>}
    </button>
  );
}

export function Library({ workspace: w, form, design, showEditor, jobsOnly, setJobsOnly }: {
  workspace: StudioWorkspace;
  form: Pick<CharacterSections, "addAsset" | "addFiles">;
  design: Design;
  showEditor: (withReferences: boolean) => void;
  jobsOnly: boolean;
  setJobsOnly: (value: boolean) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<SavedPrompt | null>(null);
  const [filter, setFilter] = useState("all");
  const [limit, setLimit] = useState(36);
  const [uploadError, setUploadError] = useState("");
  const character = w.tab === "characters";
  const video = w.tab === "video";
  const active = character && w.assetPane === "prompts" ? "generated" : w.assetPane;
  const uploads = useLibrary<UploadRecord>(
    active === "uploaded" ? `/api/uploads?project=${w.projectId ?? "none"}` : null, "uploads", w.uploadsNonce
  );
  const prompts = useLibrary<SavedPrompt>(
    active === "prompts" ? "/api/prompts" : null, "prompts", w.promptsNonce
  );
  const saved = prompts.items.filter((p) => p.kind === "any" || p.kind === w.tab);
  const files = uploads.items.filter((u) => video || u.kind === "image");
  const tasks = w.gallery.filter((t) => !t.hidden && (!character || t.kind === "image") && (jobsOnly
    ? t.status !== "failed" && t.status !== "succeeded"
    : filter === "all" || filter === t.kind || (filter === "pinned" && t.pinned)));
  const detail = selected ? w.gallery.find((task) => task.id === selected && !task.hidden) : undefined;

  async function attach(upload: UploadRecord) {
    const url = `/api/uploads/${upload.id}/file`;
    setUploadError("");
    showEditor(true);
    if (upload.kind === "image") {
      form.addAsset({ kind: "image", url, name: upload.name });
      return;
    }
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      form.addFiles([new File([await res.blob()], upload.name, { type: upload.mime })]);
    } catch { setUploadError("Couldn’t load the audio file."); }
  }

  return (
    <>
      <div className={s.libraryHead}>
        {design === "gallery" && <h1>Project library</h1>}
        <div className={s.tabs}>
          {panes.filter((p) => !character || p.id !== "prompts").map(({ id, label }) => (
            <button type="button" key={id} aria-pressed={active === id} onClick={() => {
              w.setAssetPane(id); setJobsOnly(false); setLimit(36);
            }}>{label}</button>
          ))}
        </div>
        {active === "generated" && (
          <select aria-label="Filter results" value={jobsOnly ? "jobs" : filter} onChange={(e) => {
            setJobsOnly(e.target.value === "jobs");
            if (e.target.value !== "jobs") setFilter(e.target.value);
            setLimit(36);
          }}>
            <option value="all">{character ? "All images" : "All media"}</option>
            {!character && <option value="video">Videos</option>}
            {!character && <option value="image">Images</option>}
            <option value="pinned">Pinned</option>
            <option value="jobs">Running</option>
          </select>
        )}
      </div>
      {active === "generated" && (
        tasks.length ? <div className={s.tiles}>
          {tasks.slice(0, limit).map((task) => <Thumb key={task.id} task={task} open={() => setSelected(task.id)} />)}
          {tasks.length > limit && <Btn variant="ghost" onClick={() => setLimit(limit + 36)}>Show more</Btn>}
        </div> : <div className={s.empty}>
          <Glyph name="film" />
          {jobsOnly ? "No jobs are running." : filter === "all" ? "Your generated videos and images will appear here." : "No matching results."}
          {(jobsOnly || filter !== "all") && <Btn size="sm" variant="ghost" onClick={() => {
            setFilter("all"); setJobsOnly(false);
          }}>Show all</Btn>}
        </div>
      )}
      {active === "uploaded" && (uploads.error || !files.length ? (
        <p className={s.empty}>{uploads.error ? "Couldn’t load uploads." : !uploads.loaded ? "Loading…" : "Paste an image or add files in Library."}</p>
      ) : (
        <>
          <p className={s.hint}>{uploadError || "Select a file to add it as a reference."}</p>
          <div className={s.tiles}>
            {files.map((u) => (
              <button className={s.tile} key={u.id} onClick={() => void attach(u)}
                type="button" aria-label={`Attach ${u.name}`} title={u.name}>
                {u.kind === "audio" ? <span>{u.name}</span> :
                  <Image fill unoptimized src={`/api/uploads/${u.id}/file`} alt="" />}
                <small><Glyph name="plus" /></small>
              </button>
            ))}
          </div>
        </>
      ))}
      {active === "prompts" && (
        saved.length && !prompts.error ? <div className={s.prompts}>
          {saved.map((p) => (
            <button type="button" key={p.id} onClick={() => setPrompt(p)}>
              <strong>{p.title === defaultPromptTitle(p.text) ? new Date(p.createdAt).toLocaleString() : p.title}</strong>
              <span>View prompt</span>
            </button>
          ))}
        </div> : <p className={s.empty}>{prompts.error ? "Couldn’t load prompts." : !prompts.loaded ? "Loading…" : "Save a prompt in the editor to reuse it here."}</p>
      )}
      {prompt && (
        <Viewer title="Saved prompt" close={() => setPrompt(null)}>
          <p className={s.fullText}>{prompt.text}</p>
          <Btn variant="ghost" onClick={() => {
            w.onUsePrompt(video ? "video" : "image", prompt.text); setPrompt(null); showEditor(false);
          }}>Use in {video ? "video" : "image"}</Btn>
        </Viewer>
      )}
      {detail && (
        <Viewer title="Result details" close={() => setSelected(null)}>
          <TaskCard key={detail.id} task={detail}
            onReuse={!character ? (task) => {
              setSelected(null); showEditor(true); void w.onReuse(task);
            } : undefined}
            onEditVideo={(src) => { setSelected(null); showEditor(true); w.onEditVideo(src); }}
            onStopRetry={w.onStopRetry} projectId={w.projectId} onUploaded={w.onUploaded} />
          {((video && detail.videoUrl) || detail.imageUrls?.[0]) && (
            <Btn variant="ghost" onClick={() => {
              form.addAsset({
                kind: detail.kind, url: detail.videoUrl || detail.imageUrls![0], name: detail.kind,
              });
              setSelected(null); showEditor(true);
            }}>Add as reference</Btn>
          )}
        </Viewer>
      )}
    </>
  );
}
