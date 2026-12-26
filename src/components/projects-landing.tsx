"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Project, ProjectCounts } from "@/lib/types";
import { LockForm, useUnlockToken, type LockMode } from "./hidden-lock";
import { Btn, IconBtn } from "./ui";
import { getUnlockToken, setUnlockToken, unlockHeaders } from "@/lib/unlock-client";

type ProjectWithCounts = Project & { counts: ProjectCounts };

function FolderIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className={className}
      aria-hidden
    >
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
      <path d="M3 10h18" opacity="0.5" />
    </svg>
  );
}

function LockIcon({ className, open }: { className?: string; open?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
      aria-hidden
    >
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d={open ? "M8 11V8a4 4 0 0 1 7.5-2" : "M8 11V8a4 4 0 0 1 8 0v3"} />
    </svg>
  );
}

function countLine(c: ProjectCounts): string {
  const parts: string[] = [];
  if (c.assets) parts.push(`${c.assets} asset${c.assets === 1 ? "" : "s"}`);
  if (c.scripts) parts.push(`${c.scripts} script${c.scripts === 1 ? "" : "s"}`);
  if (c.characters)
    parts.push(`${c.characters} char${c.characters === 1 ? "" : "s"}`);
  if (c.uploads) parts.push(`${c.uploads} upload${c.uploads === 1 ? "" : "s"}`);
  return parts.length ? parts.join(" · ") : "empty";
}

