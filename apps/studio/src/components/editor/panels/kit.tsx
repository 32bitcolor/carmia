"use client";

/**
 * The building blocks of every block's settings panel. Panels are written per block (what that block
 * is for, in its own words, showing only what its current layout uses), but always from these parts,
 * so every panel looks and behaves the same way.
 */
import { BLOCK_SCHEMAS, type Block } from "@carmia/schema";
import { ChevronDown, ClipboardPaste, Copy, FolderOpen, GripVertical, ImageUp, Images, Loader2, MoreHorizontal, Plus, RefreshCw, Trash2, ArrowUp, ArrowDown, X } from "lucide-react";
import { AnimatePresence, Reorder, useDragControls } from "motion/react";
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { itemsFromLines, pasteKey } from "@/lib/form-items";
import { keepOriginalImages, setKeepOriginalImages, uploadImage } from "@/lib/upload";
import { LibraryPicker } from "../LibraryPicker";
import { RichField } from "../RichField";
import { SchemaForm, type FormOps, type JsonSchema, type Path } from "../SchemaForm";
import { StockPicker } from "../StockPicker";

/* ------------------------------------------------------------------ context */

export interface PanelEnv {
  block: Block;
  ops: FormOps;
  lessons: { id: string; title: string }[];
  banks: { id: string; title: string }[];
  courseId?: string;
}
const Env = createContext<PanelEnv | null>(null);
export const PanelProvider = Env.Provider;
export function usePanel() {
  const env = useContext(Env);
  if (!env) throw new Error("usePanel outside a block panel");
  return env;
}
/** Read and write one content field: `const [v, set] = useField<string>("heading")`. */
export function useField<T>(...key: Path): [T, (v: T | undefined) => void] {
  const { block, ops } = usePanel();
  let v: unknown = block.content;
  for (const k of key) v = (v as Record<string | number, unknown> | undefined)?.[k];
  return [v as T, (next) => ops.set(["content", ...key], next)];
}

/* ------------------------------------------------------------------- layout */

