"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import DropZone, {
  AddTile,
  DropArea,
  SortableTile,
  blobToDataUrl,
  fileToDataUrl,
  formatBytes,
  type AssetDropData,
} from "./drop-zone";
import { draftKey, loadBlob, readDraft, scheduleDraft, stashMedia, writeDraft, type DraftSaveRef } from "@/lib/draft";
import MentionTextArea, {
  escapeRe,
  type MediaMention,
} from "./mention-textarea";
import {
  Btn,
  Field,
  Panel,
  Seg,
  Select,
  TextInput,
  Toggle,
} from "./ui";
import type { Character, ImageSettings } from "@/lib/types";
import { charImgUrl } from "@/lib/types";
import {
  DEFAULT_MODELS,
  type ImagePolicy,
  type PublicImageModel,
} from "@/lib/model-catalog";

export type ImageItem = {
  id: string;
  name: string;
  size: number;
  dataUrl?: string;
  state: "loading" | "ready" | "error";
  error?: string;
  characterId?: string;
};

export type ImageSubmitPayload = ImageSettings;

type ImageForm = {
  prompt: string;
  negativePrompt: string;
  model: string;
  size: string;
  n: number;
  promptExtend: boolean;
  watermark: boolean;
  seed: string;
  items: ImageItem[];
};

const FALLBACK_POLICY = (
  DEFAULT_MODELS.find((m) => m.kind === "image") as { policy: ImagePolicy }
).policy;

const SIZE_LABELS: Record<string, string> = {
  auto: "Auto (model decides)",
  "1333*750": "16:9 · 1333×750",
  "750*1333": "9:16 · 750×1333",
  "1155*866": "4:3 · 1155×866",
  "866*1155": "3:4 · 866×1155",
  "1000*1000": "1:1 · 1000×1000",
  "1K": "1K · about 1024×1024",
  "2K": "2K · about 2048×2048",
  "4K": "4K · about 4096×4096 (text to image only)",
  "2048*2048": "1:1 · 2048×2048",
  "2688*1536": "16:9 · 2688×1536",
  "1536*2688": "9:16 · 1536×2688",
  "2368*1728": "4:3 · 2368×1728",
  "1728*2368": "3:4 · 1728×2368",
};

let idCounter = 0;
async function fitRefImage(
  url: string,
  minSide: number,
  maxSide: number,
  noAlpha: boolean
): Promise<{ url: string; size?: [number, number]; to?: [number, number]; flattened?: boolean }> {
  if (!minSide && !maxSide && !noAlpha) return { url };
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  try {
    await img.decode();
  } catch {
    return { url };
  }
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return { url };
  const scale =
    minSide && Math.min(w, h) < minSide
      ? minSide / Math.min(w, h)
      : maxSide && Math.max(w, h) > maxSide
        ? maxSide / Math.max(w, h)
        : 1;
  const flatten = noAlpha && !/^data:image\/jpe?g/i.test(url);
  if (scale === 1 && !flatten) return { url, size: [w, h] };
  const W = scale > 1 ? Math.ceil(w * scale) : Math.floor(w * scale);
  const H = scale > 1 ? Math.ceil(h * scale) : Math.floor(h * scale);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { url, size: [w, h] };
  if (flatten) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, W, H);
  try {
    return {
      url: flatten
        ? canvas.toDataURL("image/jpeg", 0.95)
        : canvas.toDataURL("image/png"),
      size: [w, h],
      to: scale === 1 ? undefined : [W, H],
      flattened: flatten,
    };
  } catch {
    return { url, size: [w, h] };
  }
}

const nextId = () => `i${Date.now()}-${idCounter++}`;

type DraftImage = { id: string; name: string; size: number; characterId?: string; url?: string };

type ImageDraft = {
  prompt: string;
  negativePrompt: string;
  model: string;
  size: string;
  n: number;
  promptExtend: boolean;
  watermark: boolean;
  seed: string;
  items: DraftImage[];
};