function timeAgo(ts: number): string {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export default function ProjectsLanding({ workspaceBrand }: { workspaceBrand?: React.ReactNode }) {
  const [query, setQuery] = useState("");
  const root = workspaceBrand ? "/preview" : "/p";
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectWithCounts[]>([]);
  const [unassigned, setUnassigned] = useState<ProjectCounts | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [busy, setBusy] = useState(false);
  const token = useUnlockToken();
  const [lockMode, setLockMode] = useState<LockMode | null>(null);
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [pendingHide, setPendingHide] = useState<string | null>(null);
  const [lockNotice, setLockNotice] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/lock", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setHasPassword(Boolean(d?.hasPassword)))
      .catch(() => {});
  }, []);

  const loadSeq = useRef(0);
  const load = useCallback(() => {
    const seq = ++loadSeq.current;
    const sent = getUnlockToken();
    fetch("/api/projects", { cache: "no-store", headers: unlockHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (seq !== loadSeq.current) return;
        setProjects(Array.isArray(d.projects) ? d.projects : []);
        if (sent && d.unlocked === false && getUnlockToken() === sent) setUnlockToken(null);
        setUnassigned(d.unassigned || null);
        setLoaded(true);
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Failed to load projects")
      );
  }, []);

  useEffect(() => {
    load();
  }, [load, token]);


  async function create() {
    const name = newName.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message || `HTTP ${res.status}`);
        return;
      }
      setNewName("");
      setCreating(false);
      router.push(`${root}/${data.project.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Create failed");
    } finally {
      setBusy(false);
    }
  }

  async function rename(id: string) {
    const name = renameValue.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...unlockHeaders() },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        setError(d?.message || `HTTP ${res.status}`);
      } else {
        setRenamingId(null);
        load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function setHidden(
    p: ProjectWithCounts,
    hidden: boolean,
    passwordSet = hasPassword
  ) {
    if (busy) return;
    if (hidden && !passwordSet) {
      setPendingHide(p.id);
      setLockMode("set");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...unlockHeaders() },
        body: JSON.stringify({ hidden }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        setError(d?.message || `HTTP ${res.status}`);
        return;
      }
      setLockNotice(
        hidden
          ? getUnlockToken()
            ? `${p.name} is hidden. It leaves this list when you hide hidden projects again or reload.`
            : `${p.name} is hidden. Use the lock at the top to show it again.`
          : `${p.name} is no longer hidden.`
      );
      load();
    } finally {
      setBusy(false);
    }
  }

  async function lockDone() {
    setLockMode(null);
    setHasPassword(true);
    setLockNotice(null);
    const id = pendingHide;
    setPendingHide(null);
    const p = id ? projects.find((x) => x.id === id) : null;
    if (p) await setHidden(p, true, true);
  }

  async function remove(p: ProjectWithCounts) {
    if (
      !window.confirm(
        `Delete project "${p.name}"? Its ${countLine(
          p.counts
        )} will become Unassigned (nothing is deleted).`
      )
    )
      return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${p.id}`, {
        method: "DELETE",
        headers: unlockHeaders(),
      });
      if (!res.ok) setError(`HTTP ${res.status}`);
      else load();
    } finally {
      setBusy(false);
    }
  }

  const unassignedTotal = unassigned
    ? unassigned.assets +
      unassigned.scripts +
      unassigned.characters +
      unassigned.uploads
    : 0;

  const matches = (name: string) => name.toLowerCase().includes(query.trim().toLowerCase());
  const visible = projects.filter((p) => (!workspaceBrand || !p.hidden || token) && matches(p.name));
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-line bg-panel/70 backdrop-blur sticky top-0 z-20">
        <div className="px-4 sm:px-6 py-3 flex items-center gap-2.5">
          {workspaceBrand || <span className="font-semibold text-xl tracking-[0.08em] text-ink">
            GENFORGE
          </span>}
          <span className="text-sm text-muted">{workspaceBrand ? "Workspace" : "Pick a project to open the studio"}</span>
          <IconBtn
            title={token ? "Hide hidden projects again" : "Show hidden projects"}
            active={Boolean(lockMode) && !token}
            onClick={() => {
              if (token) {
                setUnlockToken(null);
                setLockMode(null);
                setLockNotice(null);
                return;
              }
              setPendingHide(null);
              setLockMode(lockMode ? null : hasPassword === false ? "set" : "unlock");
            }}
          >
            <LockIcon className="w-4 h-4" open={Boolean(token)} />
          </IconBtn>
          <Link
            href={workspaceBrand ? "/preview/models" : "/models"}
            className="ml-auto text-sm text-muted hover:text-accent transition-colors"
          >
            Models and API keys
          </Link>
          {workspaceBrand && <Link href="/" className="text-sm border border-line rounded-md px-3 py-1.5 hover:text-accent">Classic</Link>}
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8">
        {workspaceBrand && (
          <div className="flex items-center gap-3 flex-wrap mb-6">
            <div className="mr-auto">
              <h1 className="text-xl font-semibold">Projects</h1>
              <p className="text-xs text-muted">Workspace and Classic share saved projects and generation credits.</p>
            </div>
            <input aria-label="Find project" type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              className="bg-panel border border-line rounded-md px-3 h-9 text-sm w-52" placeholder="Find project" />
            <Btn onClick={() => { setQuery(""); setCreating(true); }}>+ New project</Btn>
          </div>
        )}
        {error && (
          <p className="mb-4 text-xs font-mono text-danger border border-danger/40 bg-danger/5 rounded-md px-3 py-2">
            {error}
          </p>
        )}
        <div className="mb-4 flex flex-col gap-3">
          {token && (
            <div className="flex flex-wrap items-center justify-end gap-2">
                <span className="mr-auto text-sm text-muted">
                  Hidden projects are showing.
                </span>
                <Btn
                  size="sm"
                  variant="ghost"
                  onClick={() => setLockMode(lockMode === "change" ? null : "change")}
                >
                  Change password
                </Btn>
                <Btn
                  size="sm"
                  variant="subtle"
                  onClick={() => {
                    setUnlockToken(null);
                    setLockMode(null);
                    setLockNotice(null);
                  }}
                >
                  Hide them again
                </Btn>
            </div>
          )}
          {lockMode && (
            <div className="w-full max-w-sm border border-line bg-panel rounded-lg p-4">
              <LockForm
                key={lockMode}
                mode={lockMode}
                note={
                  lockMode === "set"
                    ? pendingHide
                      ? "Set a password first. You will need it to show hidden projects again."
                      : "No password is set yet. Set one to hide projects."
                    : undefined
                }
                onDone={() => void lockDone()}
                onCancel={() => {
                  setLockMode(null);
                  setPendingHide(null);
                }}
              />
            </div>
          )}
          {lockNotice && <p className="text-sm text-muted">{lockNotice}</p>}
        </div>
        {!loaded && !error && (
          <p className="text-sm text-muted py-10 text-center">
            loading projects…
          </p>
        )}
        {loaded && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((p) => (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                onClick={() =>
                  renamingId !== p.id && router.push(`${root}/${p.id}`)
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" && renamingId !== p.id)
                    router.push(`${root}/${p.id}`);
                }}
                className="group relative border border-line bg-panel rounded-md p-4 hover:border-accent/60 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-start gap-3">
                  <FolderIcon className="w-9 h-9 text-accent shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    {renamingId === p.id ? (
                      <input
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter") void rename(p.id);
                          if (e.key === "Escape") setRenamingId(null);
                        }}
                        className="w-full bg-panel2 border border-accent/60 rounded-md px-2 py-1 text-sm text-ink outline-none"
                      />
                    ) : (
                      <h2 className="flex items-center gap-2 font-semibold text-base text-ink min-w-0">
                        <span className="truncate">{p.name}</span>
                        {p.hidden && (
                          <span className="shrink-0 rounded-full bg-panel2 border border-line px-2 text-2xs font-normal text-muted">
                            Hidden
                          </span>
                        )}
                      </h2>
                    )}
                    <p className="text-2xs text-muted mt-1 truncate">
                      {countLine(p.counts)}
                    </p>
                    <p className="text-2xs text-muted/70 mt-0.5">
                      updated {timeAgo(p.updatedAt)}
                    </p>
                  </div>
                </div>
                <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    aria-label={p.hidden ? "Unhide project" : "Hide project"}
                    title={p.hidden ? "Unhide" : "Hide (needs the password to show again)"}
                    onClick={(e) => {
                      e.stopPropagation();
                      void setHidden(p, !p.hidden);
                    }}
                    className="w-6 h-6 rounded-md bg-black/70 text-muted hover:text-ink text-xs flex items-center justify-center"
                  >
                    <LockIcon className="w-3.5 h-3.5" open={p.hidden} />
                  </button>
                  <button
                    type="button"
                    aria-label="Rename project"
                    title="Rename"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingId(p.id);
                      setRenameValue(p.name);
                    }}
                    className="w-6 h-6 rounded-md bg-black/70 text-muted hover:text-ink text-xs"
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    aria-label="Delete project"
                    title="Delete (items become Unassigned)"
                    onClick={(e) => {
                      e.stopPropagation();
                      void remove(p);
                    }}
                    className="w-6 h-6 rounded-md bg-black/70 text-muted hover:text-danger text-xs"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}

            {(workspaceBrand || unassignedTotal > 0) && unassigned && matches("Unassigned") && (
              <div
                role="button"
                tabIndex={0}
                onClick={() => router.push(`${root}/none`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") router.push(`${root}/none`);
                }}
                className="group relative border border-dashed border-line bg-panel/50 rounded-md p-4 hover:border-warn/60 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-start gap-3">
                  <FolderIcon className="w-9 h-9 text-muted shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h2 className="font-semibold text-base text-muted">
                      Unassigned
                    </h2>
                    <p className="text-2xs text-muted mt-1 truncate">
                      {countLine(unassigned)}
                    </p>
                    <p className="text-2xs text-muted/70 mt-0.5">
                      not tagged to any project
                    </p>
                  </div>
                </div>
              </div>
            )}

            {workspaceBrand && !visible.length && !matches("Unassigned") && <p className="text-muted">No matching projects.</p>}
            {creating ? (
              <div className="border border-accent/60 bg-panel rounded-md p-4">
                <input
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void create();
                    if (e.key === "Escape") {
                      setCreating(false);
                      setNewName("");
                    }
                  }}
                  placeholder="Project name…"
                  maxLength={80}
                  className="w-full bg-panel2 border border-line rounded-md px-2 py-1.5 text-sm text-ink outline-none focus:border-accent/60"
                />
                <div className="flex gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => void create()}
                    disabled={busy || !newName.trim()}
                    className="px-4 min-h-9 rounded-md text-xs font-semibold bg-accent text-accent-ink hover:brightness-110 disabled:opacity-40 transition-colors"
                  >
                    create & open
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreating(false);
                      setNewName("");
                    }}
                    className="px-4 min-h-9 rounded-md text-xs border border-line text-muted hover:text-ink hover:border-muted/60 transition-colors"
                  >
                    cancel
                  </button>
                </div>
              </div>
            ) : workspaceBrand ? null : (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="border border-dashed border-line rounded-md p-4 text-muted hover:text-accent hover:border-accent/60 transition-colors flex items-center justify-center gap-2 min-h-[104px] font-mono text-sm"
              >
                ＋ new project
              </button>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-line px-4 sm:px-6 py-3">
        <p className="text-2xs text-muted">
          each project keeps its own assets, storyboards, characters and
          uploads · deleting a project never deletes its files
        </p>
      </footer>
    </div>
  );
}
