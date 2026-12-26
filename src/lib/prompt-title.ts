export const MAX_TITLE_CHARS = 80;

export function defaultPromptTitle(text: string): string {
  const firstLine = text.trim().split(/\r?\n/, 1)[0];
  return firstLine.slice(0, MAX_TITLE_CHARS) || "Untitled prompt";
}
