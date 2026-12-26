"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LockForm, useUnlockToken } from "@/components/hidden-lock";
import { Btn, TextInput } from "@/components/ui";
import { setUnlockToken, unlockHeaders } from "@/lib/unlock-client";
import type { Project, ProjectCounts } from "@/lib/types";
import { Brand, Choices, Glyph, useDesign } from "./designs";
import s from "./preview.module.css";

type Entry = Pick<Project, "id" | "name" | "hidden"> & { counts: ProjectCounts };

export function Picker() {
  const layout = useDesign();
  const [projects, setProjects] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [unlock, setUnlock] = useState(false);
  const [search, setSearch] = useState("");
  const token = useUnlockToken();
  useEffect(() => {
    let cancelled = false;
    fetch("/api/projects", { headers: unlockHeaders() })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const data = await r.json();
        if (cancelled) return;
        if (token && !data.unlocked) setUnlockToken(null);
        setProjects([...data.projects, { id: "none", name: "Unassigned", counts: data.unassigned }]);
        setFailed(false);
      })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token]);
  const matches = projects.filter((p) =>
    (!p.hidden || token) && p.name.toLowerCase().includes(search.trim().toLowerCase())
  );
  return (
    <main className={s.picker}>
      <header>
        <Brand />
        <Link href="/" className={s.link}><Glyph name="back" />Classic</Link>
      </header>
      <h1>Video studio preview</h1>
      <p>Choose a layout, then open a project. You can switch layouts as you work.</p>
      <Choices {...layout} large />
      <div className={s.live}><i />Live library. Rewrites and generations use your configured providers and may cost credits.</div>
      <div className={s.row}>
        <h2>Projects</h2>
        <TextInput type="search" aria-label="Find project" placeholder="Find project" value={search}
          onChange={(e) => setSearch(e.target.value)} />
        <Btn variant="ghost" size="sm" onClick={() => token ? setUnlockToken(null) : setUnlock(!unlock)}>
          {token ? "Hide again" : unlock ? "Cancel" : "Show hidden"}
        </Btn>
      </div>
      {unlock && <LockForm mode="unlock" onDone={() => setUnlock(false)} />}
      {loading ? <p>Loading projects…</p> : failed ? (
        <p role="alert">Couldn’t load projects. <Btn variant="ghost" onClick={() => location.reload()}>Retry</Btn></p>
      ) : !matches.length ? <p>No projects match your search.</p> : (
        <div className={s.list}>
          {matches.map((p) => (
            <Link key={p.id} href={`/preview/${p.id}`} prefetch={false}>
              <Glyph name="folder" /><strong>{p.name}</strong>
              {p.hidden && <small>Hidden</small>}
              <small>{p.counts?.assets ?? 0} assets</small>
              <Glyph name="back" />
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
