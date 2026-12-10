"use client";

import { useMemo, useState } from "react";
import { Btn, Field, Seg, Select, TextInput } from "./ui";
import {
  API_PRESETS,
  SAMPLE_VARS,
  TEMPLATE_VARS,
  blankTemplate,
  fillUrl,
  renderBody,
  templateProblems,
} from "@/lib/custom-api-shared";
import type {
  ApiTemplate,
  ModelKind,
  PublicCustomApi,
  PublicModel,
} from "@/lib/model-catalog";

type Save = (body: Record<string, unknown>) => Promise<boolean>;

const KEY_MASK = "****************";
const KIND_LABELS: Record<ModelKind, string> = { video: "Video", image: "Image", text: "Writing" };

const AREA =
  "w-full bg-panel2 border border-line rounded-md px-3 py-2 text-xs font-mono text-ink placeholder:text-muted/50 outline-none focus:border-accent/60 transition-colors resize-y";

function headersText(h: Record<string, string>): string {
  return Object.keys(h).length ? JSON.stringify(h, null, 2) : "";
}

export function CustomApiCard({
  api,
  models,
  busy,
  onSave,
}: {
  api: PublicCustomApi;
  models: PublicModel[];
  busy: boolean;
  onSave: Save;
}) {
  const [label, setLabel] = useState(api.label);
  const [baseUrl, setBaseUrl] = useState(api.baseUrl);
  const [authHeader, setAuthHeader] = useState(api.authHeader);
  const [authPrefix, setAuthPrefix] = useState(api.authPrefix);
  const [headers, setHeaders] = useState(headersText(api.headers));
  const [draft, setDraft] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const masked = draft === null && api.hasKey;
  const used = models.filter((m) => m.api?.customApi === api.id);
  const dirty =
    label !== api.label ||
    baseUrl !== api.baseUrl ||
    authHeader !== api.authHeader ||
    authPrefix !== api.authPrefix ||
    headers.trim() !== headersText(api.headers).trim();

  async function saveSettings() {
    setLocalError(null);
    let parsed: unknown = {};
    if (headers.trim()) {
      try {
        parsed = JSON.parse(headers);
      } catch {
        setLocalError("Extra headers must be a JSON object, like {\"X-Api-Version\": \"2\"}.");
        return;
      }
    }
    await onSave({
      customApis: [{ id: api.id, label, baseUrl, authHeader, authPrefix, headers: parsed }],
    });
  }

  return (
    <div className="border border-line rounded-md bg-panel2/40 p-4">
      <div className="flex items-center gap-2.5 mb-3">
        <span className={`w-2 h-2 rounded-full ${api.baseUrl ? "bg-ok" : "bg-muted"}`} aria-hidden />
        <h3 className="font-semibold text-sm text-ink">{api.label}</h3>
        <span className="font-mono text-2xs text-muted bg-panel2 rounded-sm px-1.5 py-0.5">{api.id}</span>
        <span className="ml-auto text-2xs text-muted">
          {api.hasKey ? (
            <>
              Key saved, ends in <span className="font-mono text-ink">{api.last4}</span>
            </>
          ) : (
            "No key — requests are sent without one"
          )}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Name">
          <TextInput value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <Field label="Base URL">
          <TextInput value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} spellCheck={false} className="font-mono" />
        </Field>
        <Field label="Auth header" hint="empty = none">
          <TextInput value={authHeader} onChange={(e) => setAuthHeader(e.target.value)} spellCheck={false} className="font-mono" />
        </Field>
        <Field label="Key prefix" hint='e.g. "Bearer " or "Token "'>
          <TextInput value={authPrefix} onChange={(e) => setAuthPrefix(e.target.value)} spellCheck={false} className="font-mono" />
        </Field>
      </div>
      <div className="mt-3">
        <Field label="Extra headers" hint="JSON object, optional">
          <textarea
            rows={2}
            value={headers}
            onChange={(e) => setHeaders(e.target.value)}
            placeholder='{"Prefer": "wait"}'
            className={AREA}
          />
        </Field>
      </div>
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-end">
        <Field label={api.hasKey ? "Replace the key" : "API key"}>
          <TextInput
            type={masked ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            value={draft ?? (api.hasKey ? KEY_MASK : "")}
            onFocus={(e) => {
              if (masked) e.currentTarget.select();
            }}
            onBlur={() => {
              if (draft !== null && !draft.trim()) setDraft(null);
            }}
            onChange={(e) => setDraft(e.target.value.replace(/\*/g, ""))}
            placeholder="Paste the key for this API"
            className="font-mono"
          />
        </Field>
        <Btn
          size="md"
          variant="subtle"
          disabled={busy || !draft?.trim()}
          onClick={async () => {
            if (await onSave({ customApis: [{ id: api.id, apiKey: draft!.trim() }] })) setDraft(null);
          }}
        >
          Save key
        </Btn>
      </div>
      {localError && <p className="mt-2 text-xs text-danger">{localError}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Btn size="sm" variant="subtle" disabled={busy || !dirty} onClick={() => void saveSettings()}>
          Save settings
        </Btn>
        <Btn size="sm" variant="ghost" onClick={() => setAdding((a) => !a)}>
          {adding ? "Close" : "Add a model to this API"}
        </Btn>
        {api.hasKey && (
          <Btn size="sm" variant="ghost" disabled={busy} onClick={() => void onSave({ customApis: [{ id: api.id, apiKey: null }] })}>
            Remove key
          </Btn>
        )}
        <Btn
          size="sm"
          variant="danger"
          disabled={busy || used.length > 0}
          title={used.length ? "Remove the models that use this API first" : undefined}
          onClick={() => void onSave({ customApis: [{ id: api.id, remove: true }] })}
        >
          Remove API
        </Btn>
        <span className="text-2xs text-muted">
          {used.length ? `${used.length} model${used.length === 1 ? "" : "s"} use this API` : "No models yet"}
        </span>
      </div>
      {adding && (
        <NewCustomModel
          api={api}
          existing={new Set(models.map((m) => m.id))}
          busy={busy}
          onSave={async (b) => {
            const ok = await onSave(b);
            if (ok) setAdding(false);
            return ok;
          }}
        />
      )}
    </div>
  );
}

export function NewCustomApi({ busy, onSave }: { busy: boolean; onSave: Save }) {
  const [id, setId] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const slug = id.trim().toLowerCase();
  return (
    <form
      className="border border-dashed border-line rounded-md p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await onSave({
          customApis: [{ id: slug, label: id.trim(), baseUrl: baseUrl.trim() }],
        });
        if (ok) {
          setId("");
          setBaseUrl("");
        }
      }}
    >
      <h3 className="text-sm font-semibold text-ink mb-1">Add a custom API</h3>
      <p className="text-xs text-muted mb-3">
        Any HTTP API that takes JSON. Name it, give its base URL, then add models to it and
        describe each request and where the result is in the answer.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_2fr_auto] gap-2 items-end">
        <Field label="Short name" hint="lowercase, dashes">
          <TextInput value={id} onChange={(e) => setId(e.target.value)} placeholder="e.g. replicate" spellCheck={false} />
        </Field>
        <Field label="Base URL">
          <TextInput
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://api.example.com"
            spellCheck={false}
            className="font-mono"
          />
        </Field>
        <Btn type="submit" size="md" variant="subtle" disabled={busy || !slug || !baseUrl.trim()}>
          Add API
        </Btn>
      </div>
    </form>
  );
}

