import { promises as fs } from "fs";
import path from "path";
import { isHappyWan, upstreamModelId, type ModelEntry } from "./model-catalog";
import { REWRITE_SYSTEM_PROMPT } from "./rewrite";

export type SkillId = "wan3" | "happywan";

export const SKILL_LABELS: Record<SkillId, string> = {
  wan3: "the Wan 3.0 guide",
  happywan: "the HappyWan guide",
};

const SKILL_FILES: Record<SkillId, string> = {
  wan3: path.join("video_skill", "wan3", "SKILL.md"),
  happywan: path.join(
    "video_skill",
    "happywan",
    ".agents",
    "skills",
    "happywan-pe-en",
    "SKILL.md"
  ),
};

const cache = new Map<SkillId, { mtimeMs: number; text: string }>();

export function skillFor(entry: ModelEntry | undefined): SkillId {
  return entry && isHappyWan(upstreamModelId(entry)) ? "happywan" : "wan3";
}

export function stripSkill(raw: string): string {
  let text = raw.replace(/\r\n/g, "\n");
  text = text.replace(/^---\n[\s\S]*?\n---\n/, "");
  text = text.replace(/\n## Check for updates[^\n]*\n[\s\S]*?(?=\n## )/i, "\n");
  return text.trim();
}

export async function loadSkill(id: SkillId): Promise<string | null> {
  const file = path.join(process.cwd(), SKILL_FILES[id]);
  try {
    const stat = await fs.stat(file);
    const hit = cache.get(id);
    if (hit && hit.mtimeMs === stat.mtimeMs) return hit.text;
    const text = stripSkill(await fs.readFile(file, "utf8"));
    if (!text) return null;
    cache.set(id, { mtimeMs: stat.mtimeMs, text });
    return text;
  } catch {
    return null;
  }
}

export const NOTES_MARKER = "===NOTES===";

const ADAPTER = `# Running inside GenForge

You are running as an automated step inside the GenForge app, not in a chat. Follow the guide above, with these rules taking precedence:

1. No questions. Nobody can answer them. Where the guide says to ask, take the most conservative reading of the user's text and put the open question in the notes.
2. Output the finished prompt body only — no greeting, analysis or summary. If there is anything the user should know (material or media limits, settings that conflict with the content such as dialogue that cannot fit the duration, materials you could not read, open questions), add a line containing exactly ${NOTES_MARKER} after the body, followed by short notes, one per line. Write Material note / Media note / Supplementary note lines there, never in the body. Leave the marker out when there are no notes.
3. Media labels: use them exactly as the MATERIALS INVENTORY writes them — "Image 1", "Video 1", "Audio 1", "First frame", "Last frame" — never "@Image1" or other forms. Keep any labels the user already wrote.
4. GENERATION SETTINGS (duration, aspect ratio, resolution, audio, task) are set by the app. Use them to plan event density and to check timing, but never write them into the body. If the content does not fit them, say so in the notes.
5. When the inventory gives a character description, weave its key traits into that character's reference line; do not paste the whole description.
6. When the inventory lists no Audio entries, write no timbre or voice-reference lines and never choose a voice the user did not describe.
7. Images attached to the message are the listed materials, each preceded by its label. Use them to map materials to subjects; describe only what is visible.
8. Write the body in the language of the user's request; keep dialogue, lyrics and on-screen text in their original language.`;

export const SAVED_LOOK = "saved look, added by the app";

const KEEP_LOOKS = `Characters marked "${SAVED_LOOK}" in the MATERIALS INVENTORY have a saved appearance description that the app inserts word for word. Wherever you would describe such a character's appearance — above all in the reference line that maps their Image labels to them — write the placeholder the inventory gives for them, {{look:Name}}, with the name exactly as the inventory writes it. Example: "Use Image 2 for Megumi's appearance ({{look:Megumi}})." Write each character's placeholder once. Apart from the placeholder, refer to them only by name and their Image labels: never describe their face, hair, body, clothing or accessories yourself, and write no "Name:" description line for them.`;

export async function rewriteSystemPrompt(
  id: SkillId,
  opts: { keepLooks?: boolean } = {}
): Promise<{ prompt: string; fromSkill: boolean }> {
  const skill = await loadSkill(id);
  if (!skill)
    return {
      prompt: opts.keepLooks ? `${REWRITE_SYSTEM_PROMPT}\n\n${KEEP_LOOKS}` : REWRITE_SYSTEM_PROMPT,
      fromSkill: false,
    };
  const adapter = opts.keepLooks
    ? ADAPTER.replace(/^5\. .*$/m, `5. ${KEEP_LOOKS}`)
    : ADAPTER;
  return { prompt: `${skill}\n\n${adapter}`, fromSkill: true };
}

const NOTE_LINE = /^(?:\*\*)?(material note|media note|supplementary note)s?(?:\*\*)?\s*[:：]/i;

export function splitNotes(text: string): { body: string; notes: string } {
  const raw = text.replace(/\r\n/g, "\n").trim();
  const at = raw.indexOf(NOTES_MARKER);
  let body = at >= 0 ? raw.slice(0, at) : raw;
  let notes = at >= 0 ? raw.slice(at + NOTES_MARKER.length) : "";
  const lines = body.split("\n");
  const tail: string[] = [];
  while (lines.length) {
    const last = lines[lines.length - 1].trim();
    if (!last && tail.length === 0) {
      lines.pop();
      continue;
    }
    if (NOTE_LINE.test(last)) {
      tail.unshift(last);
      lines.pop();
      continue;
    }
    break;
  }
  body = lines.join("\n").trim();
  if (tail.length) notes = [tail.join("\n"), notes].filter((s) => s.trim()).join("\n");
  notes = notes.trim();
  return { body, notes };
}
