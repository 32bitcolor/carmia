"use client";

/**
 * The kit's base: the panel context, layout pieces, inputs, schema-form fallbacks and helpers that the
 * image picker and item lists build on. Panels import all of it through `./kit`.
 */
import { BLOCK_SCHEMAS, type Block } from "@carmia/schema";
import { ChevronDown } from "lucide-react";
import { createContext, useContext, useId, useMemo, useState, type ReactNode } from "react";
import { z } from "zod";
import { RichField } from "../RichField";
import { SchemaForm, type FormOps, type JsonSchema, type Path } from "../SchemaForm";
import { uid as newId } from "@/lib/uid";
export { newId };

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
/** The value at `path` under `root` (numbers index arrays); undefined once a step is missing. */
export function valueAt(root: unknown, path: Path): unknown {
  let v = root;
  for (const k of path) v = (v as Record<string | number, unknown> | undefined)?.[k];
  return v;
}
/** Read and write one content field: `const [v, set] = useField<string>("heading")`. */
export function useField<T>(...key: Path): [T, (v: T | undefined) => void] {
  const { block, ops } = usePanel();
  return [valueAt(block.content, key) as T, (next) => ops.set(["content", ...key], next)];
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

export const inputCls = "h-9 w-full rounded-lg border border-control bg-panel px-3 text-[13.5px] outline-none transition placeholder:text-ink-3 focus:border-accent focus:ring-2 focus:ring-accent/15";

export function TextInput({ label, value, onChange, placeholder, hint, maxLength }: { label: string; value?: string; onChange: (v: string | undefined) => void; placeholder?: string; hint?: ReactNode; maxLength?: number }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <input id={id} className={inputCls} value={value ?? ""} placeholder={placeholder} maxLength={maxLength} onChange={(e) => onChange(e.target.value || undefined)} />
    </Field>
  );
}

/** A heading, name or caption: one line whose words can be formatted, as on the canvas. */
export function InlineInput({ label, value, onChange, placeholder, hint }: { label: string; value?: string; onChange: (v: string | undefined) => void; placeholder?: string; hint?: ReactNode }) {
  return (
    <Field label={label} hint={hint}>
      <RichField inline compact label={label} html={value ?? ""} placeholder={placeholder ?? ""} onChange={(h) => onChange(h || undefined)} className={`${inputCls} h-auto min-h-9 cursor-text py-[7px] leading-5`} />
    </Field>
  );
}

