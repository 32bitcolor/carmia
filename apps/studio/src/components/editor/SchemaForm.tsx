"use client";

import { ArrowDown, ArrowUp, ChevronRight, ClipboardPaste, FolderOpen, ImageUp, Images, Loader2, Pipette, Plus, Trash2 } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { LibraryPicker } from "./LibraryPicker";
import { StockPicker } from "./StockPicker";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { freshItem, itemsFromLines, pasteKey } from "@/lib/form-items";
import { keepOriginalImages, setKeepOriginalImages, uploadFile, uploadImage, uploadStoryline } from "@/lib/upload";
import { RegionsField } from "./RegionsField";
import { RichField } from "./RichField";
import { SwatchRow } from "./swatches";

/**
 * A form generated from a block's JSON Schema, so every field of every block
 * (including future ones) is editable without hand-written forms.
 * Recognizes: rich text (by the RichText description), media objects,
 * enums, numbers, booleans, nested objects and arrays.
 */
export interface JsonSchema {
  type?: string | string[];
  description?: string;
  enum?: string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
  /** Regex for strings; "^#[0-9a-fA-F]{6}$" renders a color picker. */
  pattern?: string;
  default?: unknown;
  /** Show only when sibling fields have one of these values (e.g. { kind: ["fill-in"] }). */
  showWhen?: Record<string, unknown[]>;
  /** A custom editor for this field (e.g. "regions": draw boxes on the sibling image). */
  widget?: string;
  /** Lists: the noun on the "Add …" button (default: the field name, singular). */
  addLabel?: string;
  /** The field's label (default: from its name). */
  title?: string;
  /** Labels for an enum's options (default: from the values). */
  enumLabels?: Record<string, string>;
  /** An optional object shown as an "Add …" button until it has a value. */
  collapsed?: boolean;
}

function CollapsedObject({ label, help, onAdd }: { label: string; help?: string; onAdd: () => void }) {
  return (
    <div>
      <button type="button" className="btn-ghost h-8 border border-dashed border-line px-2.5 text-[12.5px]" onClick={onAdd} title={help}>
        + Add {label.toLowerCase()}
      </button>
    </div>
  );
}

export type Path = (string | number)[];
export interface FormOps {
  set: (path: Path, value: unknown) => void;
  array: (path: Path, op: { insert: unknown; at?: number } | { remove: number } | { move: number; to: number }) => void;
}

/** Course-level context some fields need (e.g. lesson pickers). */
/** Scenario references (scene, cast and variable ids) shown as pickers instead of raw ids. */
export interface ScenarioRefs {
  scenes: { id: string; label: string }[];
  characters: { id: string; name: string }[];
  variables: { id: string; name: string }[];
}
/** Custom canvas references: element and variable ids shown as pickers. */
export interface CanvasRefs {
  elements: { id: string; label: string }[];
  variables: { id: string; name: string }[];
}
const FormCtx = createContext<{ lessons: { id: string; title: string }[]; banks: { id: string; title: string }[]; blockType?: string; scenario?: ScenarioRefs; canvas?: CanvasRefs; summarize?: (item: unknown) => string | undefined }>({ lessons: [], banks: [] });

