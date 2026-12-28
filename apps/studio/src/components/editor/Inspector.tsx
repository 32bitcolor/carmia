"use client";

import type { ThemeTokens } from "@carmia/design";
import { BLOCK_CATALOG, BLOCK_SCHEMAS, type Block, type Surface } from "@carmia/schema";
import { GitFork, Shapes, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { BLOCK_ICONS } from "./BlockPicker";
import { ColorField, MediaField, SchemaForm, type FormOps, type JsonSchema } from "./SchemaForm";
import { NarrationField } from "./NarrationField";
import { LayoutPicker } from "./panels/LayoutPicker";
import { PanelProvider } from "./panels/kit";
import { PANELS } from "./panels/registry";

const SURFACES: { id: Surface; label: string }[] = [
  { id: "page", label: "Page" },
  { id: "subtle", label: "Subtle" },
  { id: "raised", label: "Raised" },
  { id: "brand-tint", label: "Tint" },
  { id: "brand", label: "Brand" },
  { id: "inverse", label: "Inverse" },
];
const SPACING = ["none", "S", "M", "L", "XL"] as const;
const WIDTHS = ["auto", "narrow", "text", "wide", "full"] as const;
const ENTRANCES = ["auto", "none", "fade", "rise", "slide-left", "slide-right", "scale", "blur", "reveal", "zoom-out"] as const;

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: readonly T[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-shade/[0.05] p-0.5">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          onClick={() => onChange(o)}
          className={`h-7 flex-1 rounded-md text-[12px] font-semibold capitalize transition ${value === o ? "bg-raised text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
        >
          {o === "none" ? "0" : o}
        </button>
      ))}
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3 border-b border-line px-4 py-4">
    <h3 className="text-[11px] font-semibold tracking-wide text-ink-3">{title.toUpperCase()}</h3>
    {children}
  </section>
);

/** Rough pixel size of each spacing step, to start a custom value from. */
const STEP_PX: Record<string, number> = { none: 0, S: 20, M: 30, L: 60, XL: 100 };

/** Blocks that draw cards (a raised surface inside the block). */
const HAS_CARDS = new Set<string>(["accordion", "flashcards", "process", "knowledge-check", "survey", "sorting", "stats", "cards", "list", "quote", "button", "attachment", "audio", "scenario", "scrollytelling"]);

/** The theme's corners, square, rounded, or an exact number of pixels. */
function CornersControl({ value, corners, onChange }: { value?: number; corners?: "theme" | "square" | "rounded"; onChange: (radius: number | undefined, corners: "square" | "rounded" | undefined) => void }) {
  const mode = value !== undefined ? "exact" : (corners ?? "theme");
  return (
    <>
      <Segmented label="Corners" value={mode} options={["theme", "square", "rounded", "exact"] as const} onChange={(v) => (v === "exact" ? onChange(12, undefined) : onChange(undefined, v === "theme" ? undefined : v))} />
      {mode === "exact" && (
        <label className="flex items-center gap-3 text-[12px] font-semibold text-ink-2">
          <input type="range" min={0} max={60} step={1} value={Math.min(60, value ?? 12)} aria-label="Corner size" className="w-full accent-[var(--color-accent)]" onChange={(e) => onChange(Number(e.target.value), undefined)} />
          <span className="w-10 shrink-0 text-right font-normal tabular-nums text-ink-3">{value} px</span>
        </label>
      )}
    </>
  );
}

/** Padding for one side: a theme step, or an exact number of pixels (0–200). */
function PaddingControl({ side, value, onChange }: { side: "Top" | "Bottom"; value: number | (typeof SPACING)[number]; onChange: (v: number | (typeof SPACING)[number]) => void }) {
  const custom = typeof value === "number";
  return (
    <div className="space-y-1.5">
      <p className="text-[12px] font-semibold text-ink-2">{side}</p>
      <Segmented
        label={`${side} padding`}
        value={custom ? "custom" : value}
        options={[...SPACING, "custom"] as const}
        onChange={(v) => onChange(v === "custom" ? (custom ? value : STEP_PX[value] ?? 30) : v)}
      />
      {custom && (
        <div className="flex items-center gap-2">
          <input type="range" min={0} max={200} step={10} value={value} aria-label={`${side} padding in pixels`} className="flex-1 accent-[var(--color-accent)]" onChange={(e) => onChange(+e.target.value)} />
          <input type="number" min={0} max={200} step={10} value={value} aria-label={`${side} padding, pixels`} className="h-7 w-16 rounded-md border border-control bg-panel px-1.5 text-[12.5px] tabular-nums" onChange={(e) => onChange(Math.max(0, Math.min(200, Math.round(+e.target.value || 0))))} />
          <span className="text-[12px] text-ink-3">px</span>
        </div>
      )}
    </div>
  );
}

/** Right-hand panel for the selected block: layout variant, content and style. */
/** A Training Deck's speaker notes: shown in presenter view, never on the slide. */
function SpeakerNotes({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <label className="block space-y-1.5">
      <span className="sr-only">Speaker notes</span>
      <textarea
        className="field min-h-28 resize-y py-2 text-[13px] leading-snug"
        value={draft}
        maxLength={5000}
        placeholder="What to say while this slide is up."
        aria-describedby="notes-help"
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(e.target.value);
        }}
      />
      <span id="notes-help" className="block text-[12px] text-ink-3">
        Shown in presenter view, not on the slide. When blocks share a slide, their notes show together. Leave a blank line between paragraphs.
      </span>
    </label>
  );
}

/** In a deck's slide view the notes belong to the slide, and live in the panel under it: point there. */
function SlideNotesPointer() {
  return (
    <div className="space-y-2">
      <p className="text-[12.5px] leading-snug text-ink-2">This slide's speaker notes are in the notes panel under the slide. They cover the whole slide, not just this block.</p>
      <button
        type="button"
        className="btn-ghost h-8 px-2.5 text-[12.5px]"
        onClick={() => {
          const field = document.getElementById("deck-notes");
          if (field instanceof HTMLTextAreaElement && !field.disabled) field.focus();
        }}
      >
        Edit the slide's notes
      </button>
    </div>
  );
}

export function Inspector({ block, theme, ops, onClose, lessons, banks = [], onOpenScenario, onOpenCanvas, courseId, stepped = false, deck }: { block: Block; theme: ThemeTokens; ops: FormOps; onClose: () => void; courseId?: string; stepped?: boolean; /** A Training Deck, edited one slide at a time or as the stacked lesson. */ deck?: "slides" | "stacked"; lessons: { id: string; title: string }[]; banks?: { id: string; title: string }[]; onOpenScenario?: () => void; onOpenCanvas?: () => void }) {
  const meta = BLOCK_CATALOG[block.type];
  const Icon = BLOCK_ICONS[block.type];
  const [tab, setTab] = useState<"content" | "style">("content");
  const contentSchema = useMemo(
    () => z.toJSONSchema(BLOCK_SCHEMAS[block.type].shape.content, { io: "input", unrepresentable: "any" }) as JsonSchema,
    [block.type],
  );
  const s = block.style;
  const variants = Object.entries(meta.variants);
  const panel = PANELS[block.type];

  return (
    <aside aria-label="Block settings" className="flex min-h-0 min-w-0 flex-col border-l border-line bg-panel">
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-line px-4">
        <span className="grid size-7 place-items-center rounded-md bg-accent/10 text-accent">
          <Icon size={15} />
        </span>
        <span className="flex-1 text-sm font-semibold">{meta.label}</span>
        <button type="button" className="btn-ghost h-7 px-1.5" onClick={onClose} aria-label="Close settings">
          <X size={15} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {block.type === "scenario" && onOpenScenario && (
          <div className="border-b border-line px-4 py-3">
            <button type="button" className="btn-primary h-9 w-full" onClick={onOpenScenario}>
              <GitFork size={15} /> Open scenario map
            </button>
            <p className="mt-1.5 text-[11.5px] leading-snug text-ink-3">See every scene and branch, connect them by dragging, and set up the cast and variables.</p>
          </div>
        )}
        {block.type === "canvas" && onOpenCanvas && (
          <div className="border-b border-line px-4 py-3">
            <button type="button" className="btn-primary h-9 w-full" onClick={onOpenCanvas}>
              <Shapes size={15} /> Open canvas editor
            </button>
            <p className="mt-1.5 text-[11.5px] leading-snug text-ink-3">Place and layer elements, then add states, triggers, variables and entrances, with a live preview.</p>
          </div>
        )}
        {panel?.layouts && variants.length > 1 ? (
          <Section title="Layout">
            <LayoutPicker type={block.type} value={block.variant} options={panel.layouts} onChange={(id) => ops.set(["variant"], id)} />
          </Section>
        ) : variants.length > 1 && (
          <Section title="Layout">
            <div className="grid grid-cols-2 gap-1.5">
              {variants.map(([id, desc]) => (
                <button
                  key={id}
                  type="button"
                  title={desc}
                  aria-pressed={block.variant === id}
                  onClick={() => ops.set(["variant"], id)}
                  className={`rounded-lg border px-2.5 py-2 text-left text-[12.5px] font-semibold capitalize transition ${block.variant === id ? "border-accent bg-accent/[0.07] text-ink" : "border-line text-ink-2 hover:border-ink-3/40"}`}
                >
                  {id.replace(/-/g, " ")}
                  <span className="mt-0.5 block text-[11px] font-normal normal-case leading-snug text-ink-2">{desc}</span>
                </button>
              ))}
            </div>
          </Section>
        )}

        <div className="flex gap-1 border-b border-line px-4 pt-2" role="tablist">
          {(["content", "style"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`-mb-px border-b-2 px-2 pb-2 text-[13px] font-semibold capitalize ${tab === t ? "border-accent text-ink" : "border-transparent text-ink-3"}`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === "content" && panel ? (
          <PanelProvider value={{ block, ops, lessons, banks, courseId }}>
            <panel.Content />
          </PanelProvider>
        ) : tab === "content" ? (
          <div className="px-4 py-4">
            <SchemaForm
              schema={contentSchema}
              value={block.content}
              path={["content"]}
              ops={ops}
              lessons={lessons}
              banks={banks}
              blockType={block.type}
              scenario={
                block.type === "scenario"
                  ? {
                      scenes: block.content.scenes.map((x, i) => ({ id: x.id, label: `${i + 1}. ${x.label?.trim() || `Scene ${i + 1}`}` })),
                      characters: block.content.characters.map((x) => ({ id: x.id, name: x.name })),
                      variables: block.content.variables.map((x) => ({ id: x.id, name: x.name })),
                    }
                  : undefined
              }
            />
          </div>
        ) : null}
        {tab === "content" && deck && (
          <div className="border-t border-line">
            <Section title="Speaker notes">
              {deck === "slides" ? <SlideNotesPointer /> : <SpeakerNotes value={block.notes ?? ""} onChange={(v) => ops.set(["notes"], v.trim() ? v : undefined)} />}
            </Section>
          </div>
        )}
        {tab === "content" && courseId && (
          <div className="border-t border-line">
            <Section title="Narration">
              <NarrationField courseId={courseId} narration={block.narration} content={block.content} ops={ops} />
            </Section>
          </div>
        )}
        {tab === "content" ? null : (
          <>
            <Section title="Background">
              <div className="grid grid-cols-3 gap-1.5">
                {SURFACES.map((o) => {
                  const t = theme.surfaces[o.id];
                  return (
                    <button
                      key={o.id}
                      type="button"
                      aria-pressed={!s.background && s.surface === o.id}
                      onClick={() => (ops.set(["style", "surface"], o.id), s.background && ops.set(["style", "background"], undefined))}
                      className={`overflow-hidden rounded-lg border text-left transition ${!s.background && s.surface === o.id ? "border-accent ring-2 ring-accent/25" : "border-line"}`}
                    >
                      <span className="flex h-9 items-center justify-center gap-1" style={{ background: t.bg }}>
                        <span className="text-[13px] font-bold" style={{ color: t.fgHeading }}>
                          Aa
                        </span>
                        <span className="size-2 rounded-full" style={{ background: t.accent }} />
                      </span>
                      <span className="block px-2 py-1 text-[11px] font-semibold text-ink-2">{o.label}</span>
                    </button>
                  );
                })}
              </div>
              <ColorField label="Custom color" help="Any color. Text, links and buttons on it are adjusted to stay readable." placeholder="#rrggbb" value={s.background} path={["style", "background"]} ops={ops} />
              <div className="space-y-1.5">
                <p className="text-[12px] font-semibold text-ink-2">Background image</p>
                <MediaField bare value={s.backgroundImage as Record<string, unknown> | undefined} path={["style", "backgroundImage"]} ops={ops} />
              </div>
              {s.backgroundImage && (
                <label className="block space-y-1.5">
                  <span className="flex justify-between text-[12px] font-semibold text-ink-2">
                    Color over the image <span className="font-normal tabular-nums text-ink-3">{Math.round((s.overlayOpacity ?? 0.86) * 100)}%</span>
                  </span>
                  <input type="range" min={0} max={100} step={5} className="w-full accent-[var(--color-accent)]" aria-label="Color over the image" value={Math.round((s.overlayOpacity ?? 0.86) * 100)} onChange={(e) => ops.set(["style", "overlayOpacity"], +e.target.value / 100)} />
                  {(s.overlayOpacity ?? 0.86) < 0.7 && <span className="block text-[12px] text-amber-700">Text may be hard to read over the image.</span>}
                </label>
              )}
            </Section>
            <Section title="Width">
              <Segmented label="Width" value={s.width ?? "auto"} options={WIDTHS} onChange={(v) => ops.set(["style", "width"], v === "auto" ? undefined : v)} />
            </Section>
            <Section title="Corners and cards">
              <CornersControl value={s.cornerRadius} corners={s.corners} onChange={(radius, corners) => (ops.set(["style", "cornerRadius"], radius), ops.set(["style", "corners"], corners))} />
              {HAS_CARDS.has(block.type) && (
                <label className="flex cursor-pointer items-center justify-between gap-3 text-[13px] text-ink">
                  <span>
                    White cards <span className="block text-[12px] text-ink-3">Off: cards take the block&apos;s background.</span>
                  </span>
                  <input type="checkbox" className="size-4 shrink-0 accent-[var(--color-accent)]" checked={!s.plainCards} onChange={(e) => ops.set(["style", "plainCards"], e.target.checked ? undefined : true)} />
                </label>
              )}
            </Section>
            <Section title="Spacing">
              {stepped && (
                <label className="flex cursor-pointer items-center justify-between gap-3 text-[13px] text-ink">
                  {deck ? "Same slide as the next block" : "Same screen as the next block"}
                  <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={!!s.joinNext} onChange={(e) => ops.set(["style", "joinNext"], e.target.checked || undefined)} />
                </label>
              )}
              <PaddingControl side="Top" value={s.paddingTop} onChange={(v) => ops.set(["style", "paddingTop"], v)} />
              <PaddingControl side="Bottom" value={s.paddingBottom} onChange={(v) => ops.set(["style", "paddingBottom"], v)} />
              {!!contentSchema.properties?.heading && (
                <>
                  <p className="text-[12px] font-semibold text-ink-2">Heading</p>
                  <Segmented label="Heading alignment" value={s.headingAlign ?? "start"} options={["start", "center", "end"] as const} onChange={(v) => ops.set(["style", "headingAlign"], v === "start" ? undefined : v)} />
                  <p className="text-[12px] font-semibold text-ink-2">Below the heading</p>
                  <Segmented label="Space below the heading" value={s.headingSpacing ?? "S"} options={["S", "M", "L"] as const} onChange={(v) => ops.set(["style", "headingSpacing"], v === "S" ? undefined : v)} />
                </>
              )}
            </Section>
            <Section title="Motion">
              <label className="block space-y-1.5">
                <span className="text-[12px] font-semibold text-ink-2">Entrance</span>
                <select className="h-8 w-full rounded-md border border-control bg-panel px-2 text-[13px]" value={s.entrance} onChange={(e) => ops.set(["style", "entrance"], e.target.value)}>
                  {ENTRANCES.map((o) => (
                    <option key={o} value={o}>
                      {o === "auto" ? "Auto (theme default)" : o.replace("-", " ")}
                    </option>
                  ))}
                </select>
              </label>
              {meta.hasItems && (
                <label className="block space-y-1.5">
                  <span className="text-[12px] font-semibold text-ink-2">Items enter</span>
                  <select className="h-8 w-full rounded-md border border-control bg-panel px-2 text-[13px]" value={s.stagger} onChange={(e) => ops.set(["style", "stagger"], e.target.value)}>
                    <option value="auto">Auto</option>
                    <option value="none">Together</option>
                    <option value="sequence">One after another</option>
                    <option value="cascade">Cascade</option>
                  </select>
                </label>
              )}
            </Section>
          </>
        )}
      </div>
    </aside>
  );
}
