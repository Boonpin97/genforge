"use client";

import { useEffect, useState } from "react";
import s from "./preview.module.css";

const designs = [
  { id: "focus", label: "Focus", description: "Write first. Expand controls as you need them." },
  { id: "workspace", label: "Workspace", description: "Keep media, prompt and settings side by side." },
  { id: "gallery", label: "Gallery", description: "Browse your work with a floating composer." },
] as const;
export type Design = (typeof designs)[number]["id"];
const key = "genforge.preview.layout";

export function useDesign() {
  const [design, setDesign] = useState<Design>("focus");
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const saved = localStorage.getItem(key);
        const match = designs.find((option) => option.id === saved);
        if (match) setDesign(match.id);
      } catch {}
    });
    return () => cancelAnimationFrame(id);
  }, []);
  function choose(next: Design) {
    setDesign(next);
    try { localStorage.setItem(key, next); } catch {}
  }
  return { design, choose };
}

const paths = {
  focus: "M3 8V4h5m8 0h5v4m0 8v4h-5M8 20H3v-4M8 10h8m-8 4h5",
  workspace: "M3 4h18v16H3zM8 4v16M16 4v16",
  gallery: "M3 4h8v7H3zM15 4h6v7h-6zM3 15h6v5H3zM13 15h8v5h-8z",
  back: "M20 12H4m7-7-7 7 7 7",
  folder: "M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2zM3 10h18",
  sliders: "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h4m4 0h10M8 4v4h4V4zM14 10v4h4v-4zM7 16v4h4v-4z",
  images: "M7 4h14v13H7zM3 8v13h14M7 15l5-5 4 4 2-2 3 3M17 8h.1",
  film: "M3 5h18v14H3zM7 5v14M17 5v14M3 10h4m10 0h4M3 14h4m10 0h4",
  plus: "M12 5v14M5 12h14",
  down: "m6 9 6 6 6-6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  close: "M5 5l14 14M5 19 19 5",
  pen: "m4 16 12-12 4 4-12 12H4zm10-10 4 4",
};

export function Glyph({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

export function Brand() {
  return <span className={s.brand}>
    <svg aria-hidden="true" width="28" height="28" viewBox="0 0 28 28" fill="currentColor">
      <path d="M1 14 9 2h17l-4 6H12l-4 6 4 6h5l2-3h-8l4-6h13L18 26H9z" />
    </svg>
    GENFORGE
  </span>;
}

export function Choices({ design, choose, large }: ReturnType<typeof useDesign> & { large?: boolean }) {
  return (
    <div role="group" aria-label="Video studio layout" className={large ? s.cards : s.choices}>
      {designs.map(({ id, label, description }) => (
        <button type="button" key={id} aria-pressed={design === id}
          onClick={() => choose(id)} title={description}>
          {large && (
            <span className={s.diagram} data-design={id} aria-hidden="true">
              <i /><i /><i /><i /><i /><i />
            </span>
          )}
          <span><Glyph name={id} />{label}</span>
          {large && <small>{description}</small>}
        </button>
      ))}
    </div>
  );
}