function RefSelect({ label, value, path, ops, options, empty, help }: { label: string; value?: string; path: Path; ops: FormOps; options: { id: string; label: string }[]; empty?: string; help?: string }) {
  return (
    <Field label={label} help={help}>
      <select aria-label={label} className={input} value={value ?? ""} onChange={(e) => ops.set(path, e.target.value || undefined)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {value && !options.some((o) => o.id === value) && <option value={value}>Missing: {value}</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}
const CODE_FIELDS = new Set(["code", "html", "css", "js", "latex"]);

const isRich = (s: JsonSchema) => s.type === "string" && ((s as { "x-cf-rich"?: boolean })["x-cf-rich"] === true || !!s.description?.startsWith("Restricted HTML"));
const isMedia = (s: JsonSchema) => s.type === "object" && !!s.properties?.src && !!s.properties?.focal;
/** Field names whose label reads better spelled out (the UI uses British spelling). */
const LABELS: Record<string, string> = { colors: "Colors", color: "Color", more: "More quotes", sequence: "Items in order", endChoices: "End choices", requireCompletion: "Require completion", requireCorrect: "Require a correct answer" };
const humanize = (k: string) => LABELS[k] ?? k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
/** The noun on a list's "Add …" button, from the list's field name. */
const IRREGULAR: Record<string, string> = { series: "series", more: "quote", sequence: "item", colors: "color", when: "condition", cells: "cell" };
export function singular(name: string): string {
  if (IRREGULAR[name]) return IRREGULAR[name]!;
  const words = humanize(name).toLowerCase();
  if (/ies$/.test(words)) return words.replace(/ies$/, "y");
  if (/(ss|us)$/.test(words)) return words;
  return words.replace(/s$/, "");
}
const hint = (s: JsonSchema) => (s.description && !s.description.startsWith("Restricted HTML") && !s.description.startsWith("Plain text") && !s.description.startsWith("Stable unique") && s.description !== "An image reference" ? s.description : undefined);

function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[12px] font-semibold text-ink-2">{label}</p>
      {children}
      {help && <p className="text-[11.5px] leading-snug text-ink-3">{help}</p>}
    </div>
  );
}

const input = "h-8 w-full rounded-md border border-line bg-white px-2.5 text-[13px] outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15";

/** A summary line for an array item (first text-ish field). */
function summary(v: unknown): string {
  if (typeof v === "string") return v.replace(/<[^>]+>/g, "").trim() || "Empty";
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["title", "label", "name", "term", "text", "prompt", "question", "front"]) if (o[k] !== undefined) return summary(o[k]);
  }
  return "Item";
}

/** An image: upload, stock search, URL, focal point, alt text. `bare` is for decorative backgrounds (no alt text or credit, and a Remove button). */
export function MediaField({ value, path, ops, bare = false }: { value?: Record<string, unknown>; path: Path; ops: FormOps; bare?: boolean }) {
  const v = (value ?? {}) as { src?: string; alt?: string; decorative?: boolean; focal?: { x: number; y: number }; credit?: string };
  const focal = v.focal ?? { x: 0.5, y: 0.5 };
  const [stock, setStock] = useState(false);
  const [library, setLibrary] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [keep, setKeep] = useState(false);
  useEffect(() => setKeep(keepOriginalImages()), []);
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = async (file?: File | null) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const media = await uploadImage(file, keep);
      // New image: keep the alt text if any, reset the focal point.
      ops.set(path, { ...v, ...media, alt: v.alt ?? "", ...(bare && { decorative: true }), focal: { x: 0.5, y: 0.5 } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className={`space-y-2 rounded-lg border p-2.5 transition ${over ? "border-accent bg-accent/[0.04]" : "border-line"}`}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        upload(e.dataTransfer.files[0]);
      }}
      onPaste={(e) => {
        const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
        if (f) (e.preventDefault(), upload(f));
      }}
    >
      <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="hidden" onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ""))} aria-label="Upload image file" />
      <div className="grid grid-cols-3 gap-1.5">
        <button type="button" title="Upload, or drop / paste an image here" className="btn-ghost h-8 border border-dashed border-line px-2 text-[12.5px]" disabled={busy} onClick={() => fileInput.current?.click()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <ImageUp size={14} />} {busy ? "Uploading…" : "Upload"}
        </button>
        <button type="button" title="Search royalty-free images" className="btn-ghost h-8 border border-dashed border-line px-2 text-[12.5px]" onClick={() => setStock(true)}>
          <Images size={14} /> Free images
        </button>
        <button type="button" title="Choose from your image library: uploads, imports and screenshots" className="btn-ghost h-8 border border-dashed border-line px-2 text-[12.5px]" onClick={() => setLibrary(true)}>
          <FolderOpen size={14} /> Library
        </button>
      </div>
      <label className="flex items-center gap-1.5 text-[11.5px] text-ink-3" title="Optimized uploads are resized to 2400 px at most, metadata stripped, and saved as WebP. Keep the original for pixel-exact screenshots and diagrams.">
        <input type="checkbox" checked={keep} onChange={(e) => (setKeep(e.target.checked), setKeepOriginalImages(e.target.checked))} /> Keep the original file (don’t optimize)
      </label>
      <AnimatePresence>
        {library && (
          <LibraryPicker
            onClose={() => setLibrary(false)}
            onPick={(m) => {
              setLibrary(false);
              // The library's alt text when it has one, else what the block had.
              ops.set(path, { ...v, src: m.src, width: m.width || undefined, height: m.height || undefined, alt: m.alt || v.alt || "", credit: undefined, decorative: bare || v.decorative, focal: { x: 0.5, y: 0.5 } });
            }}
          />
        )}
        {stock && (
          <StockPicker
            initialQuery={v.alt ?? ""}
            onClose={() => setStock(false)}
            onPick={(m) => {
              setStock(false);
              ops.set(path, { ...v, ...m, alt: m.alt || v.alt || "", decorative: bare, focal: { x: 0.5, y: 0.5 } });
            }}
          />
        )}
      </AnimatePresence>
      {error && (
        <p role="alert" className="text-[12px] text-red-600">
          {error}
        </p>
      )}
      {v.src ? (
        <button
          type="button"
          title="Click to set the focal point (kept in view when cropped)"
          className="relative block aspect-video w-full overflow-hidden rounded-md bg-canvas"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            ops.set([...path, "focal"], { x: +((e.clientX - r.left) / r.width).toFixed(3), y: +((e.clientY - r.top) / r.height).toFixed(3) });
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={v.src} alt="" className="h-full w-full object-cover" style={{ objectPosition: `${focal.x * 100}% ${focal.y * 100}%` }} />
          <span className="absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.4)]" style={{ left: `${focal.x * 100}%`, top: `${focal.y * 100}%` }} />
        </button>
      ) : null}
      <input className={input} placeholder="Image URL" value={v.src ?? ""} onChange={(e) => (e.target.value ? (v.src ? ops.set([...path, "src"], e.target.value) : ops.set(path, { src: e.target.value, alt: "", decorative: bare, focal: { x: 0.5, y: 0.5 } })) : undefined)} aria-label="Image URL" />
      {bare ? (
        v.src && (
          <button type="button" className="text-[12px] text-ink-3 hover:text-ink" onClick={() => ops.set(path, undefined)}>
            Remove image
          </button>
        )
      ) : (
        <>
      <input className={input} placeholder="Alt text: describe the image" value={v.alt ?? ""} disabled={v.decorative} onChange={(e) => ops.set([...path, "alt"], e.target.value)} aria-label="Alt text" />
      <input className={input} placeholder="Credit (e.g. Photo: Name / Source)" value={v.credit ?? ""} onChange={(e) => ops.set([...path, "credit"], e.target.value || undefined)} aria-label="Image credit" />
      <label className="flex items-center gap-2 text-[12px] text-ink-2">
        <input type="checkbox" checked={!!v.decorative} onChange={(e) => ops.set([...path, "decorative"], e.target.checked)} /> Decorative (hidden from screen readers)
      </label>
        </>
      )}
    </div>
  );
}

