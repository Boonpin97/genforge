type UnlockStore = { token: string | null; listeners: Set<() => void> };

const KEY = "__genforgeUnlock";

function store(): UnlockStore {
  const g = globalThis as typeof globalThis & { [KEY]?: UnlockStore };
  if (!g[KEY]) g[KEY] = { token: null, listeners: new Set() };
  return g[KEY];
}

export function getUnlockToken(): string | null {
  return typeof window === "undefined" ? null : store().token;
}

export function setUnlockToken(next: string | null) {
  const s = store();
  s.token = next;
  for (const fn of s.listeners) fn();
}

export function subscribeUnlock(fn: () => void): () => void {
  const s = store();
  s.listeners.add(fn);
  return () => s.listeners.delete(fn);
}

export function unlockHeaders(): Record<string, string> {
  const token = getUnlockToken();
  return token ? { "x-genforge-unlock": token } : {};
}
