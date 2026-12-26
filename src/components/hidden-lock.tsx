"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Studio from "./studio";
import { Btn, TextInput } from "./ui";
import {
  getUnlockToken,
  setUnlockToken,
  subscribeUnlock,
  unlockHeaders,
} from "@/lib/unlock-client";

export type LockMode = "unlock" | "set" | "change";

const MIN_PASSWORD = 4;

export function useUnlockToken(): string | null {
  return useSyncExternalStore(subscribeUnlock, getUnlockToken, () => null);
}

export function LockForm({
  mode,
  onDone,
  onCancel,
  submitVariant = "subtle",
  note,
}: {
  mode: LockMode;
  onDone: (token: string) => void;
  onCancel?: () => void;
  submitVariant?: "primary" | "subtle";
  note?: string;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [current, setCurrent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const setting = mode !== "unlock";

  async function submit() {
    if (busy) return;
    if (setting) {
      if (password.length < MIN_PASSWORD) {
        setError(`Use at least ${MIN_PASSWORD} characters.`);
        return;
      }
      if (password !== confirm) {
        setError("The two passwords do not match.");
        return;
      }
    } else if (!password) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          setting
            ? { action: "set", password, current: mode === "change" ? current : undefined }
            : { action: "unlock", password }
        ),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || typeof data?.token !== "string") {
        setError(data?.message || `Failed (HTTP ${res.status})`);
        setPassword("");
        setConfirm("");
        return;
      }
      setUnlockToken(data.token);
      onDone(data.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && onCancel) onCancel();
      }}
    >
      {note && <p className="text-xs text-muted">{note}</p>}
      {mode === "change" && (
        <TextInput
          type="password"
          autoComplete="current-password"
          placeholder="Current password"
          aria-label="Current password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          autoFocus
        />
      )}
      <TextInput
        type="password"
        autoComplete={setting ? "new-password" : "current-password"}
        placeholder={setting ? (mode === "change" ? "New password" : "New password for hidden projects") : "Password"}
        aria-label={setting ? "New password" : "Password"}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoFocus={mode !== "change"}
      />
      {setting && (
        <TextInput
          type="password"
          autoComplete="new-password"
          placeholder="Type it again"
          aria-label="Confirm password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="flex gap-2">
        <Btn type="submit" size="sm" variant={submitVariant} disabled={busy || !password}>
          {busy
            ? "Checking…"
            : mode === "unlock"
              ? "Show hidden projects"
              : mode === "change"
                ? "Change password"
                : "Set password"}
        </Btn>
        {onCancel && (
          <Btn size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Btn>
        )}
      </div>
    </form>
  );
}

export function HiddenProjectGate({ projectId, renderProject }: {
  projectId: string;
  renderProject?: (name: string) => React.ReactNode;
}) {
  const token = useUnlockToken();
  const [project, setProject] = useState<{ id: string; name: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch(`/api/projects/${projectId}`, { cache: "no-store", headers: unlockHeaders() })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (cancelled) return;
        if (r.ok && d?.project) setProject(d.project);
        else {
          setUnlockToken(null);
          setFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [token, projectId]);

  if (token && project?.id === projectId)
    return renderProject ? renderProject(project.name) : <Studio projectId={project.id} projectName={project.name} />;
  if (token && !failed)
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-sm text-muted">Opening…</p>
      </div>
    );

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm border border-line bg-panel rounded-lg p-5">
        <h1 className="text-md font-semibold text-ink">This project is hidden</h1>
        <p className="mt-1 mb-4 text-sm text-muted">
          Enter the password to open it.
        </p>
        <LockForm mode="unlock" submitVariant="primary" onDone={() => setFailed(false)} />
        <Link
          href={renderProject ? "/preview" : "/"}
          className="mt-4 inline-block text-sm text-muted hover:text-accent transition-colors"
        >
          Back to projects
        </Link>
      </div>
    </div>
  );
}