/** A URL field with an upload button (video files, caption files). */
function FileUrlField({ value, path, ops, accept, placeholder, label }: { value?: string; path: Path; ops: FormOps; accept: string; placeholder: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        <input aria-label={label} className={input} placeholder={placeholder} value={value ?? ""} onChange={(e) => ops.set(path, e.target.value)} />
        <input ref={ref} type="file" accept={accept} className="hidden" aria-label={`Upload ${label.toLowerCase()}`}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            setError(null);
            try {
              ops.set(path, (await uploadFile(f)).src);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Upload failed.");
            } finally {
              setBusy(false);
            }
          }}
        />
        <button type="button" className="btn-ghost h-8 shrink-0 border border-line px-2 text-[12.5px]" disabled={busy} onClick={() => ref.current?.click()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <ImageUp size={14} />} {busy ? "Uploading…" : "Upload"}
        </button>
      </div>
      {error && <p role="alert" className="text-[12px] text-red-600">{error}</p>}
    </div>
  );
}

function LessonSelect({ value, path, ops }: { value?: string; path: Path; ops: FormOps }) {
  const { lessons } = useContext(FormCtx);
  return (
    <Field label="Lesson">
      <select aria-label="Lesson" className={input} value={value ?? ""} onChange={(e) => ops.set(path, e.target.value || undefined)}>
        <option value="">Choose a lesson…</option>
        {lessons.map((l, i) => (
          <option key={l.id} value={l.id}>
            {i + 1}. {l.title}
          </option>
        ))}
      </select>
    </Field>
  );
}