/** A titled group of fields. Panels are a stack of these. */
export function Section({ title, count, children, action }: { title?: string; count?: number; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="space-y-3.5 border-b border-line px-4 py-4 last:border-b-0">
      {(title || action) && (
        <div className="flex items-center justify-between gap-2">
          {title && (
            <h3 className="text-[11px] font-bold tracking-[0.08em] text-ink-3 uppercase">
              {title}
              {count !== undefined && <span className="ml-1.5 rounded-full bg-canvas px-1.5 py-0.5 text-[10.5px] tracking-normal text-ink-2">{count}</span>}
            </h3>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({ label, hint, htmlFor, children, trailing }: { label: string; hint?: ReactNode; htmlFor?: string; children: ReactNode; trailing?: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-[12.5px] font-semibold text-ink-2">
            {label}
          </label>
        ) : (
          <p className="text-[12.5px] font-semibold text-ink-2">{label}</p>
        )}
        {trailing}
      </div>
      {children}
      {hint && <p className="text-[11.5px] leading-snug text-ink-3">{hint}</p>}
    </div>
  );
}

/** Less-used options, folded away until asked for. */
export function More({ label = "More options", children }: { label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      <button type="button" className="flex items-center gap-1 text-[12.5px] font-semibold text-ink-3 hover:text-ink" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <ChevronDown size={14} className={`transition ${open ? "" : "-rotate-90"}`} /> {label}
      </button>
      {open && (
        <div id={id} className="mt-3 space-y-3.5">
          {children}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- inputs */

export const inputCls = "h-9 w-full rounded-lg border border-line bg-white px-3 text-[13.5px] outline-none transition placeholder:text-ink-3 focus:border-accent focus:ring-2 focus:ring-accent/15";

export function TextInput({ label, value, onChange, placeholder, hint, maxLength }: { label: string; value?: string; onChange: (v: string | undefined) => void; placeholder?: string; hint?: ReactNode; maxLength?: number }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <input id={id} className={inputCls} value={value ?? ""} placeholder={placeholder} maxLength={maxLength} onChange={(e) => onChange(e.target.value || undefined)} />
    </Field>
  );
}

export function RichInput({ label, value, onChange, placeholder, hint }: { label: string; value?: string; onChange: (v: string | undefined) => void; placeholder?: string; hint?: ReactNode }) {
  return (
    <Field label={label} hint={hint}>
      <RichField compact label={label} html={value ?? ""} placeholder={placeholder} onChange={(h) => onChange(h || undefined)} className="min-h-[72px] rounded-lg border border-line bg-white px-3 py-2 text-[13.5px] focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15" />
    </Field>
  );
}

export interface Choice<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
}
/** Two to four mutually exclusive choices, side by side. */
export function Seg<T extends string>({ label, value, options, onChange, hint, iconOnly = false }: { label: string; value: T; options: Choice<T>[]; onChange: (v: T) => void; hint?: ReactNode; iconOnly?: boolean }) {
  return (
    <Field label={label} hint={hint}>
      <div role="radiogroup" aria-label={label} className="grid gap-0.5 rounded-lg bg-canvas p-0.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            aria-label={iconOnly ? o.label : undefined}
            title={iconOnly ? o.label : undefined}
            onClick={() => onChange(o.id)}
            className={`flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-md px-1.5 text-[12.5px] font-semibold transition ${value === o.id ? "bg-white text-ink shadow-sm ring-1 ring-black/5" : "text-ink-3 hover:text-ink"}`}
          >
            {o.icon}
            {!iconOnly && <span className="truncate">{o.label}</span>}
          </button>
        ))}
      </div>
    </Field>
  );
}

export function Switch({ label, hint, on, onChange, disabled }: { label: string; hint?: ReactNode; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className={`flex items-start justify-between gap-3 ${disabled ? "opacity-50" : ""}`}>
      <div className="min-w-0">
        <label htmlFor={id} className="text-[13px] font-semibold text-ink">
          {label}
        </label>
        {hint && <p className="mt-0.5 text-[11.5px] leading-snug text-ink-3">{hint}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition ${on ? "bg-accent" : "bg-black/20"}`}
      >
        <span className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform ${on ? "translate-x-4" : ""}`} />
      </button>
    </div>
  );
}

export function Slider({ label, value, min, max, step, onChange, format, hint }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format: (v: number) => string; hint?: ReactNode }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id} trailing={<span className="text-[12px] tabular-nums text-ink-3">{format(value)}</span>}>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--color-accent)]" />
    </Field>
  );
}

export function TextArea({ label, value, onChange, placeholder, hint, rows = 3, mono = false }: { label: string; value?: string; onChange: (v: string | undefined) => void; placeholder?: string; hint?: ReactNode; rows?: number; mono?: boolean }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <textarea id={id} rows={rows} spellCheck={!mono} className={`${inputCls} h-auto resize-y py-2 leading-snug ${mono ? "font-mono text-[12.5px]" : ""}`} value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value || undefined)} />
    </Field>
  );
}

export function NumberInput({ label, value, onChange, min, max, step = 1, hint, suffix }: { label: string; value?: number; onChange: (v: number | undefined) => void; min?: number; max?: number; step?: number; hint?: ReactNode; suffix?: string }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <div className="relative">
        <input id={id} type="number" inputMode="decimal" className={`${inputCls} ${suffix ? "pr-12" : ""}`} value={value ?? ""} min={min} max={max} step={step} onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} />
        {suffix && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[12px] text-ink-3">{suffix}</span>}
      </div>
    </Field>
  );
}

