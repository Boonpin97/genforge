"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LockForm, useUnlockToken } from "@/components/hidden-lock";
import { Btn, TextInput } from "@/components/ui";
import { setUnlockToken, unlockHeaders } from "@/lib/unlock-client";
import type { Project, ProjectCounts } from "@/lib/types";
import s from "./classic-plus.module.css";

type Entry = Pick<Project, "id" | "name" | "hidden"> & { counts: ProjectCounts };

export default function Projects() {
  const router = useRouter();
  const [projects, setProjects] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<"unlock" | "new" | null>(null);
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
  }, [token]);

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
      router.push("/classic-plus/" + data.project.id);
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
        <Link className="ml-auto text-xs text-muted hover:text-ink" href="/models">Models and API keys</Link>
        <Link className={s.link} href="/">Classic</Link>
      </header>
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className={s.toolbar}>
          <h1 className="text-lg font-semibold mr-auto">Projects</h1>
          <TextInput aria-label="Find project" type="search" value={search} placeholder="Find project"
            onChange={e => setSearch(e.target.value)} />
          <Btn variant="ghost" onClick={() => {
            if (token) setUnlockToken(null);
            else setDialog(dialog === "unlock" ? null : "unlock");
          }}>{token ? "Hide again" : "Show hidden"}</Btn>
          <Btn onClick={() => { setError(""); setDialog("new"); }}>+ New project</Btn>
        </div>
        {dialog === "unlock" && <div className="mb-4 max-w-sm">
          <LockForm mode="unlock" onDone={() => setDialog(null)} onCancel={() => setDialog(null)} />
        </div>}
        {dialog === "new" && (
          <form className={s.toolbar} onSubmit={event => { event.preventDefault(); void create(new FormData(event.currentTarget)); }}>
            <TextInput name="name" autoFocus required maxLength={80} aria-label="Project name" placeholder="Project name" />
            <Btn type="submit" disabled={busy}>Create</Btn>
            <Btn variant="ghost" disabled={busy} onClick={() => setDialog(null)}>Cancel</Btn>
            {error && <p className="text-xs text-danger" role="alert">{error}</p>}
          </form>
        )}
        {failed ? <p role="alert">Couldn’t load projects. <Btn variant="ghost" onClick={() => location.reload()}>Retry</Btn></p>
          : !matches ? <p>Loading projects…</p> : matches.length === 0 ? <p>No matching projects.</p> : (
          <div className={s.cards}>
            {matches.map(p => (
              <Link key={p.id} href={"/classic-plus/" + p.id} prefetch={false}>
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                  <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18" />
                </svg>
                <strong>{p.name}</strong>
                {p.hidden && <span>Hidden</span>}
                <small>{p.counts?.assets ?? 0} assets · {p.counts?.scripts ?? 0} storyboards</small>
              </Link>
            ))}
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-between gap-3 text-xs text-muted">
          <span>Classic+ uses your live library and credits.</span>
          <Link href="/" className="hover:text-accent underline underline-offset-2">Manage projects in Classic</Link>
        </div>
      </main>
    </div>
  );
}