function CodeField({ label, help, value, path, ops, rows }: { label: string; help?: string; value?: string; path: Path; ops: FormOps; rows: number }) {
  return (
    <Field label={label} help={help}>
      <textarea aria-label={label} spellCheck={false} rows={rows} className="w-full resize-y rounded-md border border-line bg-[#fbfbfc] px-2.5 py-2 font-mono text-[12.5px] leading-relaxed outline-none focus:border-accent focus:ring-2 focus:ring-accent/15" value={value ?? ""} onChange={(e) => ops.set(path, e.target.value)} />
    </Field>
  );
}

function DocumentField({ value, path, ops }: { value?: Record<string, unknown>; path: Path; ops: FormOps }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const name = (value?.name as string) || "";
  return (
    <Field label="File" help="PDF, Word, Excel, PowerPoint, CSV, text or ZIP (up to 60 MB)">
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate rounded-md border border-line bg-white px-2.5 py-1.5 text-[13px] text-ink-2">{name || "No file yet"}</span>
        <input ref={ref} type="file" className="hidden" aria-label="Upload file" accept=".pdf,.docx,.xlsx,.pptx,.doc,.xls,.ppt,.odt,.ods,.odp,.csv,.txt,.md,.zip,.rtf"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            setError(null);
            try {
              const r = (await uploadFile(f)) as { src: string; name?: string; size?: number; type?: string };
              ops.set(path, { src: r.src, name: r.name ?? f.name, size: r.size ?? f.size, type: r.type });
            } catch (err) {
              setError(err instanceof Error ? err.message : "Upload failed.");
            } finally {
              setBusy(false);
            }
          }}
        />
        <button type="button" className="btn-ghost h-8 shrink-0 border border-line px-2 text-[12.5px]" disabled={busy} onClick={() => ref.current?.click()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <ImageUp size={14} />} {busy ? "Uploading…" : name ? "Replace" : "Upload"}
        </button>
      </div>
      {error && <p role="alert" className="text-[12px] text-red-600">{error}</p>}
    </Field>
  );
}

function StorylineField({ value, path, ops }: { value?: Record<string, unknown>; path: Path; ops: FormOps }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const name = (value?.name as string) || "";
  return (
    <Field label="Storyline package" help="Publish from Storyline for Web (or LMS), zip the output folder and upload it here (up to 95 MB). It runs inside the lesson, sandboxed.">
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate rounded-md border border-line bg-white px-2.5 py-1.5 text-[13px] text-ink-2">{name || "No package yet"}</span>
        <input ref={ref} type="file" className="hidden" aria-label="Upload Storyline zip" accept=".zip,application/zip"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            setError(null);
            try {
              const r = await uploadStoryline(f);
              ops.set(path, { src: r.src, name: r.name, size: r.size });
            } catch (err) {
              setError(err instanceof Error ? err.message : "Upload failed.");
            } finally {
              setBusy(false);
            }
          }}
        />
        <button type="button" className="btn-ghost h-8 shrink-0 border border-line px-2 text-[12.5px]" disabled={busy} onClick={() => ref.current?.click()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <ImageUp size={14} />} {busy ? "Uploading…" : name ? "Replace" : "Upload"}
        </button>
      </div>
      {error && <p role="alert" className="text-[12px] text-red-600">{error}</p>}
    </Field>
  );
}

