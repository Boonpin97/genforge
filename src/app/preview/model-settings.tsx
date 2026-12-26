"use client";

import { useState } from "react";
import ModelsPage from "@/components/models-page";
import { Glyph } from "./designs";
import s from "./preview.module.css";

const groups = [
  ["catalog", "Models", "gallery"],
  ["defaults", "Default models", "sliders"],
  ["roles", "Writing roles", "pen"],
  ["providers", "API keys", "workspace"],
  ["custom", "Custom APIs", "plus"],
] as const;

export function ModelSettings({ onSaved }: { onSaved?: () => void }) {
  const [selected, setSelected] = useState<string>("catalog");
  return (
    <div className={s.settingsPage}>
      <aside>
        <h1>Models and API keys</h1>
        <nav aria-label="Configuration">
          {groups.map(([id, label, icon]) => (
            <button key={id} type="button" aria-controls={id} aria-pressed={selected === id}
              onClick={() => setSelected(id)}>
              <Glyph name={icon} />{label}
            </button>
          ))}
        </nav>
        <p>Changes apply to every project in Workspace and Classic.</p>
      </aside>
      <div className={s.configuration} data-section={selected}>
        <ModelsPage workspace onSaved={onSaved} />
      </div>
    </div>
  );
}