export function RichInput({ label, value, onChange, placeholder, hint }: { label: string; value?: string; onChange: (v: string | undefined) => void; placeholder?: string; hint?: ReactNode }) {
  return (
    <Field label={label} hint={hint}>
      <RichField compact label={label} html={value ?? ""} placeholder={placeholder} onChange={(h) => onChange(h || undefined)} className="min-h-[72px] rounded-lg border border-control bg-panel px-3 py-2 text-[13.5px] focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15" />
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
            className={`flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-md px-1.5 text-[12.5px] font-semibold transition ${value === o.id ? "bg-raised text-ink shadow-sm ring-1 ring-shade/5" : "text-ink-3 hover:text-ink"}`}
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
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition ${on ? "bg-accent" : "bg-control"}`}
      >
        <span className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-panel shadow transition-transform ${on ? "translate-x-4" : ""}`} />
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

/** A one-field object schema for the schema form: the content field at `at`, retitled `label` (empty if there is no such field). */
function oneFieldSchema(type: Block["type"], at: Path, label?: string): JsonSchema {
  const key = at.at(-1) as string;
  const one = schemaAt(type, at.slice(0, -1))?.properties?.[key];
  return { type: "object", properties: one ? { [key]: label ? { ...one, title: label } : one } : {} } as JsonSchema;
}

/**
 * Any field this kit has no purpose-built control for (a lesson link, narration, a document) is
 * drawn by the schema form, so nothing a block can do is ever missing from its panel.
 */
export function Auto({ field, label }: { field: string; label?: string }) {
  const { block, ops, lessons, banks } = usePanel();
  const schema = useMemo(() => oneFieldSchema(block.type, [field], label), [block.type, field, label]);
  return <SchemaForm schema={schema} value={block.content} path={["content"]} ops={ops} lessons={lessons} banks={banks} blockType={block.type} scenario={scenarioRefs(block)} />;
}

const SIZES = [{ id: "S" as const, label: "S" }, { id: "M" as const, label: "M" }, { id: "L" as const, label: "L" }];
/** Small, medium or large, starting on what the block has when nothing's chosen. */
export function StepSeg({ label, field, usual = "S", hint }: { label: string; field: string; usual?: "S" | "M" | "L"; hint?: ReactNode }) {
  const [v, set] = useField<"S" | "M" | "L" | undefined>(field);
  return <Seg label={label} value={v ?? usual} options={SIZES} onChange={(x) => set(x === usual ? undefined : x)} hint={hint} />;
}
/** An exact number of pixels, or empty for the usual. */
export function PixelInput({ label, field, min = 0, max, usual, hint }: { label: string; field: string; min?: number; max: number; usual: string; hint?: ReactNode }) {
  const [v, set] = useField<number | undefined>(field);
  const [typed, setTyped] = useState<string | null>(null);
  const id = useId();
  const n = typed === null ? null : Math.round(Number(typed));
  return (
    <Field label={label} hint={typed && (n === null || !Number.isFinite(n) || n < min || n > max) ? `From ${min} to ${max} pixels.` : hint} htmlFor={id}>
      <div className="relative">
        {/* Kept as typed until it's a number in range: "1" on the way to "120" isn't an answer. */}
        <input id={id} inputMode="numeric" className={`${inputCls} pr-9`} placeholder={usual} value={typed ?? v ?? ""} onChange={(e) => {
          const s = e.target.value.trim(), x = Math.round(Number(s));
          setTyped(s);
          if (!s) set(undefined);
          else if (Number.isFinite(x) && x >= min && x <= max) set(x);
        }} onBlur={() => setTyped(null)} />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[12px] text-ink-3" aria-hidden>px</span>
      </div>
    </Field>
  );
}

/** The heading level of a block's titles, for the page's outline (they look the same). */
export function HeadingLevelSelect({ usual }: { usual: string }) {
  const [level, setLevel] = useField<"h2" | "h3" | "h4" | "h5" | undefined>("headingLevel");
  return <Select label="Heading level" value={level} empty={`Usual (${usual})`} options={(["h2", "h3", "h4", "h5"] as const).map((h) => ({ id: h, label: `Heading ${h[1]}` }))} onChange={setLevel} hint="For screen readers and the page's outline. Titles look the same." />;
}

/** A video in one item of a block: an upload with captions, or a YouTube or Vimeo link. */
export function ItemVideo({ at }: { at: Path }) {
  return (
    <More label="Video">
      <AutoAt at={[...at, "video"]} />
    </More>
  );
}

/** A scenario block's scenes, cast and variables, for the schema form's pickers (undefined for other blocks). */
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
  const schema = useMemo(() => oneFieldSchema(block.type, at, label), [block.type, at.join("/"), label]); // eslint-disable-line react-hooks/exhaustive-deps
  const parent = valueAt(block.content, at.slice(0, -1));
  return <SchemaForm schema={schema} value={parent ?? {}} path={["content", ...at.slice(0, -1)]} ops={ops} lessons={lessons} banks={banks} blockType={block.type} scenario={scenarioRefs(block)} />;
}

/** The JSON schema of the content field at `rel` (numbers step into array items). */
export function schemaAt(type: Block["type"], rel: Path): JsonSchema | undefined {
  let node = z.toJSONSchema(BLOCK_SCHEMAS[type].shape.content, { io: "input", unrepresentable: "any" }) as JsonSchema | undefined;
  for (const k of rel) node = typeof k === "number" ? node?.items : node?.properties?.[k];
  return node;
}

/** Plain text of rich text, for item rows. */
export const plain = (html?: string) => (html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
/** A copy with new ids all the way down (nested items too), for Duplicate. */
export function freshIds<T>(v: T): T {
  const walk = (x: unknown, key?: string): unknown => (key === "id" && typeof x === "string" ? newId() : Array.isArray(x) ? x.map((y) => walk(y)) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y, k)])) : x);
  return walk(structuredClone(v)) as T;
}