async function toDraftImage(it: ImageItem): Promise<DraftImage | null> {
  if (it.state !== "ready" || !it.dataUrl) return null;
  const meta = { id: it.id, name: it.name, size: it.size, characterId: it.characterId };
  if (!it.dataUrl.startsWith("data:")) return { ...meta, url: it.dataUrl };
  return (await stashMedia(it.id, it.dataUrl)) ? meta : null;
}

async function fromDraftImage(d: DraftImage): Promise<ImageItem | null> {
  const { url, ...meta } = d;
  if (url) return { ...meta, dataUrl: url, state: "ready" };
  const blob = await loadBlob(d.id);
  if (!blob) return null;
  return { ...meta, dataUrl: await blobToDataUrl(blob), state: "ready" };
}

export type ImageSections = {
  prompt: React.ReactNode;
  references: React.ReactNode;
  settings: React.ReactNode;
  actions: React.ReactNode;
  undo: React.ReactNode;
  addAsset: (asset: AssetDropData) => void;
  addFiles: (files: File[]) => void;
};

export default function ImagePanel({
  renderLayout,
  draftSaveRef,
  onSubmit,
  promptInjection,
  onSavePrompt,
  reuse,
  projectId,
  models,
  defaultModel,
}: {
  onSubmit: (payload: ImageSubmitPayload) => Promise<boolean>;
  renderLayout?: (form: ImageSections) => React.ReactNode;
  draftSaveRef: DraftSaveRef;
  promptInjection?: { text: string; nonce: number } | null;
  onSavePrompt?: (text: string) => Promise<boolean>;
  reuse: { settings: ImageSettings; nonce: number } | null;
  projectId: string | null;
  models: PublicImageModel[];
  defaultModel?: string;
}) {
  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [modelChoice, setModel] = useState("");
  const [size, setSize] = useState("1333*750");
  const [n, setN] = useState(1);
  const [promptExtend, setPromptExtend] = useState(false);
  const [watermark, setWatermark] = useState(false);
  const [seed, setSeed] = useState("");
  const [items, setItems] = useState<ImageItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);

  const loading = items.some((i) => i.state === "loading");
  const entry =
    models.find((m) => m.id === modelChoice) ??
    models.find((m) => m.id === defaultModel) ??
    models[0] ??
    null;
  const model = entry?.id ?? modelChoice;
  const policy = entry?.policy ?? FALLBACK_POLICY;
  const MAX_IMAGES = policy.maxRefs;
  const MAX_BYTES = policy.maxRefMB * 1024 * 1024;
  const MIN_REF_SIDE = policy.minRefSide;
  const MAX_REF_SIDE = policy.maxRefSide;
  const MAX_REF_ASPECT = policy.maxRefAspect;
  const REF_NO_ALPHA = policy.refNoAlpha;
  const modelLabel = entry?.label ?? "This model";
  const overRefs = Math.max(0, items.length - MAX_IMAGES);

  useEffect(() => {
    if (!models.length || models.some((m) => m.id === modelChoice)) return;
    const target = models.find((m) => m.id === defaultModel)?.id ?? models[0].id;
    const raf = requestAnimationFrame(() => setModel(target));
    return () => cancelAnimationFrame(raf);
  }, [models, modelChoice, defaultModel]);

  const sizesKey = policy.sizes.join("|");
  const maxN = policy.maxN;
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const sizes = sizesKey.split("|");
      setSize((cur) => (sizes.includes(cur) ? cur : sizes[0]));
      setN((cur) => Math.min(cur, maxN));
    });
    return () => cancelAnimationFrame(raf);
  }, [sizesKey, maxN]);

  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const promptNow = useRef(prompt);
  useEffect(() => {
    promptNow.current = prompt;
  }, [prompt]);

  const charItemKey = items
    .map((i) => i.characterId)
    .filter(Boolean)
    .join();
  useEffect(() => {
    if (!charItemKey) return;
    let cancelled = false;
    const prune = async () => {
      if (document.visibilityState !== "visible") return;
      let chars: Character[];
      try {
        const res = await fetch(
          `/api/characters?project=${projectId === null ? "none" : projectId}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const d = await res.json();
        if (!Array.isArray(d.characters)) return;
        chars = d.characters;
      } catch {
        return;
      }
      if (cancelled) return;
      const text = promptNow.current;
      const gone = new Set<string>();
      for (const id of charItemKey.split(",")) {
        const c = chars.find((x) => x.id === id);
        if (!c || !new RegExp(`(?<![\\w])${escapeRe(c.name)}(?![\\w-])`).test(text))
          gone.add(id);
      }
      if (gone.size)
        setItems((list) =>
          list.filter((i) => !i.characterId || !gone.has(i.characterId))
        );
    };
    const first = window.setTimeout(prune, 300);
    const poll = window.setInterval(prune, 2000);
    return () => {
      cancelled = true;
      window.clearTimeout(first);
      window.clearInterval(poll);
    };
  }, [charItemKey, prompt, projectId]);

  const promptRef = useRef(0);
  const [promptSaved, setPromptSaved] = useState<"ok" | "err" | null>(null);
  useEffect(() => {
    if (!promptInjection || promptInjection.nonce === promptRef.current) return;
    promptRef.current = promptInjection.nonce;
    setPrompt(promptInjection.text);
  }, [promptInjection]);

  async function savePrompt() {
    if (!onSavePrompt) return;
    const ok = await onSavePrompt(prompt);
    setPromptSaved(ok ? "ok" : "err");
    window.setTimeout(() => setPromptSaved(null), 2500);
  }

  const formNow = useRef<ImageForm | null>(null);
  useEffect(() => {
    formNow.current = {
      prompt,
      negativePrompt,
      model: modelChoice,
      size,
      n,
      promptExtend,
      watermark,
      seed,
      items,
    };
  });
  const [undoReuse, setUndoReuse] = useState<ImageForm | null>(null);

  function restoreForm(f: ImageForm) {
    setPrompt(f.prompt);
    setNegativePrompt(f.negativePrompt);
    setModel(f.model);
    setSize(f.size);
    setN(f.n);
    setPromptExtend(f.promptExtend);
    setWatermark(f.watermark);
    setSeed(f.seed);
    setItems(f.items);
    setUndoReuse(null);
    setNotice(null);
  }

  const reuseRef = useRef(0);
  useEffect(() => {
    if (!reuse || reuse.nonce === reuseRef.current) return;
    reuseRef.current = reuse.nonce;
    const s = reuse.settings;
    setUndoReuse(formNow.current);
    setPrompt(s.prompt);
    setNegativePrompt(s.negativePrompt || "");
    setModel(s.model);
    setSize(s.size);
    setN(s.n);
    setPromptExtend(s.promptExtend);
    setWatermark(s.watermark);
    setSeed(s.seed !== undefined ? String(s.seed) : "");
    setItems(
      s.images.map((img) => ({
        id: nextId(),
        name: img.name,
        size: 0,
        dataUrl: img.url,
        state: "ready" as const,
        characterId: img.characterId,
      }))
    );
    setNotice("Previous settings loaded — review and generate again");
  }, [reuse]);

  const draftId = draftKey(projectId, "image");
  const draftReady = useRef<string | null>(null);
  const draftSeq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    draftReady.current = null;
    (async () => {
      await Promise.resolve();
      const d = readDraft<ImageDraft>(draftId);
      if (cancelled) return;
      setUndoReuse(null);
      if (!d) {
        draftReady.current = draftId;
        return;
      }
      setPrompt(d.prompt ?? "");
      setNegativePrompt(d.negativePrompt ?? "");
      if (d.model) setModel(d.model);
      if (d.size) setSize(d.size);
      if (typeof d.n === "number") setN(d.n);
      setPromptExtend(Boolean(d.promptExtend));
      setWatermark(Boolean(d.watermark));
      setSeed(d.seed ?? "");
      const wanted = d.items ?? [];
      const list = (await Promise.all(wanted.map(fromDraftImage))).filter(
        (x): x is ImageItem => Boolean(x)
      );
      if (cancelled) return;
      const ids = new Set(list.map((x) => x.id));
      setItems((cur) => [...list, ...cur.filter((x) => !ids.has(x.id))]);
      const lost = wanted.length - list.length;
      if (lost > 0)
        setNotice(
          `${lost} reference image${lost === 1 ? "" : "s"} could not be restored — add ${lost === 1 ? "it" : "them"} again`
        );
      draftReady.current = draftId;
    })();
    return () => {
      cancelled = true;
    };
  }, [draftId]);

  useEffect(() => {
    if (draftReady.current !== draftId) return;
    const seq = ++draftSeq.current;
    return scheduleDraft(draftSaveRef, async () => {
      const list = await Promise.all(items.map(toDraftImage));
      if (seq !== draftSeq.current || draftReady.current !== draftId) return;
      const value: ImageDraft = {
        prompt,
        negativePrompt,
        model: modelChoice,
        size,
        n,
        promptExtend,
        watermark,
        seed,
        items: list.filter((x): x is DraftImage => Boolean(x)),
      };
      writeDraft(draftId, value);
    });
  }, [draftId, draftSaveRef, prompt, negativePrompt, modelChoice, size, n, promptExtend, watermark, seed, items]);

  function bindingLineFrom(list: ImageItem[], c: Character): string {
    const readyList = list.filter((i) => i.state === "ready" && i.dataUrl);
    const parts = readyList
      .map((i, k) => (i.characterId === c.id ? `Image ${k + 1}` : ""))
      .filter(Boolean);
    return `${c.name}: ${c.description || "see reference images"}${
      parts.length ? ` [${parts.join(", ")}]` : ""
    }. Preserve the identity of ${c.name}. `;
  }

  const charRefsCache = useRef(new Map<string, string[]>());

  async function getCharRefs(
    c: Character
  ): Promise<{ refs?: string[]; msg?: string; warnings: string[] }> {
    const key = `${c.id}@${c.updatedAt ?? c.createdAt}`;
    const cached = charRefsCache.current.get(key);
    if (cached) return { refs: cached, warnings: [] };
    const warnings: string[] = [];
    const images: string[] = [];
    for (let i = 0; i < c.imageCount; i++) {
      try {
        const res = await fetch(charImgUrl(c, i));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        images.push(await blobToDataUrl(await res.blob()));
      } catch (e) {
        warnings.push(
          `${c.name} image ${i + 1} failed: ${e instanceof Error ? e.message : "load failed"}`
        );
      }
    }
    if (!images.length)
      return { msg: `Could not load ${c.name}'s reference images`, warnings };
    charRefsCache.current.set(key, images);
    return { refs: images, warnings };
  }

  function updateItem(id: string, patch: Partial<ImageItem>) {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }

  async function handleFiles(files: File[]) {
    setNotice(null);
    let count = items.length;
    for (const file of files) {
      if (!file.type.startsWith("image/")) {
        setNotice(`${file.name}: only image files are supported`);
        continue;
      }
      if (count >= MAX_IMAGES) {
        setNotice(
          MAX_IMAGES
            ? `At most ${MAX_IMAGES} reference images`
            : `${entry?.label ?? "This model"} does not take reference images`
        );
        continue;
      }
      if (file.size > MAX_BYTES) {
        setNotice(`${file.name}: image exceeds ${policy.maxRefMB}MB limit`);
        continue;
      }
      count++;
      const id = nextId();
      setItems((list) => {
        const item: ImageItem = { id, name: file.name, size: file.size, state: "loading" };
        const at = list.findIndex((i) => i.characterId);
        return at < 0 ? [...list, item] : [...list.slice(0, at), item, ...list.slice(at)];
      });
      try {
        const dataUrl = await fileToDataUrl(file);
        updateItem(id, { dataUrl, state: "ready" });
      } catch {
        updateItem(id, { state: "error", error: "Could not read image" });
      }
    }
  }

  function moveItem(fromId: string, toId: string) {
    const list = itemsRef.current;
    const from = list.findIndex((i) => i.id === fromId);
    const to = list.findIndex((i) => i.id === toId);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...list];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    itemsRef.current = next;
    setItems(next);
  }

  function imageMentions(): MediaMention[] {
    return items
      .filter((i) => i.state === "ready" && i.dataUrl)
      .map((i, idx) => ({
        token: `@Image ${idx + 1}`,
        label: `Image ${idx + 1}`,
        sub: "reference image",
        thumb: i.dataUrl,
      }));
  }

  async function handleAssetDrop(d: AssetDropData) {
    if (d.kind === "video") {
      setNotice("Only image assets can be used as references here");
      return;
    }
    try {
      const res = await fetch(d.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (!blob.type.startsWith("image/")) {
        setNotice("Dropped asset is not an image");
        return;
      }
      const ext = blob.type.includes("png") ? ".png" : ".jpg";
      const base = (d.name || "asset").replace(/[^\w.-]+/g, "_").slice(0, 40);
      await handleFiles([
        new File([blob], `${base}${ext}`, { type: blob.type }),
      ]);
      setNotice("Imported gallery image as reference");
    } catch (e) {
      setNotice(
        `Could not import asset: ${e instanceof Error ? e.message : String(e)}`
      );
    }
  }

  async function handleSubmit() {
    setNotice(null);
    setUndoReuse(null);
    if (!entry) {
      setNotice("No image model is ready — enable one on the Models page");
      return;
    }
    if (overRefs) {
      setNotice(
        MAX_IMAGES
          ? `${entry.label} takes ${MAX_IMAGES} reference images — remove ${overRefs}`
          : `${entry.label} does not take reference images — remove them or switch model`
      );
      return;
    }
    if (!prompt.trim()) {
      setNotice("Enter a prompt");
      return;
    }
    if (loading) {
      setNotice("Wait for images to finish loading");
      return;
    }
    if (items.some((i) => i.state === "error")) {
      setNotice("Remove failed images before generating");
      return;
    }
    const seedNum = seed.trim() ? Number(seed) : undefined;
    if (seedNum !== undefined && (!Number.isInteger(seedNum) || seedNum < 0 || seedNum > 2147483647)) {
      setNotice("Seed must be an integer in [0, 2147483647]");
      return;
    }
    setPreparing(true);
    try {
      const working: ImageItem[] = [];
      let chars: Character[] = [];
      try {
        const res = await fetch(
          `/api/characters?project=${projectId === null ? "none" : projectId}`
        );
        const d = await res.json();
        chars = Array.isArray(d.characters) ? d.characters : [];
      } catch {
        chars = [];
      }
      const text = prompt;
      const mentioned = chars.filter(
        (c) =>
          !c.hidden &&
          new RegExp(`(?<![\\w])${escapeRe(c.name)}(?![\\w-])`).test(text)
      );
      const named = (c: Character) =>
        new RegExp(`(?<![\\w])${escapeRe(c.name)}(?![\\w-])`).test(text);
      for (const i of itemsRef.current) {
        if (!i.characterId) {
          working.push(i);
          continue;
        }
        const c = chars.find((x) => x.id === i.characterId);
        if (c && named(c)) working.push(i);
      }
      if (working.length !== itemsRef.current.length) setItems(working);
      const keptIds = new Set(working.map((i) => i.characterId).filter(Boolean));
      const targets = [
        ...mentioned,
        ...chars.filter(
          (c) => keptIds.has(c.id) && !mentioned.some((m) => m.id === c.id)
        ),
      ];
      for (const c of targets) {
        if (working.some((i) => i.characterId === c.id)) continue;
        const { refs, msg, warnings } = await getCharRefs(c);
        warnings.forEach(setNotice);
        if (!refs) {
          setNotice(msg || `Could not load ${c.name} references`);
          return;
        }
        const n = Math.min(MAX_IMAGES - working.length, refs.length);
        if (MAX_IMAGES === 0) continue;
        if (n <= 0) {
          setNotice(
            `Reference slots full (max ${MAX_IMAGES}) — cannot add ${c.name} images`
          );
          return;
        }
        if (n < refs.length)
          setNotice(
            `Only ${n} slot(s) free — using first ${n} of ${refs.length} images for ${c.name}`
          );
        for (let i = 0; i < n; i++)
          working.push({
            id: nextId(),
            name: `${c.name} ${i + 1}`,
            size: 0,
            dataUrl: refs[i],
            state: "ready",
            characterId: c.id,
          });
      }
      const lines: string[] = [];
      for (const c of targets) {
        if (text.includes(`${c.name}:`)) continue;
        lines.push(bindingLineFrom(working, c));
      }
      const finalPrompt = lines.length
        ? lines.join("") + text.trim()
        : text.trim();
      const readyNow = working.filter((i) => i.state === "ready" && i.dataUrl);
      if (policy.maxPromptChars && finalPrompt.length > policy.maxPromptChars) {
        setNotice(
          `${modelLabel} takes prompts up to ${policy.maxPromptChars} characters — this one is ${finalPrompt.length} with the character lines added.`
        );
        return;
      }
      if (
        policy.negativePrompt &&
        policy.maxNegativeChars &&
        negativePrompt.trim().length > policy.maxNegativeChars
      ) {
        setNotice(
          `${modelLabel} takes negative prompts up to ${policy.maxNegativeChars} characters.`
        );
        return;
      }
      if (
        readyNow.length &&
        policy.textOnlySizes.some((s) => s.toLowerCase() === size.toLowerCase())
      ) {
        setNotice(
          `${modelLabel} renders ${size} for text-to-image only — pick another size, or remove the reference images.`
        );
        return;
      }
      const fittedRefs = new Map<string, string>();
      const fitNotes: string[] = [];
      for (const i of readyNow) {
        const fit = await fitRefImage(
          i.dataUrl!,
          MIN_REF_SIDE,
          MAX_REF_SIDE,
          REF_NO_ALPHA
        );
        if (fit.size && MAX_REF_ASPECT) {
          const [w, h] = fit.size;
          if (Math.max(w, h) / Math.min(w, h) > MAX_REF_ASPECT) {
            setNotice(
              `${i.name} is ${w}×${h} — ${modelLabel} only takes images between 1:${MAX_REF_ASPECT} and ${MAX_REF_ASPECT}:1. Crop it and add it again.`
            );
            return;
          }
        }
        if (fit.to && fit.size)
          fitNotes.push(
            `${i.name} ${fit.to[0] > fit.size[0] ? "upscaled" : "downscaled"} from ${fit.size[0]}×${fit.size[1]} to ${fit.to[0]}×${fit.to[1]}`
          );
        if (fit.flattened) fitNotes.push(`${i.name} flattened onto white (no transparency allowed)`);
        fittedRefs.set(i.id, fit.url);
      }
      if (fitNotes.length)
        setNotice(`Adjusted for ${modelLabel}: ${fitNotes.join("; ")}`);
      await onSubmit({
        kind: "image",
        prompt: finalPrompt,
        userPrompt: text,
        model,
        images: readyNow.map((i) => ({
          name: i.name,
          url: fittedRefs.get(i.id) ?? i.dataUrl!,
          characterId: i.characterId,
        })),
        size,
        n,
        negativePrompt: policy.negativePrompt ? negativePrompt.trim() || undefined : undefined,
        promptExtend: policy.promptExtend && promptExtend,
        watermark: policy.watermark && watermark,
        seed: policy.seed ? seedNum : undefined,
      });
    } finally {
      setPreparing(false);
    }
  }

  const mentionSig = items
    .map(
      (i) =>
        `${i.state}:${(i.dataUrl || "").slice(-32)}`
    )
    .join("|");

  const undo = undoReuse && (
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-panel2 px-3 py-1.5"
          aria-live="polite"
        >
          <p className="flex-1 text-xs text-muted">
            Reuse settings replaced your prompt, settings and reference images.
          </p>
          <Btn variant="ghost" size="sm" onClick={() => restoreForm(undoReuse)}>
            Undo
          </Btn>
          <Btn variant="ghost" size="sm" onClick={() => setUndoReuse(null)}>
            Dismiss
          </Btn>
        </div>
      );
  const promptPanel = (
      <Panel title="Prompt" step="01">
        <MentionTextArea
          rows={5}
              placeholder={renderLayout ? "Describe the image. Type @ to add a character or reference…" : undefined}
          value={prompt}
          onChange={setPrompt}
          projectId={projectId}
          getMediaMentions={imageMentions}
          mediaSignature={mentionSig}
          chipCharacters
        />
        <div className="mt-2 flex items-center justify-end gap-3 text-2xs text-muted">
              {onSavePrompt && (
                <button
                  type="button"
                  onClick={() => void savePrompt()}
                  disabled={!prompt.trim()}
                  title="Save this prompt to the Prompts tab so you can reuse it later"
                  className="text-2xs text-muted hover:text-accent disabled:opacity-40 disabled:hover:text-muted transition-colors"
                >
                  {promptSaved === "ok"
                    ? "✓ Saved to Prompts"
                    : promptSaved === "err"
                      ? "Could not save"
                      : "🔖 Save prompt"}
                </button>
              )}
        </div>
        {policy.negativePrompt && (
        <div className="mt-3">
          <Field label="Negative prompt" hint="Optional, up to 500 characters">
            <TextInput
              value={negativePrompt}
              maxLength={policy.maxNegativeChars || 2000}
              onChange={(e) => setNegativePrompt(e.target.value)}
              placeholder="low quality, distorted limbs, blurry text…"
            />
          </Field>
        </div>
        )}
      </Panel>
  );
  const references = (
      <DropArea onFiles={handleFiles} onAssetDrop={handleAssetDrop} className="rounded-lg">
      <Panel title="Reference images" step="02">
        {items.length === 0 && MAX_IMAGES === 0 && (
          <p className="text-sm text-muted">
            {entry?.label ?? "This model"} works from the prompt only. Characters
            you mention are described in text.
          </p>
        )}
        {overRefs > 0 && (
          <p className="mb-3 text-xs text-danger">
            {MAX_IMAGES
              ? `${entry?.label} takes ${MAX_IMAGES} reference images — remove ${overRefs}.`
              : `${entry?.label} does not take reference images — remove them or switch model.`}
          </p>
        )}
        {items.length === 0 && MAX_IMAGES > 0 && (
          <DropZone
            accept="image/*"
            title="Drop images"
            hint={`Or click to browse, or drag one in from the gallery. Up to ${MAX_IMAGES} images, JPG, PNG, BMP or WEBP up to ${policy.maxRefMB}MB.`}
            onFiles={handleFiles}
            onAssetDrop={handleAssetDrop}
          />
        )}
        {notice && (
          <p className="mt-3 text-xs text-warn">⚠ {notice}</p>
        )}
        {items.length > 0 && (
          <div className="mt-4 grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {items.map((item, idx) => (
              <SortableTile
                key={item.id}
                id={item.id}
                group="image-refs"
                onMove={moveItem}
                disabled={item.state !== "ready"}
                className="relative border border-line rounded-md overflow-hidden bg-panel2 group"
              >
                <div className="aspect-square bg-black/40 flex items-center justify-center overflow-hidden">
                  {item.dataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.dataUrl}
                      alt={item.name}
                      draggable={false}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-muted text-2xs">
                      {item.state === "error" ? "failed" : "loading…"}
                    </span>
                  )}
                </div>
                <div className="px-1.5 py-1">
                  <p className="text-2xs truncate" title={item.name}>
                    Image {idx + 1} · {formatBytes(item.size)}
                  </p>
                  {item.error && (
                    <p className="text-2xs text-danger truncate">
                      {item.error}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setItems((list) => list.filter((i) => i.id !== item.id))
                  }
                  aria-label={`Remove ${item.name}`}
                  className="absolute top-1.5 right-1.5 w-7 h-7 rounded-md bg-black/65 backdrop-blur-sm text-white/75 hover:text-danger hover:bg-black/80 text-xs leading-none opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                >
                  ✕
                </button>
                {items.length > 1 && (
                  <div className="absolute top-1.5 left-1.5 flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    {([-1, 1] as const).map((dir) => {
                      const target = items[idx + dir];
                      return (
                        <button
                          key={dir}
                          type="button"
                          disabled={!target}
                          onClick={() => target && moveItem(item.id, target.id)}
                          title={target ? `Make this Image ${idx + dir + 1}` : undefined}
                          aria-label={
                            dir < 0
                              ? `Move ${item.name} earlier`
                              : `Move ${item.name} later`
                          }
                          className="w-7 h-7 rounded-md bg-black/65 backdrop-blur-sm text-white/75 hover:text-accent hover:bg-black/80 text-xs leading-none disabled:opacity-30 disabled:hover:text-white/75"
                        >
                          {dir < 0 ? "←" : "→"}
                        </button>
                      );
                    })}
                  </div>
                )}
              </SortableTile>
            ))}
            <AddTile
              accept="image/*"
              onFiles={handleFiles}
              onAssetDrop={handleAssetDrop}
              className="aspect-square min-h-20"
            />
          </div>
        )}
        {items.length > 1 && (
          <p className="mt-2 text-2xs text-muted">
            Drag a tile, or use its arrows, to change which one is Image 1, Image 2 and so on. The prompt keeps its numbers, so @Image 1 means whichever tile is first.
          </p>
        )}
      </Panel>
      </DropArea>
  );
  const settings = (
      <Panel title="Output settings" step="03">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Model" hint={entry ? undefined : "none enabled"}>
            {models.length > 0 && models.length <= 3 ? (
              <Seg
                value={model}
                onChange={setModel}
                options={models.map((m) => ({ value: m.id, label: m.label }))}
              />
            ) : models.length > 3 ? (
              <Select
                value={model}
                onChange={setModel}
                options={models.map((m) => ({ value: m.id, label: m.label }))}
              />
            ) : (
              <Link
                href={renderLayout ? "/preview/models" : "/models"}
                className="flex items-center h-9 px-3 rounded-md border border-line bg-panel2 text-sm text-accent hover:bg-panel2/70"
              >
                Enable an image model on the Models page
              </Link>
            )}
          </Field>
          <Field label="Aspect ratio" hint="Standard 1K">
            <Select
              value={size}
              onChange={setSize}
              options={policy.sizes.map((v) => ({
                value: v,
                label: SIZE_LABELS[v] || v.replace("*", "×"),
              }))}
            />
          </Field>
          <Field label="Images" hint={`1–${policy.maxN}`}>
            <Seg
              value={String(n)}
              onChange={(v) => setN(Number(v))}
              options={Array.from({ length: policy.maxN }, (_, i) => String(i + 1)).map(
                (v) => ({ value: v, label: v })
              )}
            />
          </Field>
          {policy.seed && (
            <Field label="Seed" hint="Optional">
              <TextInput
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                placeholder="random"
                inputMode="numeric"
              />
            </Field>
          )}
          {(policy.promptExtend || policy.watermark) && (
            <div className="sm:col-span-2 flex flex-wrap gap-x-6 gap-y-3">
              {policy.promptExtend && (
                <Toggle
                  checked={promptExtend}
                  onChange={setPromptExtend}
                  label="Prompt rewrite"
                />
              )}
              {policy.watermark && (
                <Toggle
                  checked={watermark}
                  onChange={setWatermark}
                  label='"Qwen-Image" watermark'
                />
              )}
            </div>
          )}
          {entry?.notes && (
            <p className="sm:col-span-2 text-2xs text-muted leading-snug">
              {entry.notes}
            </p>
          )}
        </div>
      </Panel>
  );
  const actions = (
      <Btn
        onClick={handleSubmit}
        disabled={loading || preparing}
        size="lg"
        className="w-full"
      >
        {preparing
          ? "Preparing media…"
          : loading
            ? "Loading images…"
            : "Generate image"}
      </Btn>
  );
  if (renderLayout) return renderLayout({
    prompt: promptPanel, references, settings, actions, undo,
    addAsset: handleAssetDrop, addFiles: handleFiles,
  });
  return (
    <div className="flex flex-col gap-4">
      {undo}
      {promptPanel}
      {references}
      {settings}
      {actions}
    </div>
  );
}