function NewCustomModel({
  api,
  existing,
  busy,
  onSave,
}: {
  api: PublicCustomApi;
  existing: Set<string>;
  busy: boolean;
  onSave: Save;
}) {
  const [kind, setKind] = useState<ModelKind>("image");
  const [id, setId] = useState("");
  const [label, setLabel] = useState("");
  const [template, setTemplate] = useState<ApiTemplate>(blankTemplate("image"));
  const problems = templateProblems(template, kind);
  const taken = existing.has(id.trim());

  return (
    <div className="mt-4 pt-4 border-t border-line-soft">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Kind">
          <Seg
            value={kind}
            onChange={(k) => {
              setKind(k);
              setTemplate(blankTemplate(k));
            }}
            options={(["image", "video", "text"] as const).map((k) => ({ value: k, label: KIND_LABELS[k] }))}
          />
        </Field>
        <Field label="Model id" hint="sent as {{model}}">
          <TextInput value={id} onChange={(e) => setId(e.target.value)} placeholder="e.g. flux-dev" spellCheck={false} className="font-mono" />
        </Field>
        <Field label="Display name">
          <TextInput value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Shown in the tabs" />
        </Field>
      </div>
      <TemplateEditor kind={kind} baseUrl={api.baseUrl} value={template} onChange={setTemplate} />
      {taken && <p className="mt-2 text-xs text-danger">{id.trim()} is already in the list.</p>}
      <div className="mt-3 flex items-center gap-2">
        <Btn
          size="md"
          variant="subtle"
          disabled={busy || !id.trim() || taken || problems.length > 0}
          onClick={() =>
            void onSave({
              add: { kind, id: id.trim(), label: label.trim() || undefined, customApi: api.id, template },
            })
          }
        >
          Add model
        </Btn>
        <span className="text-2xs text-muted">
          It starts turned off. Set its limits and price with Edit limits, then turn it on.
        </span>
      </div>
    </div>
  );
}