export function Select<T extends string>({ label, value, options, onChange, hint, empty }: { label: string; value?: T; options: { id: T; label: string }[]; onChange: (v: T | undefined) => void; hint?: ReactNode; empty?: string }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <select id={id} className={inputCls} value={value ?? ""} onChange={(e) => onChange((e.target.value || undefined) as T | undefined)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

/**
 * Any field this kit has no purpose-built control for (a lesson link, narration, a document) is
 * drawn by the schema form, so nothing a block can do is ever missing from its panel.
 */
export function Auto({ field, label }: { field: string; label?: string }) {
  const { block, ops, lessons, banks } = usePanel();
  const schema = useMemo(() => {
    const full = z.toJSONSchema(BLOCK_SCHEMAS[block.type].shape.content, { io: "input", unrepresentable: "any" }) as JsonSchema;
    const one = full.properties?.[field];
    return { type: "object", properties: one ? { [field]: label ? { ...one, title: label } : one } : {} } as JsonSchema;
  }, [block.type, field, label]);
  return <SchemaForm schema={schema} value={block.content} path={["content"]} ops={ops} lessons={lessons} banks={banks} blockType={block.type} scenario={scenarioRefs(block)} />;
}

function scenarioRefs(block: Block) {
  if (block.type !== "scenario") return undefined;
  const c = block.content;
  return {
    scenes: c.scenes.map((x, i) => ({ id: x.id, label: `${i + 1}. ${x.label?.trim() || `Scene ${i + 1}`}` })),
    characters: c.characters.map((x) => ({ id: x.id, name: x.name })),
    variables: c.variables.map((x) => ({ id: x.id, name: x.name })),
  };
}

/** Like Auto, for a field nested inside content (e.g. ["items", 2, "front", "narration"]). */
export function AutoAt({ at, label }: { at: Path; label?: string }) {
  const { block, ops, lessons, banks } = usePanel();
  const schema = useMemo(() => {
    let node = z.toJSONSchema(BLOCK_SCHEMAS[block.type].shape.content, { io: "input", unrepresentable: "any" }) as JsonSchema | undefined;
    for (const k of at.slice(0, -1)) node = typeof k === "number" ? node?.items : node?.properties?.[k];
    const key = at.at(-1) as string;
    const one = node?.properties?.[key];
    return { type: "object", properties: one ? { [key]: label ? { ...one, title: label } : one } : {} } as JsonSchema;
  }, [block.type, at.join("/"), label]); // eslint-disable-line react-hooks/exhaustive-deps
  let parent: unknown = block.content;
  for (const k of at.slice(0, -1)) parent = (parent as Record<string | number, unknown> | undefined)?.[k];
  return <SchemaForm schema={schema} value={parent ?? {}} path={["content", ...at.slice(0, -1)]} ops={ops} lessons={lessons} banks={banks} blockType={block.type} scenario={scenarioRefs(block)} />;
}

/** The JSON schema of the content field at `rel` (numbers step into array items). */
function schemaAt(type: Block["type"], rel: Path): JsonSchema | undefined {
  let node = z.toJSONSchema(BLOCK_SCHEMAS[type].shape.content, { io: "input", unrepresentable: "any" }) as JsonSchema | undefined;
  for (const k of rel) node = typeof k === "number" ? node?.items : node?.properties?.[k];
  return node;
}

/* -------------------------------------------------------------------- image */

interface MediaValue {
  src?: string;
  alt?: string;
  decorative?: boolean;
  focal?: { x: number; y: number };
  credit?: string;
  width?: number;
  height?: number;
}

/**
 * An image: drop, paste, upload, free photos or the library; the picture itself sets the focus point;
 * then alt text (or decorative). File paths never show.
 */
export function ImagePicker({ label = "Image", path, optional = false, aspect = "16 / 9", hint, decorativeOnly = false }: { label?: string; path: Path; optional?: boolean; aspect?: string; hint?: ReactNode; decorativeOnly?: boolean }) {
  const { block, ops } = usePanel();
  let raw: unknown = block;
  for (const k of path) raw = (raw as Record<string | number, unknown> | undefined)?.[k];
  const v = (raw ?? {}) as MediaValue;
  const focal = v.focal ?? { x: 0.5, y: 0.5 };
  const [picker, setPicker] = useState<null | "stock" | "library">(null);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [keep, setKeep] = useState(false);
  useEffect(() => setKeep(keepOriginalImages()), []);
  const file = useRef<HTMLInputElement>(null);
  const altId = useId();
  const put = (m: MediaValue) => ops.set(path, { ...v, ...m, alt: m.alt || v.alt || "", decorative: decorativeOnly || (m.decorative ?? v.decorative ?? false), focal: { x: 0.5, y: 0.5 }, credit: m.credit });
  const upload = async (f?: File | null) => {
    if (!f) return;
    setBusy(true);
    setError(null);
    try {
      put(await uploadImage(f, keep));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  };
  const sources = (
    <>
      <button type="button" className="btn-ghost h-8 justify-start gap-2 px-2.5 text-[13px]" onClick={() => (setMenu(false), file.current?.click())}>
        <ImageUp size={15} /> Upload
      </button>
      <button type="button" className="btn-ghost h-8 justify-start gap-2 px-2.5 text-[13px]" onClick={() => (setMenu(false), setPicker("stock"))}>
        <Images size={15} /> Free photos
      </button>
      <button type="button" className="btn-ghost h-8 justify-start gap-2 px-2.5 text-[13px]" onClick={() => (setMenu(false), setPicker("library"))}>
        <FolderOpen size={15} /> Your library
      </button>
    </>
  );
  return (
    <Field label={label} hint={hint}>
      <div
        className={`rounded-xl transition ${over ? "ring-2 ring-accent" : ""}`}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => (e.preventDefault(), setOver(false), upload(e.dataTransfer.files[0]))}
        onPaste={(e) => {
          const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
          if (f) (e.preventDefault(), upload(f));
        }}
      >
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="hidden" aria-label={`Upload ${label.toLowerCase()}`} onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ""))} />
        {v.src ? (
          <div className="group relative overflow-hidden rounded-xl bg-canvas ring-1 ring-line" style={{ aspectRatio: aspect }}>
            <button
              type="button"
              className="absolute inset-0 cursor-crosshair"
              aria-label="Set the focus point: the part kept in view when the picture is cropped"
              title="Click the part of the picture that must stay in view"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                ops.set([...path, "focal"], { x: +((e.clientX - r.left) / r.width).toFixed(3), y: +((e.clientY - r.top) / r.height).toFixed(3) });
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={v.src} alt="" className="h-full w-full object-cover" style={{ objectPosition: `${focal.x * 100}% ${focal.y * 100}%` }} />
              <span className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-white/20 shadow-[0_0_0_1px_rgb(0_0_0/0.35),0_2px_6px_rgb(0_0_0/0.3)]" style={{ left: `${focal.x * 100}%`, top: `${focal.y * 100}%` }} />
            </button>
            <div className="absolute top-2 right-2 flex gap-1 opacity-100 transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
              <div className="relative" onKeyDown={(e) => e.key === "Escape" && menu && (e.stopPropagation(), setMenu(false))}>
                <button type="button" className="inline-flex h-7 items-center gap-1 rounded-md bg-white/95 px-2 text-[12px] font-semibold text-ink shadow-sm ring-1 ring-black/10 hover:bg-white" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Replace
                </button>
                {menu && (
                  <>
                    <div className="fixed inset-0 z-10" aria-hidden onClick={() => setMenu(false)} />
                    <div role="menu" className="absolute top-8 right-0 z-20 grid w-44 rounded-lg border border-line bg-white p-1 shadow-lg">
                      {sources}
                    </div>
                  </>
                )}
              </div>
              {optional && (
                <button type="button" className="grid size-7 place-items-center rounded-md bg-white/95 text-ink shadow-sm ring-1 ring-black/10 hover:bg-white hover:text-red-700" aria-label={`Remove ${label.toLowerCase()}`} onClick={() => ops.set(path, undefined)}>
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>
        ) : optional ? (
          <div className="relative" onKeyDown={(e) => e.key === "Escape" && menu && (e.stopPropagation(), setMenu(false))}>
            <button type="button" className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line text-[13px] font-semibold text-ink-2 transition hover:border-accent hover:text-accent" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <ImageUp size={15} />} Add a picture
            </button>
            {menu && (
              <>
                <div className="fixed inset-0 z-10" aria-hidden onClick={() => setMenu(false)} />
                <div role="menu" className="absolute top-11 left-1/2 z-20 grid w-44 -translate-x-1/2 rounded-lg border border-line bg-white p-1 shadow-lg">
                  {sources}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="grid place-items-center gap-2.5 rounded-xl border border-dashed border-line bg-canvas/60 px-3 py-5 text-center" style={{ aspectRatio: aspect }}>
            {busy ? (
              <Loader2 size={20} className="animate-spin text-ink-3" />
            ) : (
              <>
                <p className="text-[12.5px] text-ink-3">Drop or paste a picture, or</p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  <button type="button" className="btn-primary h-8 px-2.5 text-[12.5px]" onClick={() => file.current?.click()}>
                    <ImageUp size={14} /> Upload
                  </button>
                  <button type="button" className="btn-ghost h-8 border border-line bg-white px-2 text-[12.5px]" onClick={() => setPicker("stock")} title="Free photos">
                    <Images size={14} /> Photos
                  </button>
                  <button type="button" className="btn-ghost h-8 border border-line bg-white px-2 text-[12.5px]" onClick={() => setPicker("library")} title="Your image library">
                    <FolderOpen size={14} /> Library
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-[12px] text-red-700">
          {error}
        </p>
      )}
      {v.src && !decorativeOnly && (
        <div className="space-y-2 pt-1">
          {!v.decorative && (
            <div className="space-y-1">
              <label htmlFor={altId} className="text-[12px] font-semibold text-ink-2">
                Alt text
              </label>
              <textarea
                id={altId}
                rows={2}
                className={`${inputCls} h-auto resize-none py-2 leading-snug ${!v.alt?.trim() ? "border-amber-400" : ""}`}
                placeholder="What the picture shows, for people who can't see it"
                value={v.alt ?? ""}
                onChange={(e) => ops.set([...path, "alt"], e.target.value)}
              />
            </div>
          )}
          <Switch label="Decorative only" hint="Screen readers skip it: for pictures that add nothing to the words." on={!!v.decorative} onChange={(d) => ops.set([...path, "decorative"], d)} />
          <More label="Credit and file">
            <TextInput label="Credit" value={v.credit} placeholder="Photo: Name / Source" onChange={(c) => ops.set([...path, "credit"], c)} />
            <label className="flex items-center gap-2 text-[12.5px] text-ink-2" title="Uploads are normally resized to 2400 px and saved as WebP. Keep the original for pixel-exact screenshots and diagrams.">
              <input type="checkbox" className="accent-[var(--color-accent)]" checked={keep} onChange={(e) => (setKeep(e.target.checked), setKeepOriginalImages(e.target.checked))} />
              Upload at full quality (no resizing)
            </label>
          </More>
        </div>
      )}
      <AnimatePresence>
        {picker === "library" && <LibraryPicker onClose={() => setPicker(null)} onPick={(m) => (setPicker(null), put({ src: m.src, width: m.width || undefined, height: m.height || undefined, alt: m.alt }))} />}
        {picker === "stock" && <StockPicker initialQuery={v.alt ?? ""} onClose={() => setPicker(null)} onPick={(m) => (setPicker(null), put(m))} />}
      </AnimatePresence>
    </Field>
  );
}

/* -------------------------------------------------------------------- lists */

interface ItemRowInfo {
  title: string;
  subtitle?: string;
  thumb?: string;
}

/**
 * The items of a block (cards, steps, tabs…): each a row with its picture and words, dragged to
 * reorder (or moved from its menu), opened in place to edit.
 */
export function ItemList<T extends { id: string }>({
  label, field, at, noun, make, describe, children, accessory, min: minProp, max: maxProp,
}: {
  /** For screen readers: the list's name (the section title shows it on screen). */
  label: string;
  /** The content field holding the items, or `at`: a path inside content (["questions", 2, "choices"]). */
  field?: string;
  at?: Path;
  noun: string;
  make: (prev?: T) => T;
  describe: (item: T, i: number) => ItemRowInfo;
  children: (item: T, i: number, path: Path) => ReactNode;
  /** A control on the row itself (a choice's "correct" tick). */
  accessory?: (item: T, i: number, path: Path) => ReactNode;
  min?: number;
  max?: number;
}) {
  const { block, ops } = usePanel();
  const rel: Path = at ?? [field!];
  let raw: unknown = block.content;
  for (const k of rel) raw = (raw as Record<string | number, unknown> | undefined)?.[k];
  const items = (raw ?? []) as T[];
  const path: Path = ["content", ...rel];
  const [open, setOpen] = useState<string | null>(null);
  const [order, setOrder] = useState(items.map((x) => x.id));
  const dragging = useRef(false);
  const key = items.map((x) => x.id).join();
  useEffect(() => {
    if (!dragging.current) setOrder(items.map((x) => x.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const byId = new Map(items.map((x, i) => [x.id, { item: x, i }]));
  const commit = () => {
    dragging.current = false;
    // Apply the dropped order as moves, one item at a time.
    const now = items.map((x) => x.id);
    order.forEach((id, to) => {
      const from = now.indexOf(id);
      if (from !== to && from >= 0) {
        ops.array(path, { move: from, to });
        now.splice(to, 0, now.splice(from, 1)[0]!);
      }
    });
  };
  // Limits come from the block's schema unless the panel is stricter.
  const listSchema = useMemo(() => schemaAt(block.type, rel), [block.type, rel.join("/")]); // eslint-disable-line react-hooks/exhaustive-deps
  const min = Math.max(minProp ?? 0, (listSchema as { minItems?: number } | undefined)?.minItems ?? 0);
  const max = maxProp ?? (listSchema as { maxItems?: number } | undefined)?.maxItems;
  const atMax = max !== undefined && items.length >= max;
  // Lists of words (steps, cards, items…) also take a pasted list, one per line.
  const itemSchema = listSchema?.items;
  const canPaste = !!itemSchema && !!pasteKey(itemSchema as never);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const fromLines = (t: string) => (itemSchema ? (itemsFromLines(t, items.at(-1), itemSchema as never) as T[]) : []);
  return (
    <div className="space-y-2">
      <Reorder.Group axis="y" values={order} aria-label={label} onReorder={(o) => ((dragging.current = true), setOrder(o))} className="space-y-1.5">
        {order.map((id) => {
          const e = byId.get(id);
          if (!e) return null;
          return (
            <Row
              key={id}
              id={id}
              info={describe(e.item, e.i)}
              index={e.i}
              count={items.length}
              noun={noun}
              open={open === id}
              canRemove={items.length > min}
              canAdd={!atMax}
              onToggle={() => setOpen(open === id ? null : id)}
              onDragEnd={commit}
              onMove={(to) => ops.array(path, { move: e.i, to })}
              onDuplicate={() => {
                const copy = freshIds(e.item);
                ops.array(path, { insert: copy, at: e.i + 1 });
                setOpen(copy.id);
              }}
              onRemove={() => ops.array(path, { remove: e.i })}
              accessory={accessory?.(e.item, e.i, [...path, e.i])}
            >
              {children(e.item, e.i, [...path, e.i])}
            </Row>
          );
        })}
      </Reorder.Group>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={atMax}
          className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-dashed border-line text-[13px] font-semibold text-ink-2 transition hover:border-accent hover:text-accent disabled:opacity-40"
          onClick={() => {
            const next = make(items.at(-1));
            ops.array(path, { insert: next });
            setOpen(next.id);
          }}
        >
          <Plus size={15} /> Add {noun}
        </button>
        {canPaste && !atMax && (
          <button type="button" className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold text-ink-3 hover:bg-black/5 hover:text-ink" aria-expanded={pasting} onClick={() => setPasting((p) => !p)}>
            <ClipboardPaste size={14} /> Paste list
          </button>
        )}
      </div>
      {pasting && (
        <div className="space-y-2 rounded-xl border border-line bg-white p-2.5">
          <textarea
            className={`${inputCls} h-28 resize-y py-2 leading-snug`}
            aria-label={`Paste ${label.toLowerCase()}, one per line`}
            placeholder="One per line. Bullets and numbers are removed."
            value={pasted}
            autoFocus
            onChange={(e) => setPasted(e.target.value)}
          />
          <div className="flex justify-end gap-1.5">
            <button type="button" className="btn-ghost h-8 px-2.5 text-[12.5px]" onClick={() => (setPasting(false), setPasted(""))}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary h-8 px-3 text-[12.5px]"
              disabled={!pasted.trim()}
              onClick={() => {
                const room = max === undefined ? Infinity : max - items.length;
                for (const it of fromLines(pasted).slice(0, room)) ops.array(path, { insert: it });
                setPasted("");
                setPasting(false);
              }}
            >
              Add {fromLines(pasted).length || ""} {noun === "item" ? "items" : `${noun}s`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ id, info, index, count, noun, open, canRemove, canAdd, onToggle, onDragEnd, onMove, onDuplicate, onRemove, accessory, children }: {
  id: string; info: ItemRowInfo; index: number; count: number; noun: string; open: boolean; canRemove: boolean; canAdd: boolean; accessory?: ReactNode;
  onToggle: () => void; onDragEnd: () => void; onMove: (to: number) => void; onDuplicate: () => void; onRemove: () => void; children: ReactNode;
}) {
  const drag = useDragControls();
  const [menu, setMenu] = useState(false);
  const bodyId = useId();
  return (
    <Reorder.Item value={id} dragListener={false} dragControls={drag} onDragEnd={onDragEnd} className={`rounded-xl border bg-white transition-shadow ${open ? "border-accent/40 shadow-sm" : "border-line"}`}>
      <div className="flex items-center gap-1 py-1.5 pr-1 pl-1">
        <button type="button" aria-label={`Drag to reorder ${noun} ${index + 1}`} className="grid h-8 w-5 shrink-0 cursor-grab touch-none place-items-center rounded text-ink-3 hover:text-ink active:cursor-grabbing" onPointerDown={(e) => drag.start(e)}>
          <GripVertical size={14} />
        </button>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md py-0.5 text-left" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
          {info.thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={info.thumb} alt="" className="size-9 shrink-0 rounded-md object-cover ring-1 ring-black/5" />
          ) : (
            <span className="grid size-9 shrink-0 place-items-center rounded-md bg-canvas text-[12px] font-bold text-ink-3">{index + 1}</span>
          )}
          <span className="min-w-0">
            <span className={`block truncate text-[13px] font-semibold ${info.title ? "text-ink" : "text-ink-3 italic"}`}>{info.title || `Empty ${noun}`}</span>
            {info.subtitle && <span className="block truncate text-[11.5px] text-ink-3">{info.subtitle}</span>}
          </span>
        </button>
        {accessory}
        <div className="relative" onKeyDown={(e) => e.key === "Escape" && menu && (e.stopPropagation(), setMenu(false))}>
          <button type="button" aria-label={`${noun} ${index + 1} actions`} aria-haspopup="menu" aria-expanded={menu} className="grid size-8 place-items-center rounded-md text-ink-3 hover:bg-black/5 hover:text-ink" onClick={() => setMenu((m) => !m)}>
            <MoreHorizontal size={15} />
          </button>
          {menu && (
            <>
              <div className="fixed inset-0 z-10" aria-hidden onClick={() => setMenu(false)} />
              <div role="menu" className="absolute top-9 right-0 z-20 grid w-40 rounded-lg border border-line bg-white p-1 shadow-lg" onClick={() => setMenu(false)}>
                <button type="button" role="menuitem" disabled={index === 0} className="btn-ghost h-8 justify-start gap-2 px-2 text-[13px] disabled:opacity-40" onClick={() => onMove(index - 1)}>
                  <ArrowUp size={14} /> Move up
                </button>
                <button type="button" role="menuitem" disabled={index === count - 1} className="btn-ghost h-8 justify-start gap-2 px-2 text-[13px] disabled:opacity-40" onClick={() => onMove(index + 1)}>
                  <ArrowDown size={14} /> Move down
                </button>
                <button type="button" role="menuitem" disabled={!canAdd} className="btn-ghost h-8 justify-start gap-2 px-2 text-[13px] disabled:opacity-40" onClick={onDuplicate}>
                  <Copy size={14} /> Duplicate
                </button>
                <button type="button" role="menuitem" disabled={!canRemove} className="btn-ghost h-8 justify-start gap-2 px-2 text-[13px] text-red-700 hover:bg-red-50 disabled:opacity-40" onClick={onRemove}>
                  <Trash2 size={14} /> Delete
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {open && (
        <div id={bodyId} className="space-y-3.5 border-t border-line px-3 pt-3 pb-3.5">
          {children}
          <div className="flex justify-end">
            <button type="button" className="btn-ghost h-7 px-2 text-[12px] text-ink-3" onClick={onToggle}>
              <X size={13} /> Done
            </button>
          </div>
        </div>
      )}
    </Reorder.Item>
  );
}

/** Plain text of rich text, for item rows. */
export const plain = (html?: string) => (html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
export const newId = () => Math.random().toString(36).slice(2, 10);
/** A copy with new ids all the way down (nested items too), for Duplicate. */
export function freshIds<T>(v: T): T {
  const walk = (x: unknown, key?: string): unknown => (key === "id" && typeof x === "string" ? newId() : Array.isArray(x) ? x.map((y) => walk(y)) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y, k)])) : x);
  return walk(structuredClone(v)) as T;
}
