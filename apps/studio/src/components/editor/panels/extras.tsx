"use client";

/** More shared panel parts: links, icons, colors, lists of words, files and button shapes. */
import { Icon, type LinkOpens } from "@carmia/blocks";
import { ICON_NAMES, type IconName } from "@carmia/schema";
import { BookOpen, FileUp, Globe, Loader2, Mail, Plus, Trash2, X } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { uploadFile } from "@/lib/upload";
import { OpensIn } from "../OpensIn";
import { ColorField, type Path } from "../SchemaForm";
import { Field, inputCls, Seg, Select, TextInput, usePanel } from "./kit";

/** Read a value at a path inside the block (["content", "items", 0, "title"]). */
export function useAt<T>(path: Path): T {
  const { block } = usePanel();
  let v: unknown = block;
  for (const k of path) v = (v as Record<string | number, unknown> | undefined)?.[k];
  return v as T;
}

/* --------------------------------------------------------------------- link */

interface Action {
  kind?: "url" | "lesson" | "email";
  url?: string;
  lessonId?: string;
  email?: string;
  opens?: LinkOpens;
}

/** What a button or picture does when clicked: open a web page, go to a lesson, or start an email. */
export function LinkEditor({ path, label = "Goes to", removable = false }: { path: Path; label?: string; removable?: boolean }) {
  const { ops, lessons } = usePanel();
  const a = useAt<Action | undefined>(path) ?? { kind: "url" };
  const kind = a.kind ?? "url";
  return (
    <div className="space-y-3">
      <Seg
        label={label}
        value={kind}
        onChange={(k) => ops.set([...path, "kind"], k)}
        options={[
          { id: "url", label: "Web page", icon: <Globe size={14} /> },
          { id: "lesson", label: "Lesson", icon: <BookOpen size={14} /> },
          { id: "email", label: "Email", icon: <Mail size={14} /> },
        ]}
      />
      {kind === "url" && (
        <>
          <TextInput label="Web address" value={a.url} onChange={(v) => ops.set([...path, "url"], v)} placeholder="https://" />
          <OpensIn value={a.opens} onChange={(v) => ops.set([...path, "opens"], v === "tab" ? undefined : v)} />
        </>
      )}
      {kind === "lesson" && (
        <Select label="Lesson" value={a.lessonId} empty="Choose a lesson…" options={lessons.map((l, i) => ({ id: l.id, label: `${i + 1}. ${l.title}` }))} onChange={(v) => ops.set([...path, "lessonId"], v)} />
      )}
      {kind === "email" && <TextInput label="Email address" value={a.email} onChange={(v) => ops.set([...path, "email"], v)} placeholder="name@example.com" />}
      {removable && (
        <button type="button" className="text-[12px] font-semibold text-ink-3 hover:text-red-700" onClick={() => ops.set(path, undefined)}>
          Remove link
        </button>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------- icon */

export function IconPicker({ label = "Icon", value, onChange, optional = true, hint }: { label?: string; value?: IconName; onChange: (v: IconName | undefined) => void; optional?: boolean; hint?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <Field label={label} hint={hint}>
      <div className="flex items-center gap-2">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-left text-[13px] hover:border-ink-3">
          {value ? (
            <>
              <span className="grid size-6 place-items-center rounded-md bg-accent/10 text-[15px] text-accent">
                <Icon name={value} />
              </span>
              <span className="capitalize">{value.replace("-", " ")}</span>
            </>
          ) : (
            <span className="text-ink-3">{optional ? "Default icon" : "Choose an icon"}</span>
          )}
          <span className="ml-auto text-[12px] font-semibold text-accent">{open ? "Close" : "Change"}</span>
        </button>
        {optional && value && (
          <button type="button" className="grid size-9 place-items-center rounded-lg border border-line text-ink-3 hover:text-ink" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange(undefined)}>
            <X size={14} />
          </button>
        )}
      </div>
      {open && (
        <div id={id} role="radiogroup" aria-label={label} className="grid grid-cols-8 gap-1 rounded-lg border border-line bg-panel p-1.5">
          {ICON_NAMES.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={value === n}
              aria-label={n.replace("-", " ")}
              title={n.replace("-", " ")}
              onClick={() => (onChange(n), setOpen(false))}
              className={`grid aspect-square place-items-center rounded-md text-[16px] transition ${value === n ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-canvas hover:text-ink"}`}
            >
              <Icon name={n} />
            </button>
          ))}
        </div>
      )}
    </Field>
  );
}

/* -------------------------------------------------------------------- color */

/** A color from the theme by default; a custom one is contrast-checked by the renderer. */
export function ColorInput({ label, path, hint, placeholder }: { label: string; path: Path; hint?: string; placeholder?: string }) {
  const { ops } = usePanel();
  return <ColorField label={label} help={hint} value={useAt<string | undefined>(path)} path={path} ops={ops} placeholder={placeholder} />;
}

/* -------------------------------------------------------------- word lists */

/** A short list of plain words (accepted answers, chart labels). */
export function StringList({ label, path, noun, placeholder, min = 0, max, hint }: { label: string; path: Path; noun: string; placeholder?: string; min?: number; max?: number; hint?: ReactNode }) {
  const { ops } = usePanel();
  const items = useAt<string[] | undefined>(path) ?? [];
  return (
    <Field label={label} hint={hint}>
      <ul className="space-y-1.5" aria-label={label}>
        {items.map((v, i) => (
          <li key={i} className="flex gap-1.5">
            <input aria-label={`${noun} ${i + 1}`} className={inputCls} value={v} placeholder={placeholder} onChange={(e) => ops.set([...path, i], e.target.value)} />
            <button type="button" disabled={items.length <= min} aria-label={`Remove ${noun} ${i + 1}`} className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-red-50 hover:text-red-700 disabled:opacity-30" onClick={() => ops.array(path, { remove: i })}>
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" disabled={max !== undefined && items.length >= max} className="flex h-8 items-center gap-1.5 text-[12.5px] font-semibold text-accent disabled:opacity-40" onClick={() => ops.array(path, { insert: "" })}>
        <Plus size={14} /> Add {noun}
      </button>
    </Field>
  );
}

/* --------------------------------------------------------------------- file */

/** A file (audio, video, captions): upload it, or paste a link. Shows the file's name, never a server path. */
export function FileInput({ label, path, accept, placeholder, hint, allowUrl = true }: { label: string; path: Path; accept: string; placeholder?: string; hint?: ReactNode; allowUrl?: boolean }) {
  const { ops } = usePanel();
  const value = useAt<string | undefined>(path);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const id = useId();
  const uploaded = !!value && value.startsWith("/assets/");
  return (
    <Field label={label} hint={hint} htmlFor={uploaded || !allowUrl ? undefined : id}>
      <input ref={ref} type="file" accept={accept} className="hidden" aria-label={`Upload ${label.toLowerCase()}`}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          setError(null);
          try {
            ops.set(path, (await uploadFile(f)).src);
            setName(f.name);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Upload failed.");
          } finally {
            setBusy(false);
          }
        }}
      />
      {uploaded ? (
        <div className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2">
          <FileUp size={15} className="shrink-0 text-accent" />
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{name ?? `Uploaded ${value!.split(".").pop()?.toUpperCase()} file`}</span>
          <button type="button" className="text-[12px] font-semibold text-accent hover:underline" onClick={() => ref.current?.click()}>
            Replace
          </button>
          <button type="button" aria-label={`Remove ${label.toLowerCase()}`} className="grid size-7 place-items-center rounded-md text-ink-3 hover:text-red-700" onClick={() => (ops.set(path, ""), setName(null))}>
            <Trash2 size={13} />
          </button>
        </div>
      ) : (
        <div className="flex gap-1.5">
          {allowUrl && <input id={id} className={inputCls} placeholder={placeholder} value={value ?? ""} onChange={(e) => ops.set(path, e.target.value)} />}
          <button type="button" className={`${allowUrl ? "" : "w-full justify-center"} btn-ghost h-9 shrink-0 border border-line bg-panel px-2.5 text-[12.5px]`} disabled={busy} onClick={() => ref.current?.click()}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />} {busy ? "Uploading…" : "Upload"}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-[12px] text-red-700">
          {error}
        </p>
      )}
    </Field>
  );
}

/* ------------------------------------------------------------------ buttons */

export const SHAPES = [
  { id: "theme" as const, label: "Theme" },
  { id: "square" as const, label: "Square" },
  { id: "rounded" as const, label: "Rounded" },
  { id: "pill" as const, label: "Pill" },
];
