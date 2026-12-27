"use client";

import { useEffect, useRef, useState } from "react";
import { charImgUrl, type Character, type CharacterCopySource } from "@/lib/types";
import { unlockHeaders } from "@/lib/unlock-client";
import { Btn, btnClass, TextInput } from "./ui";

export default function CharacterCopyDialog({ destination, onClose, onCopied }: {
  destination: string;
  onClose: () => void;
  onCopied: (character: Character) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sources, setSources] = useState<CharacterCopySource[] | null>(null);
  const [search, setSearch] = useState("");
  const [project, setProject] = useState("");
  const [copying, setCopying] = useState<string | null>(null);
  const [copied, setCopied] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    dialog.current?.showModal();
    const controller = new AbortController();
    fetch(`/api/characters?copyTo=${encodeURIComponent(destination)}`, {
      headers: unlockHeaders(),
      signal: controller.signal,
      cache: "no-store",
    }).then(async res => {
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (!Array.isArray(data.sources)) throw new Error();
      if (!controller.signal.aborted) setSources(data.sources);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Couldn’t load characters.");
    });
    return () => controller.abort();
  }, [destination, attempt]);

  async function copy(source: CharacterCopySource) {
    if (copying || copied.includes(source.id)) return;
    setCopying(source.id);
    setError("");
    try {
      const form = new FormData();
      form.set("copyProject", destination);
      const res = await fetch(`/api/characters/${source.id}`, {
        method: "PATCH", headers: unlockHeaders(), body: form,
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (!data.copied || !data.character) throw new Error();
      onCopied(data.character);
      setCopied(ids => [...ids, source.id]);
    } catch {
      setError(`Couldn’t copy ${source.name}. Try again.`);
    } finally {
      setCopying(null);
    }
  }

  const projects = new Map(sources?.map(c => [c.projectId, c.projectName]));
  const query = search.trim().toLowerCase();
  const matches = sources?.filter(c =>
    (!project || c.projectId === project) &&
    (c.name.toLowerCase().includes(query) || c.projectName.toLowerCase().includes(query))
  );

  return (
    <dialog
      ref={dialog}
      aria-labelledby="copy-character-title"
      onClose={onClose}
      onCancel={event => { if (copying) event.preventDefault(); }}
      onClick={event => {
        if (!copying && event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="mx-auto mt-[7.5dvh] mb-auto w-[calc(100%-2rem)] max-w-xl rounded-xl border border-line bg-panel text-ink shadow-pop backdrop:bg-black/70"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div className="flex items-center justify-between gap-3 px-5 pt-4">
          <h2 id="copy-character-title" className="text-lg font-semibold">Add from project</h2>
          <Btn size="sm" variant="ghost" disabled={!!copying} onClick={() => dialog.current?.close()}>
            {copied.length ? "Done" : "Close"}
          </Btn>
        </div>
        <p className="px-5 pb-4 pt-1 text-xs text-muted">Copies all looks, images and voice samples. Originals stay in place.</p>
        {!!sources?.length && (
          <div className="flex flex-wrap gap-2 px-5 pb-4">
            <TextInput type="search" aria-label="Search characters" placeholder="Search characters or projects"
              className="min-w-0 flex-[2_1_14rem]" value={search} onChange={e => setSearch(e.target.value)} />
            <select aria-label="Source project" value={project} onChange={e => setProject(e.target.value)}
              className="h-9 min-w-0 flex-[1_1_9rem] truncate rounded-md border border-line bg-panel2 px-2 text-sm">
              <option value="">All projects</option>
              {[...projects].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) =>
                <option key={id} value={id}>{name}</option>
              )}
            </select>
          </div>
        )}
        {error && (
          <div role="alert" className="flex items-center gap-3 px-5 pb-3 text-sm text-danger">
            {error}
            {!sources && <Btn variant="ghost" size="sm" onClick={() => {
              setError("");
              setAttempt(n => n + 1);
            }}>Retry</Btn>}
          </div>
        )}
        <div className="overflow-y-auto overscroll-contain border-t border-line px-5">
          {!sources && !error && <p role="status" className="py-8 text-center text-sm text-muted">Loading characters…</p>}
          {matches?.length === 0 && (
            <p role="status" className="py-8 text-center text-sm text-muted">
              {sources?.length ? "No matching characters." : "No characters in other projects."}
            </p>
          )}
          <ul className="divide-y divide-line-soft">
            {matches?.map(c => {
              const done = copied.includes(c.id);
              return (
                <li key={c.id} className="flex items-center gap-3 py-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={charImgUrl(c, 0)} alt="" loading="lazy"
                    className="size-14 shrink-0 rounded-lg border border-line bg-panel2 object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold" title={c.name}>{c.name}</p>
                    <p className="truncate text-xs text-muted" title={c.projectName}>{c.projectName}</p>
                    <p className="text-2xs text-muted">
                      {c.lookCount === 1 ? "1 look" : `${c.lookCount} looks`}
                      {c.hasAudio && " · Voice"}{c.hidden && " · Hidden"}
                    </p>
                  </div>
                  {done ? <span role="status" className="text-xs font-medium text-ok">✓ Copied</span> : (
                    <button type="button" disabled={!!copying} onClick={() => void copy(c)}
                      aria-label={`Copy ${c.name} from ${c.projectName}`} className={btnClass("primary", "sm")}>
                      {copying === c.id ? "Copying…" : "Copy"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </dialog>
  );
}
