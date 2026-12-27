"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LockForm, useUnlockToken } from "@/components/hidden-lock";
import { Btn, IconBtn, TextInput } from "@/components/ui";
import { setUnlockToken, unlockHeaders } from "@/lib/unlock-client";
import type { Project, ProjectCounts } from "@/lib/types";
import s from "./classic-plus.module.css";

type Entry = Pick<Project, "id" | "name" | "hidden"> & { counts: ProjectCounts };

function LockIcon({ open }: { open: boolean }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d={open ? "M8 11V8a4 4 0 0 1 7.5-2" : "M8 11V8a4 4 0 0 1 8 0v3"} />
    </svg>
  );
}

export default function Projects() {
  const router = useRouter();
  const [projects, setProjects] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<"unlock" | "set" | "new" | null>(null);
  const [pendingHide, setPendingHide] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const token = useUnlockToken();

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/projects", { cache: "no-store", headers: unlockHeaders(), signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (token && !data.unlocked) setUnlockToken(null);
        setProjects([...data.projects, { id: "none", name: "Unassigned", counts: data.unassigned }]);
        setFailed(false);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [token, revision]);

  function closeDialog() {
    setPendingHide(null);
    setDialog(null);
  }

  async function toggleLock() {
    closeDialog();
    setError("");
    setNotice("");
    if (token) return setUnlockToken(null);
    if (dialog === "unlock" || dialog === "set") return;
    setBusy(true);
    try {
      const res = await fetch("/api/lock", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setDialog(data.hasPassword ? "unlock" : "set");
    } catch {
      setError("Couldn’t check the project lock.");
    } finally {
      setBusy(false);
    }
  }

  async function setHidden(id: string, hidden: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/projects/" + id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...unlockHeaders() },
        body: JSON.stringify({ hidden }),
      });
      if (!res.ok) {
        const data = await res.json();
        if (data.code === "NoPassword") {
          setPendingHide(id);
          setDialog("set");
          return;
        }
        throw new Error(data.message || "Couldn’t update project visibility.");
      }
      setProjects(list => list?.map(p => p.id === id ? { ...p, hidden } : p) ?? null);
      setRevision(n => n + 1);
      setNotice(hidden ? "Project hidden." : "Project visible.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t update project visibility.");
    } finally {
      setBusy(false);
    }
  }

  async function create(form: FormData) {
    const name = String(form.get("name") ?? "").trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Couldn’t create project.");
      router.push("/p/" + data.project.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t create project.");
      setBusy(false);
    }
  }

  const matches = projects?.filter(p =>
    (!p.hidden || token) && p.name.toLowerCase().includes(search.trim().toLowerCase())
  );
  return (
    <div className={s.picker}>
      <header className={s.header}>
        <strong className={s.brand}>GENFORGE</strong>
        <span className={s.edition}>Classic+</span>
        <IconBtn title={token ? "Hide hidden projects again" : "Show hidden projects"}
          active={Boolean(token) || dialog === "unlock" || dialog === "set"}
          disabled={busy} onClick={toggleLock}>
          <LockIcon open={Boolean(token)} />
        </IconBtn>
        <Link className="ml-auto text-xs text-muted hover:text-ink" href="/models">Models and API keys</Link>
      </header>
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className={s.toolbar}>
          <h1 className="text-lg font-semibold mr-auto">Projects</h1>
          <TextInput
            aria-label="Find project"
            type="search"
            value={search}
            placeholder="Find project"
            suppressHydrationWarning
            onChange={e => setSearch(e.target.value)}
          />
          <Btn disabled={busy} onClick={() => {
            setPendingHide(null); setError(""); setNotice(""); setDialog("new");
          }}>+ New project</Btn>
        </div>
        {(dialog === "unlock" || dialog === "set") && <div className="mb-4 max-w-sm">
          <LockForm key={dialog} mode={dialog} onCancel={closeDialog}
            note={dialog === "set" ? "Set a password to protect hidden projects." : undefined}
            onDone={() => {
              closeDialog();
              if (pendingHide) void setHidden(pendingHide, true);
            }} />
        </div>}
        {dialog === "new" && (
          <form className={s.toolbar} onSubmit={event => { event.preventDefault(); void create(new FormData(event.currentTarget)); }}>
            <TextInput name="name" autoFocus required maxLength={80} aria-label="Project name" placeholder="Project name" />
            <Btn type="submit" disabled={busy}>Create</Btn>
            <Btn variant="ghost" disabled={busy} onClick={() => setDialog(null)}>Cancel</Btn>
          </form>
        )}
        {error && <p className="text-xs text-danger mb-4" role="alert">{error}</p>}
        {notice && <p className="text-xs text-muted mb-4" role="status">{notice}</p>}
        {failed ? <p role="alert">Couldn’t load projects. <Btn variant="ghost" onClick={() => location.reload()}>Retry</Btn></p>
          : !matches ? <p>Loading projects…</p> : matches.length === 0 ? <p>No matching projects.</p> : (
          <div className={s.cards}>
            {matches.map(p => (
              <div key={p.id} className={s.card}>
                <Link href={"/p/" + p.id} prefetch={false}>
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                    <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18" />
                  </svg>
                  <strong>{p.name}</strong>
                  {p.hidden && <span>Hidden</span>}
                  <small>{p.counts?.assets ?? 0} {p.counts?.assets === 1 ? "asset" : "assets"} · {p.counts?.scripts ?? 0} {p.counts?.scripts === 1 ? "storyboard" : "storyboards"}</small>
                </Link>
                {p.id !== "none" && (
                  <IconBtn title={(p.hidden ? "Unhide project " : "Hide project ") + p.name}
                    disabled={busy || dialog !== null} onClick={() => setHidden(p.id, !p.hidden)}>
                    <LockIcon open={Boolean(p.hidden)} />
                  </IconBtn>
                )}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