export function TemplateEditor({
  kind,
  baseUrl,
  value,
  onChange,
}: {
  kind: ModelKind;
  baseUrl: string;
  value: ApiTemplate;
  onChange: (t: ApiTemplate) => void;
}) {
  const [preview, setPreview] = useState(false);
  const set = <K extends keyof ApiTemplate>(k: K, v: ApiTemplate[K]) => onChange({ ...value, [k]: v });
  const problems = templateProblems(value, kind);
  const presets = API_PRESETS.filter((p) => p.kind === kind);
  const rendered = useMemo(() => {
    const vars = Object.fromEntries(TEMPLATE_VARS[kind].map((k) => [k, SAMPLE_VARS[k]]));
    const r = renderBody(value.body, { ...vars, model: "your-model-id" });
    return r.ok ? JSON.stringify(r.value ?? null, null, 2) : r.error;
  }, [value.body, kind]);
  const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
  const isAsync = value.mode === "async" && kind !== "text";

  return (
    <div className="mt-4 flex flex-col gap-3">
      {presets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">Start from</span>
          {presets.map((p) => (
            <Btn key={p.id} size="sm" variant="ghost" onClick={() => onChange({ ...p.template })}>
              {p.label}
            </Btn>
          ))}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr_auto] gap-3 items-end">
        <Field label="Method">
          <Select
            value={value.method}
            onChange={(v) => set("method", v as ApiTemplate["method"])}
            options={["POST", "PUT", "GET"].map((m) => ({ value: m, label: m }))}
          />
        </Field>
        <Field label="Path" hint={baseUrl ? `after ${baseUrl}` : undefined}>
          <TextInput value={value.path} onChange={(e) => set("path", e.target.value)} placeholder="/v1/images/generations" spellCheck={false} className="font-mono" />
        </Field>
        {kind !== "text" && (
          <Field label="Result arrives">
            <Seg
              value={value.mode}
              onChange={(v) => set("mode", v)}
              options={[
                { value: "sync", label: "In the answer" },
                { value: "async", label: "By polling" },
              ]}
            />
          </Field>
        )}
      </div>
      <Field
        label="Request body"
        hint={`JSON; placeholders: ${TEMPLATE_VARS[kind].map((v) => `{{${v}}}`).join(" ")}`}
      >
        <textarea rows={8} value={value.body} onChange={(e) => set("body", e.target.value)} spellCheck={false} className={AREA} />
      </Field>
      <p className="text-2xs text-muted -mt-1">
        A value that is exactly &quot;{"{{name}}"}&quot; becomes the real type (a list, number or true/false);
        empty values are left out. Reference images arrive as data URLs.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {kind === "text" ? (
          <Field label="Text path" hint="where the reply is">
            <TextInput value={value.textPath} onChange={(e) => set("textPath", e.target.value)} placeholder="choices.0.message.content" spellCheck={false} className="font-mono" />
          </Field>
        ) : (
          <Field label="Result path" hint={isAsync ? "in the poll answer" : "in the answer"}>
            <TextInput value={value.resultPath} onChange={(e) => set("resultPath", e.target.value)} placeholder={kind === "video" ? "output.video_url" : "data.0.url"} spellCheck={false} className="font-mono" />
          </Field>
        )}
        <Field label="Error message path" hint="optional">
          <TextInput value={value.errorPath} onChange={(e) => set("errorPath", e.target.value)} placeholder="error.message" spellCheck={false} className="font-mono" />
        </Field>
        {kind !== "text" && (
          <label className="flex items-center gap-2 text-xs text-ink sm:col-span-2">
            <input type="checkbox" checked={value.resultIsBase64} onChange={(e) => set("resultIsBase64", e.target.checked)} className="accent-[var(--accent)]" />
            The result is raw base64, not a URL
          </label>
        )}
        <Field label="Cost path" hint="optional, in dollars">
          <TextInput value={value.costPath} onChange={(e) => set("costPath", e.target.value)} placeholder="usage.cost" spellCheck={false} className="font-mono" />
        </Field>
      </div>
      {isAsync && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-l-2 border-line pl-3">
          <Field label="Task id path" hint="in the submit answer">
            <TextInput value={value.taskIdPath} onChange={(e) => set("taskIdPath", e.target.value)} placeholder="id" spellCheck={false} className="font-mono" />
          </Field>
          <Field label="Poll URL path" hint="optional; a URL given in the answer">
            <TextInput value={value.pollUrlPath} onChange={(e) => set("pollUrlPath", e.target.value)} placeholder="urls.get" spellCheck={false} className="font-mono" />
          </Field>
          <Field label="Poll URL" hint="used when there is no poll URL path">
            <TextInput value={value.pollUrl} onChange={(e) => set("pollUrl", e.target.value)} placeholder="{{base}}/v1/tasks/{{task_id}}" spellCheck={false} className="font-mono" />
          </Field>
          <Field label="Status path">
            <TextInput value={value.statusPath} onChange={(e) => set("statusPath", e.target.value)} placeholder="status" spellCheck={false} className="font-mono" />
          </Field>
          <Field label="Done when status is" hint="comma-separated">
            <TextInput value={value.doneValues.join(", ")} onChange={(e) => set("doneValues", list(e.target.value))} placeholder="succeeded, completed" spellCheck={false} className="font-mono" />
          </Field>
          <Field label="Failed when status is" hint="comma-separated">
            <TextInput value={value.failedValues.join(", ")} onChange={(e) => set("failedValues", list(e.target.value))} placeholder="failed, canceled" spellCheck={false} className="font-mono" />
          </Field>
          {value.pollUrl && (
            <p className="sm:col-span-2 text-2xs text-muted font-mono">
              e.g. {fillUrl(value.pollUrl, { base: baseUrl, task_id: "abc123" })}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Btn size="sm" variant="ghost" onClick={() => setPreview((p) => !p)}>
          {preview ? "Hide the preview" : "Preview the request"}
        </Btn>
        <span className="text-2xs text-muted">Builds the body with sample values. Nothing is sent.</span>
      </div>
      {preview && (
        <pre className="max-h-72 overflow-auto rounded-md border border-line bg-bg p-3 text-2xs font-mono text-ink/90 whitespace-pre-wrap">
          {`${value.method} ${/^https?:/i.test(value.path) ? value.path : `${baseUrl}${value.path}`}\n\n${rendered}`}
        </pre>
      )}
      {problems.length > 0 && (
        <ul className="text-xs text-warn list-disc pl-5 space-y-0.5">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