/** Pick lessons (e.g. the lessons a passed pre-test completes). */
function LessonChecklist({ value, path, ops, help }: { value: string[]; path: Path; ops: FormOps; help?: string }) {
  const { lessons } = useContext(FormCtx);
  const on = new Set(value);
  return (
    <Field label="Pre-test: lessons completed by passing" help={help}>
      {lessons.length === 0 ? (
        <p className="text-[12px] text-ink-3">Add other lessons to the course first.</p>
      ) : (
        <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-line bg-white p-2">
          {lessons.map((l) => (
            <li key={l.id}>
              <label className="flex items-center gap-2 text-[13px] text-ink-2">
                <input type="checkbox" checked={on.has(l.id)} onChange={(e) => ops.set(path, e.target.checked ? [...value, l.id] : value.filter((id) => id !== l.id))} />
                <span className="truncate">{l.title}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}

function BankSelect({ value, path, ops }: { value?: string; path: Path; ops: FormOps }) {
  const { banks } = useContext(FormCtx);
  return (
    <Field label="Draw from question bank" help="Shows a random question from the bank instead of the question above">
      <select aria-label="Question bank" className={input} value={value ?? ""} onChange={(e) => ops.set(path, e.target.value || undefined)}>
        <option value="">None: use the question above</option>
        {banks.map((b) => (
          <option key={b.id} value={b.id}>
            {b.title}
          </option>
        ))}
      </select>
    </Field>
  );
}

function ArrayField({ name, schema, value, path, ops }: { name: string; schema: JsonSchema; value: unknown[]; path: Path; ops: FormOps }) {
  const [open, setOpen] = useState<number | null>(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const { summarize } = useContext(FormCtx);
  const itemSchema = schema.items ?? {};
  const atMax = schema.maxItems !== undefined && value.length >= schema.maxItems;
  const atMin = value.length <= (schema.minItems ?? 0);
  return (
    <Field label={`${humanize(name)} (${value.length})`} help={hint(schema)}>
      <ol className="space-y-1.5">
        {value.map((item, i) => (
          <li key={(item as { id?: string })?.id ?? i} className="rounded-lg border border-line bg-white">
            <div className="flex items-center gap-1 px-1.5 py-1">
              <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-1 text-left text-[13px]" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                <ChevronRight size={14} className={`shrink-0 text-ink-3 transition ${open === i ? "rotate-90" : ""}`} />
                <span className="truncate">{summarize?.(item) ?? summary(item)}</span>
              </button>
              <button type="button" aria-label="Move up" disabled={i === 0} className="grid size-6 place-items-center rounded text-ink-3 hover:bg-black/5 disabled:opacity-30" onClick={() => ops.array(path, { move: i, to: i - 1 })}>
                <ArrowUp size={13} />
              </button>
              <button type="button" aria-label="Move down" disabled={i === value.length - 1} className="grid size-6 place-items-center rounded text-ink-3 hover:bg-black/5 disabled:opacity-30" onClick={() => ops.array(path, { move: i, to: i + 1 })}>
                <ArrowDown size={13} />
              </button>
              <button type="button" aria-label="Remove" disabled={atMin} className="grid size-6 place-items-center rounded text-ink-3 hover:bg-red-50 hover:text-red-600 disabled:opacity-30" onClick={() => ops.array(path, { remove: i })}>
                <Trash2 size={13} />
              </button>
            </div>
            {open === i && (
              <div className="space-y-3 border-t border-line p-2.5">
                <Node schema={itemSchema} value={item} path={[...path, i]} ops={ops} />
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="flex items-center gap-1">
        <button type="button" disabled={atMax} className="btn-ghost h-8 flex-1 justify-start px-2 text-[13px] text-ink-3" onClick={() => (ops.array(path, { insert: freshItem(value.at(-1), itemSchema) }), setOpen(value.length))}>
          <Plus size={14} /> Add {schema.addLabel ?? singular(name)}
        </button>
        {pasteKey(itemSchema) && !atMax && (
          <button type="button" className="btn-ghost h-8 px-2 text-[12.5px] text-ink-3" aria-expanded={pasting} onClick={() => setPasting((p) => !p)}>
            <ClipboardPaste size={13} /> Paste list
          </button>
        )}
      </div>
      {pasting && (
        <div className="space-y-1.5 rounded-lg border border-line p-2">
          <textarea
            className={`${input} h-28 py-1.5`}
            aria-label={`Paste ${humanize(name).toLowerCase()}, one per line`}
            placeholder="One per line"
            value={pasted}
            autoFocus
            onChange={(e) => setPasted(e.target.value)}
          />
          <button
            type="button"
            className="btn-primary h-8 px-3 text-[13px]"
            disabled={!pasted.trim()}
            onClick={() => {
              const room = schema.maxItems === undefined ? Infinity : schema.maxItems - value.length;
              const items = itemsFromLines(pasted, value.at(-1), itemSchema).slice(0, room);
              for (const it of items) ops.array(path, { insert: it });
              setPasted("");
              setPasting(false);
            }}
          >
            Add {itemsFromLines(pasted, undefined, itemSchema).length || ""} items
          </button>
        </div>
      )}
    </Field>
  );
}

function Node({ schema, value, path, ops, name, required }: { schema: JsonSchema; value: unknown; path: Path; ops: FormOps; name?: string; required?: boolean }) {
  const { blockType, scenario: sc, canvas: cv } = useContext(FormCtx);
  if (isMedia(schema)) return name ? <Field label={humanize(name)} help={hint(schema)}><MediaField value={value as Record<string, unknown>} path={path} ops={ops} /></Field> : <MediaField value={value as Record<string, unknown>} path={path} ops={ops} />;
  if (name === "file" && schema.type === "object") return <DocumentField value={value as Record<string, unknown> | undefined} path={path} ops={ops} />;
  if (name === "package" && schema.type === "object" && blockType === "storyline") return <StorylineField value={value as Record<string, unknown> | undefined} path={path} ops={ops} />;
  // Optional extras (a question's video or audio) start as an "Add …" button, so forms stay short.
  if (schema.type === "object" && schema.properties && schema.collapsed && name && value === undefined)
    return <CollapsedObject label={schema.title ?? humanize(name)} help={hint(schema)} onAdd={() => ops.set(path, {})} />;
  if (schema.type === "object" && schema.properties) {
    const obj = (value ?? {}) as Record<string, unknown>;
    const visible = (s: JsonSchema) =>
      !s.showWhen || Object.entries(s.showWhen).every(([field, values]) => values.includes(obj[field] ?? schema.properties![field]?.default));
    const body = Object.entries(schema.properties)
      .filter(([k, s]) => k !== "id" && k !== "pos" && visible(s))
      .map(([k, s]) =>
        s.widget === "regions" ? (
          <RegionsField key={k} image={obj.image as { src?: string; alt?: string } | undefined} value={(obj[k] as never[]) ?? []} path={[...path, k]} ops={ops} max={s.maxItems ?? 12} />
        ) : (
          <Node key={k} name={k} schema={s} value={(value as Record<string, unknown> | undefined)?.[k]} path={[...path, k]} ops={ops} required={schema.required?.includes(k)} />
        ),
      );
    return name ? (
      <fieldset className="space-y-3 rounded-lg border border-dashed border-line p-2.5">
        <legend className="px-1 text-[12px] font-semibold text-ink-2">{schema.title ?? humanize(name)}</legend>
        {body}
        {schema.collapsed && (
          <button type="button" className="text-[12px] font-medium text-ink-3 underline-offset-2 hover:text-ink hover:underline" onClick={() => ops.set(path, undefined)}>
            Remove {(schema.title ?? humanize(name)).toLowerCase()}
          </button>
        )}
      </fieldset>
    ) : (
      <>{body}</>
    );
  }
  if (schema.type === "array" && name === "skipLessons") return <LessonChecklist value={(value as string[]) ?? []} path={path} ops={ops} help={hint(schema)} />;
  if (schema.type === "array") return <ArrayField name={name ?? "items"} schema={schema} value={(value as unknown[]) ?? []} path={path} ops={ops} />;
  const label = schema.title ?? humanize(name ?? "");
  if (isRich(schema))
    return (
      <Field label={label} help={hint(schema)}>
        <RichField compact label={label} html={(value as string) ?? ""} onChange={(h) => ops.set(path, h || undefined)} className="rounded-md border border-line bg-white px-2.5 py-1.5 text-[13px] focus-within:border-accent" />
      </Field>
    );
  if (schema.enum)
    return (
      <Field label={label} help={hint(schema)}>
        <select aria-label={label} className={input} value={(value as string) ?? (schema.default as string) ?? ""} onChange={(e) => ops.set(path, e.target.value || undefined)}>
          {/* An optional choice with no default can be left unset (e.g. a state that keeps the normal surface). */}
          {schema.default === undefined && !required && <option value="">Not set</option>}
          {schema.enum.map((o) => (
            <option key={o} value={o}>
              {schema.enumLabels?.[o] ?? humanize(o)}
            </option>
          ))}
        </select>
      </Field>
    );
  if (schema.type === "boolean")
    return (
      <label className="flex items-start gap-2 text-[13px] text-ink-2">
        <input type="checkbox" className="mt-0.5" checked={(value as boolean) ?? (schema.default as boolean) ?? false} onChange={(e) => ops.set(path, e.target.checked)} />
        <span>
          {label}
          {hint(schema) && <span className="block text-[11.5px] text-ink-3">{hint(schema)}</span>}
        </span>
      </label>
    );
  if (schema.type === "number" || schema.type === "integer")
    return (
      <Field label={label} help={hint(schema)}>
        <input type="number" aria-label={label} className={input} value={(value as number) ?? ""} min={schema.minimum} max={schema.maximum} step={schema.type === "integer" ? 1 : "any"} onChange={(e) => e.target.value !== "" && ops.set(path, Number(e.target.value))} />
      </Field>
    );
  if (cv && schema.type === "string" && !schema.enum) {
    if (name === "element") return <RefSelect label="Element" value={value as string | undefined} path={path} ops={ops} options={cv.elements} empty="Choose an element…" />;
    if (name === "target") return <RefSelect label="Element" value={value as string | undefined} path={path} ops={ops} options={cv.elements} empty="Choose an element…" />;
    if (name === "variableId") return <RefSelect label="Variable" value={value as string | undefined} path={path} ops={ops} options={cv.variables.map((x) => ({ id: x.id, label: x.name }))} empty="Choose a variable…" />;
  }
  if (sc && schema.type === "string" && !schema.enum) {
    const inChoice = path.includes("choices");
    const inRoute = path.includes("routes");
    if (name === "next")
      return (
        <RefSelect
          label={inChoice ? "Leads to" : inRoute ? "Then go to" : "Otherwise go to"}
          value={value as string | undefined}
          path={path}
          ops={ops}
          options={[...sc.scenes.map((x) => ({ id: x.id, label: x.label })), ...(inChoice ? [{ id: "end", label: "The end (first ending)" }] : [])]}
          empty={inChoice || inRoute ? undefined : "No fallback (an ending)"}
        />
      );
    if (name === "start") return <RefSelect label="First scene" value={value as string | undefined} path={path} ops={ops} options={sc.scenes.map((x) => ({ id: x.id, label: x.label }))} empty="The first scene in the list" />;
    if (name === "characterId") return <RefSelect label="Character" value={value as string | undefined} path={path} ops={ops} options={sc.characters.map((x) => ({ id: x.id, label: x.name }))} empty="Nobody from the cast" />;
    if (name === "variableId") return <RefSelect label="Variable" value={value as string | undefined} path={path} ops={ops} options={sc.variables.map((x) => ({ id: x.id, label: x.name }))} />;
  }
  if (name === "lessonId") return <LessonSelect value={value as string | undefined} path={path} ops={ops} />;
  if (name === "bankId") return <BankSelect value={value as string | undefined} path={path} ops={ops} />;
  if (name && CODE_FIELDS.has(name) && schema.type === "string") return <CodeField label={label} help={hint(schema)} value={value as string} path={path} ops={ops} rows={name === "latex" ? 3 : 8} />;
  if (name === "src" && schema.type === "string" && path.length === 2) {
    if (blockType === "audio")
      return (
        <Field label="Audio file" help={hint(schema)}>
          <FileUrlField value={value as string} path={path} ops={ops} label="Audio file" accept=".mp3,.m4a,.aac,.ogg,.oga,.wav,.weba,audio/*" placeholder="Upload an MP3, M4A, OGG or WAV" />
        </Field>
      );
  }
  // Canvas audio / video elements.
  if ((name === "audio" || name === "video" || name === "captionsSrc") && schema.type === "string" && path.includes("elements")) {
    const kind = name === "audio" ? { label: "Audio file", accept: ".mp3,.m4a,.aac,.ogg,.oga,.wav,.weba,audio/*", placeholder: "Upload an MP3, M4A, OGG or WAV" } : name === "video" ? { label: "Video file", accept: "video/mp4,video/webm", placeholder: "Upload an MP4 or WebM" } : { label: "Captions", accept: ".vtt,text/vtt", placeholder: "Upload a WebVTT file" };
    return (
      <Field label={kind.label} help={hint(schema)}>
        <FileUrlField value={value as string} path={path} ops={ops} label={kind.label} accept={kind.accept} placeholder={kind.placeholder} />
      </Field>
    );
  }
  if (name === "src" && schema.type === "string" && path.includes("narration"))
    return (
      <Field label="Audio file" help={hint(schema)}>
        <FileUrlField value={value as string} path={path} ops={ops} label="Audio file" accept=".mp3,.m4a,.aac,.ogg,.oga,.wav,.weba,audio/*" placeholder="Upload an MP3, M4A, OGG or WAV" />
      </Field>
    );
  if (name === "src" && schema.type === "string") {
    const captions = path.includes("captions");
    return (
      <Field label={captions ? "Caption file" : "Video"} help={hint(schema)}>
        <FileUrlField
          value={value as string}
          path={path}
          ops={ops}
          label={captions ? "Caption file" : "Video"}
          accept={captions ? ".vtt,text/vtt" : "video/mp4,video/webm"}
          placeholder={captions ? "/assets/….vtt" : "YouTube/Vimeo link, or upload an MP4/WebM"}
        />
      </Field>
    );
  }
  if (schema.type === "string" && schema.pattern === "^#[0-9a-fA-F]{6}$") return <ColorField label={label} help={hint(schema)} value={value as string | undefined} path={path} ops={ops} />;
  return (
    <Field label={label} help={hint(schema)}>
      <input aria-label={label} className={input} value={(value as string) ?? ""} onChange={(e) => ops.set(path, e.target.value === "" && !schema.default ? undefined : e.target.value)} />
    </Field>
  );
}

/** A #rrggbb color: swatch picker plus a typed value; clearing it falls back to the theme. */
export function ColorField({ label, help, value, path, ops, placeholder = "Theme color" }: { label: string; help?: string; value?: string; path: Path; ops: FormOps; placeholder?: string }) {
  // An item in a color list is removed with the list's delete button, so it can't be cleared to nothing.
  const inList = typeof path[path.length - 1] === "number";
  const [draft, setDraft] = useState(value ?? "");
  useEffect(() => setDraft(value ?? ""), [value]);
  // The EyeDropper API (Chromium): checked after mount so server and client markup match.
  const [canPick, setCanPick] = useState(false);
  useEffect(() => setCanPick("EyeDropper" in window), []);
  return (
    <Field label={label} help={help}>
      <div className="flex items-center gap-2">
        <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-md border border-line" style={{ background: value ?? "repeating-conic-gradient(#e5e7eb 0 25%, #fff 0 50%) 0 0 / 10px 10px" }}>
          <input type="color" aria-label={`${label} picker`} className="absolute inset-0 cursor-pointer opacity-0" value={value ?? "#888888"} onChange={(e) => ops.set(path, e.target.value)} />
        </span>
        {canPick && (
          <button
            type="button"
            className="grid size-8 shrink-0 place-items-center rounded-md border border-line text-ink-3 hover:bg-black/5"
            aria-label={`Pick ${label.toLowerCase()} from the screen`}
            title="Eyedropper"
            onClick={async () => {
              try {
                const r = await new (globalThis as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper().open();
                if (/^#[0-9a-f]{6}$/i.test(r.sRGBHex)) ops.set(path, r.sRGBHex.toLowerCase());
              } catch {
                /* canceled */
              }
            }}
          >
            <Pipette size={14} />
          </button>
        )}
        <input
          aria-label={label}
          className={input}
          placeholder={placeholder}
          value={draft}
          onChange={(e) => {
            const v = e.target.value.trim();
            setDraft(v);
            if (v === "") {
              if (!inList) ops.set(path, undefined);
            } else if (/^#[0-9a-fA-F]{6}$/.test(v)) ops.set(path, v.toLowerCase());
          }}
        />
        {value && !inList && (
          <button type="button" className="shrink-0 text-[12px] text-ink-3 hover:text-ink" onClick={() => ops.set(path, undefined)}>
            Clear
          </button>
        )}
      </div>
      <SwatchRow value={value} label={label} onPick={(hex) => ops.set(path, hex)} />
    </Field>
  );
}

export function SchemaForm({
  schema, value, path, ops, lessons = [], banks = [], blockType, scenario, canvas, summarize,
}: { schema: JsonSchema; value: unknown; path: Path; ops: FormOps; lessons?: { id: string; title: string }[]; banks?: { id: string; title: string }[]; blockType?: string; scenario?: ScenarioRefs; canvas?: CanvasRefs; summarize?: (item: unknown) => string | undefined }) {
  return (
    <FormCtx.Provider value={{ lessons, banks, blockType, scenario, canvas, summarize }}>
      <div className="space-y-4">
        <Node schema={schema} value={value} path={path} ops={ops} />
      </div>
    </FormCtx.Provider>
  );
}
