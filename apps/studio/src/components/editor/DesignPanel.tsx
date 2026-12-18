"use client";

import type { ThemeTokens } from "@courseforge/design";
import type { BlockDefaults, Course } from "@courseforge/schema";
import { Eye, X } from "lucide-react";
import type { ReactNode } from "react";
import { BlockDefaultsEditor } from "./BlockDefaultsEditor";
import { ColorField, MediaField, type FormOps } from "./SchemaForm";

type Path = (string | number)[];

/** A nested patch from a path: ["cover", "layout"], "split" → { cover: { layout: "split" } }. */
/** obj with the value at path set (undefined removes it), without touching obj. */
const patchInto = (obj: unknown, path: Path, value: unknown): unknown => {
  if (!path.length) return value;
  const [k, ...rest] = path;
  const base = (obj && typeof obj === "object" ? obj : {}) as Record<string | number, unknown>;
  const next = { ...base, [k!]: patchInto(base[k!], rest, value) };
  if (next[k!] === undefined) delete next[k!];
  return next;
};
const patchAt = (path: Path, value: unknown): Record<string, unknown> => path.reduceRight<unknown>((acc, k) => ({ [k]: acc }), value) as Record<string, unknown>;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-b border-line px-4 py-4">
      <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-3">{title}</h3>
      {children}
    </section>
  );
}

function Toggle({ label, help, on, onChange, disabled }: { label: string; help?: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex cursor-pointer items-start justify-between gap-3 ${disabled ? "opacity-50" : ""}`}>
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-ink">{label}</span>
        {help && <span className="block text-[12px] leading-snug text-ink-3">{help}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition peer-focus-visible:ring-4 peer-focus-visible:ring-accent/25 ${on ? "bg-accent" : "bg-black/20"}`}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left] ${on ? "left-[18px]" : "left-0.5"}`} />
      </span>
    </label>
  );
}

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[12px] font-semibold text-ink-2">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-black/[0.05] p-0.5">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            onClick={() => onChange(o.id)}
            className={`h-7 flex-1 rounded-md px-1 text-[12px] font-semibold transition ${value === o.id ? "bg-white text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Picture choices (layouts, navigation types): a small schematic above each label. */
function Cards<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string; art: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[12px] font-semibold text-ink-2">{label}</p>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-1.5">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            onClick={() => onChange(o.id)}
            className={`overflow-hidden rounded-lg border text-left transition ${value === o.id ? "border-accent ring-2 ring-accent/25" : "border-line hover:border-ink-3/40"}`}
          >
            <span className="relative block h-11 overflow-hidden bg-canvas" aria-hidden>
              {o.art}
            </span>
            <span className="block truncate px-1.5 py-1 text-[11px] font-semibold text-ink-2">{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* Schematics: grey blocks for text, a darker block for the image. */
const img = "absolute bg-ink-3/45";
const txt = "absolute h-1 rounded-full bg-ink-3/70";
const Lines = ({ x, y, w = 40, center = false }: { x: number; y: number; w?: number; center?: boolean }) => (
  <>
    <span className={txt} style={{ left: center ? `${50 - w / 2}%` : `${x}%`, top: y, width: `${w}%` }} />
    <span className={txt} style={{ left: center ? `${50 - (w * 0.7) / 2}%` : `${x}%`, top: y + 5, width: `${w * 0.7}%` }} />
  </>
);
const COVER_ART: Record<string, ReactNode> = {
  split: (
    <>
      <span className={img} style={{ left: 0, top: 0, bottom: 0, width: "50%" }} />
      <Lines x={58} y={16} w={34} />
    </>
  ),
  "two-thirds": (
    <>
      <span className={img} style={{ left: 0, top: 0, bottom: 0, width: "66%" }} />
      <Lines x={72} y={16} w={22} />
    </>
  ),
  "full-bleed": (
    <>
      <span className={img} style={{ inset: 0 }} />
      <Lines x={10} y={16} w={44} />
    </>
  ),
  minimal: (
    <>
      <span className="absolute inset-0 bg-accent/60" />
      <Lines x={10} y={16} w={44} />
    </>
  ),
  card: (
    <>
      <span className={img} style={{ inset: 0 }} />
      <span className="absolute rounded-sm bg-white" style={{ left: "28%", right: "28%", top: 8, bottom: 8 }} />
      <Lines x={0} y={17} w={30} center />
    </>
  ),
};
const NAV_ART: Record<string, ReactNode> = {
  sidebar: (
    <>
      <span className="absolute bg-white" style={{ left: 0, top: 0, bottom: 0, width: "30%" }} />
      <Lines x={5} y={10} w={18} />
      <Lines x={40} y={14} w={40} />
    </>
  ),
  compact: (
    <>
      <Lines x={20} y={8} w={60} />
      <span className="absolute rounded-sm bg-white shadow-sm" style={{ left: 6, bottom: 5, width: "34%", height: 10 }} />
    </>
  ),
  topbar: (
    <>
      <span className="absolute bg-white" style={{ left: 0, right: 0, top: 0, height: 9 }} />
      <Lines x={20} y={18} w={60} />
    </>
  ),
  overlay: (
    <>
      <span className="absolute bg-white/90" style={{ inset: 0 }} />
      <Lines x={0} y={12} w={44} center />
      <Lines x={0} y={24} w={44} center />
    </>
  ),
  none: <Lines x={20} y={14} w={60} />,
};

const HEADER_SURFACES = [
  { id: "page", label: "Page" },
  { id: "subtle", label: "Subtle" },
  { id: "brand-tint", label: "Tint" },
  { id: "brand", label: "Brand" },
  { id: "inverse", label: "Inverse" },
  { id: "black", label: "Black" },
  { id: "custom", label: "Custom" },
  { id: "image", label: "Image" },
] as const;
const BUTTON_SURFACES = [
  { id: "raised", label: "White" },
  { id: "subtle", label: "Grey" },
  { id: "brand-tint", label: "Tint" },
  { id: "brand", label: "Brand" },
  { id: "inverse", label: "Dark" },
] as const;

/**
 * The course's design settings, like Rise's Theme panel: cover page,
 * navigation, lesson headers, fonts and block animation. Starter theme and
 * brand kit stay in the top bar's theme menu.
 */
export function DesignPanel({ course, theme, set, setBlockDefaults, onClose, onPreview, themePicker }: { course: Course; theme: ThemeTokens; set: (patch: Record<string, unknown>) => void; setBlockDefaults: (defaults: BlockDefaults, applyTo?: string[]) => void; onClose: () => void; onPreview: () => void; themePicker?: ReactNode }) {
  const at = (path: Path, value: unknown) => set(patchAt(path, value));
  const ops: FormOps = { set: (path, value) => at(path, value), array: () => {} };
  // A field inside one of the extra authors: the list is stored whole, so rewrite it with that author changed.
  const authorOps = (id: string): FormOps => ({
    set: (path, value) => at(["authors"], course.authors.map((x) => (x.id === id ? (patchInto(x, path.slice(2), value) as typeof x) : x))),
    array: () => {},
  });
  const c = course.cover;
  const n = course.navigation;
  const h = course.lessonHeader;
  const fontsLocked = course.theme.kit?.locks.includes("typography");
  const micro = course.format === "microlearning";
  const deck = course.format === "deck";
  const swatch = (id: string) => (id === "black" ? { bg: "#000", fg: "#fff" } : id === "custom" ? { bg: h.color ?? "#e5e7eb", fg: "#111" } : id === "image" ? null : { bg: theme.surfaces[id as keyof ThemeTokens["surfaces"]].bg, fg: theme.surfaces[id as keyof ThemeTokens["surfaces"]].fgHeading });

  return (
    <aside aria-label="Design" className="flex min-h-0 flex-col border-l border-line bg-white">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="text-[14px] font-semibold">Design</h2>
        <div className="flex items-center gap-1">
          <button type="button" className="btn-ghost h-8 px-2 text-[12.5px]" onClick={onPreview} title="See the cover and navigation in Preview">
            <Eye size={14} /> Preview
          </button>
          <button type="button" className="btn-ghost h-8 px-2" aria-label="Close design" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Phones have no room for the theme menu in the top bar; it lives here instead. */}
        {themePicker && (
          <div className="border-b border-line px-4 py-3 sm:hidden">
            <p className="mb-1.5 text-[12.5px] font-semibold text-ink-2">Theme</p>
            {themePicker}
          </div>
        )}
        <Section title="Format">
          <Seg
            label="Format"
            value={course.format}
            onChange={(v) => at(["format"], v)}
            options={[{ id: "course", label: "Course" }, { id: "microlearning", label: "Microlearning" }, { id: "deck", label: "Training Deck" }]}
          />
          <p className="text-[12px] leading-snug text-ink-3">
            {micro
              ? "One focused page: the blocks under the course title, with no cover, menu or lesson buttons, and a summary at the end."
              : deck
                ? "Slides to present live or share: a title slide, then one block per slide at 16:9 (turn on Same screen as the next block in a block's Style to put blocks on one slide). Lessons are sections. Add speaker notes in each block's Notes."
                : "Lessons, with a cover page and a course menu."}
            {!micro && !deck && course.lessons.length > 1 && " Microlearning shows only the first lesson."}
          </p>
          {!deck && (
          <Seg
            label="Pacing"
            value={n.blocks}
            onChange={(v) => at(["navigation", "blocks"], v)}
            options={[{ id: "scroll", label: "Continuous" }, { id: "step", label: "Stepped" }]}
          />
          )}
          {!deck && n.blocks === "step" && (
            <>
              <p className="text-[12px] leading-snug text-ink-3">One block per screen. Learners move with the arrows, the indicator or by scrolling. To keep blocks together, turn on Same screen as the next block in a block's Style.</p>
              <Seg label="Indicator" value={n.stepIndicator} onChange={(v) => at(["navigation", "stepIndicator"], v)} options={[{ id: "dots", label: "Dots" }, { id: "numbers", label: "Numbers" }, { id: "none", label: "None" }]} />
            </>
          )}
        </Section>

        {deck ? (
          <Section title="Title slide">
            <Toggle label="Show a title slide" help="The course title, description, image and logo, before the first slide." on={c.enabled} onChange={(v) => at(["cover", "enabled"], v)} />
            {c.enabled && (
              <>
                <div className="space-y-1.5">
                  <p className="text-[12px] font-semibold text-ink-2">Image</p>
                  <MediaField value={c.image as Record<string, unknown> | undefined} path={["cover", "image"]} ops={ops} />
                </div>
                <div className="space-y-1.5">
                  <p className="text-[12px] font-semibold text-ink-2">Logo</p>
                  <MediaField value={c.logo as Record<string, unknown> | undefined} path={["cover", "logo"]} ops={ops} />
                  {c.logo && (
                    <Seg label="Logo size" value={c.logoSize ?? "M"} options={[{ id: "S", label: "Small" }, { id: "M", label: "Medium" }, { id: "L", label: "Large" }]} onChange={(v) => at(["cover", "logoSize"], v)} />
                  )}
                </div>
                <Toggle label="Author" help={course.author ? undefined : "Add the author's name below."} on={c.showAuthor} onChange={(v) => at(["cover", "showAuthor"], v)} />
              </>
            )}
            <Toggle label="Video playback speed" on={n.videoSpeed} onChange={(v) => at(["navigation", "videoSpeed"], v)} />
          </Section>
        ) : micro ? (
          <Section title="Learners">
            <Toggle label="Learners mark it complete" help="It completes when the learner says so, not when they reach the end." on={n.learnerMarkComplete} onChange={(v) => at(["navigation", "learnerMarkComplete"], v)} />
            <Toggle label="Video playback speed" on={n.videoSpeed} onChange={(v) => at(["navigation", "videoSpeed"], v)} />
            <Toggle label="Author" help={course.author ? undefined : "Add the author's name below."} on={c.showAuthor} onChange={(v) => at(["cover", "showAuthor"], v)} />
          </Section>
        ) : (
          <>
        <Section title="Cover page">
          <Toggle label="Show a cover page" help="Off: the course opens on the first lesson." on={c.enabled} onChange={(v) => at(["cover", "enabled"], v)} />
          {c.enabled && (
            <>
              <Cards
                label="Layout"
                value={c.layout}
                onChange={(v) => at(["cover", "layout"], v)}
                options={[
                  { id: "split", label: "Split", art: COVER_ART.split },
                  { id: "two-thirds", label: "Two-thirds", art: COVER_ART["two-thirds"] },
                  { id: "full-bleed", label: "Overlay", art: COVER_ART["full-bleed"] },
                  { id: "card", label: "Card", art: COVER_ART.card },
                  { id: "minimal", label: "No image", art: COVER_ART.minimal },
                ]}
              />
              {(c.layout === "split" || c.layout === "two-thirds") && (
                <Seg label="Image side" value={c.imageSide} onChange={(v) => at(["cover", "imageSide"], v)} options={[{ id: "left", label: "Left" }, { id: "right", label: "Right" }]} />
              )}
              {(c.layout === "full-bleed" || c.layout === "minimal") && (
                <Seg label="Text" value={c.align} onChange={(v) => at(["cover", "align"], v)} options={[{ id: "start", label: "Left" }, { id: "center", label: "Centred" }]} />
              )}
              {c.layout !== "minimal" && (
                <div className="space-y-1.5">
                  <p className="text-[12px] font-semibold text-ink-2">Cover image</p>
                  <MediaField value={c.image as Record<string, unknown> | undefined} path={["cover", "image"]} ops={ops} />
                </div>
              )}
              {(c.layout === "full-bleed" || c.layout === "card") && (
                <>
                  <Seg
                    label="Over the image"
                    value={c.overlay ? c.overlay.tone : "auto"}
                    onChange={(v) => at(["cover", "overlay"], v === "auto" ? undefined : { tone: v, opacity: c.overlay?.opacity ?? 0.55 })}
                    options={[{ id: "auto", label: "Auto" }, { id: "dark", label: "Dark" }, { id: "light", label: "Light" }]}
                  />
                  {c.overlay && (
                    <label className="block space-y-1.5">
                      <span className="flex justify-between text-[12px] font-semibold text-ink-2">
                        Strength <span className="font-normal tabular-nums text-ink-3">{Math.round(c.overlay.opacity * 100)}%</span>
                      </span>
                      <input type="range" min={0} max={100} step={5} className="w-full accent-[var(--color-accent)]" aria-label="Overlay strength" value={Math.round(c.overlay.opacity * 100)} onChange={(e) => at(["cover", "overlay", "opacity"], +e.target.value / 100)} />
                    </label>
                  )}
                </>
              )}
              <div className="space-y-1.5">
                <p className="text-[12px] font-semibold text-ink-2">Logo</p>
                <MediaField value={c.logo as Record<string, unknown> | undefined} path={["cover", "logo"]} ops={ops} />
                {c.logo && (
                  <Seg label="Logo size" value={c.logoSize ?? "M"} options={[{ id: "S", label: "Small" }, { id: "M", label: "Medium" }, { id: "L", label: "Large" }]} onChange={(v) => at(["cover", "logoSize"], v)} />
                )}
              </div>
              <Toggle label="Start / Resume button" help="Learners can always open a lesson from the list." on={c.showStartButton} onChange={(v) => at(["cover", "showStartButton"], v)} />
              <Toggle label="Lesson count" on={c.showLessonCount} onChange={(v) => at(["cover", "showLessonCount"], v)} />
              <Toggle label="Author" help={course.author ? undefined : "Add the author's name below."} on={c.showAuthor} onChange={(v) => at(["cover", "showAuthor"], v)} />
            </>
          )}
        </Section>

        <Section title="Navigation">
          <Cards
            label="Menu"
            value={n.type}
            onChange={(v) => at(["navigation", "type"], v)}
            options={[
              { id: "sidebar", label: "Sidebar", art: NAV_ART.sidebar },
              { id: "compact", label: "Compact", art: NAV_ART.compact },
              { id: "topbar", label: "Top bar", art: NAV_ART.topbar },
              { id: "overlay", label: "Full screen", art: NAV_ART.overlay },
              { id: "none", label: "None", art: NAV_ART.none },
            ]}
          />
          {n.type === "overlay" && (
            <div className="space-y-1.5">
              <p className="text-[12px] font-semibold text-ink-2">Menu background picture</p>
              <MediaField bare value={n.overlayImage as Record<string, unknown> | undefined} path={["navigation", "overlayImage"]} ops={ops} />
              {n.overlayImage && (
                <>
                  <Seg label="Wash" value={n.overlayWash.tone} onChange={(v) => at(["navigation", "overlayWash", "tone"], v)} options={[{ id: "dark", label: "Dark" }, { id: "light", label: "Light" }]} />
                  <label className="block space-y-1">
                    <span className="text-[12px] font-semibold text-ink-2">
                      Wash strength <span className="font-normal tabular-nums text-ink-3">{Math.round(n.overlayWash.opacity * 100)}%</span>
                    </span>
                    <input type="range" min={75} max={100} step={5} className="w-full accent-[var(--color-accent)]" aria-label="Menu wash strength" value={Math.round(n.overlayWash.opacity * 100)} onChange={(e) => at(["navigation", "overlayWash", "opacity"], +e.target.value / 100)} />
                    <span className="block text-[11.5px] text-ink-3">At least 75%, so the menu stays readable.</span>
                  </label>
                </>
              )}
            </div>
          )}
          <Toggle label="Restrict navigation" help="Lessons unlock in order." on={n.restricted} onChange={(v) => at(["navigation", "restricted"], v)} />
          <Toggle label="Search" help="Learners can search the course." on={n.search} onChange={(v) => at(["navigation", "search"], v)} />
          {n.type !== "none" && (
            <Seg
              label="Lesson progress in the menu"
              value={n.progressStyle}
              onChange={(v) => at(["navigation", "progressStyle"], v)}
              options={[{ id: "ring", label: "Fills up" }, { id: "check", label: "Done / not done" }, { id: "none", label: "None" }]}
            />
          )}
          <Toggle label="Learners mark lessons complete" help="A lesson completes when the learner says so, not when they reach the end." on={n.learnerMarkComplete} onChange={(v) => at(["navigation", "learnerMarkComplete"], v)} />
          <Toggle label="Video playback speed" help="Learners can speed up or slow down uploaded videos." on={n.videoSpeed} onChange={(v) => at(["navigation", "videoSpeed"], v)} />
          <Toggle label="Lesson numbers in the menu" on={n.showLessonNumbers} onChange={(v) => at(["navigation", "showLessonNumbers"], v)} />
          <Toggle label="Previous / next lesson buttons" on={n.lessonButtons.show} onChange={(v) => at(["navigation", "lessonButtons", "show"], v)} />
          {n.lessonButtons.show && (
            <>
              <Seg label="Button style" value={n.lessonButtons.style} onChange={(v) => at(["navigation", "lessonButtons", "style"], v)} options={[{ id: "card", label: "Up-next card" }, { id: "bar", label: "Full width" }]} />
              <div className="space-y-1.5">
                <p className="text-[12px] font-semibold text-ink-2">Button colour</p>
                <div role="radiogroup" aria-label="Button colour" className="grid grid-cols-5 gap-1.5">
                  {BUTTON_SURFACES.map((o) => {
                    const t = theme.surfaces[o.id];
                    const on = n.lessonButtons.surface === o.id;
                    return (
                      <button key={o.id} type="button" role="radio" aria-checked={on} title={o.label} onClick={() => at(["navigation", "lessonButtons", "surface"], o.id)} className={`overflow-hidden rounded-lg border transition ${on ? "border-accent ring-2 ring-accent/25" : "border-line"}`}>
                        <span className="block h-7" style={{ background: t.bg, boxShadow: o.id === "raised" ? "inset 0 0 0 1px #e5e7eb" : undefined }} />
                        <span className="block truncate px-1 py-0.5 text-[10.5px] font-semibold text-ink-2">{o.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </Section>

          </>
        )}

        <Section title={micro ? "Page header" : "Lesson headers"}>
          <Toggle label="Show lesson headers" help="Off: lessons start with their first block (the title stays for screen readers)." on={h.show} onChange={(v) => at(["lessonHeader", "show"], v)} />
          {h.show && (
            <>
              <div className="space-y-1.5">
                <p className="text-[12px] font-semibold text-ink-2">Background</p>
                <div role="radiogroup" aria-label="Lesson header background" className="grid grid-cols-4 gap-1.5">
                  {HEADER_SURFACES.map((o) => {
                    const sw = swatch(o.id);
                    const on = h.surface === o.id;
                    return (
                      <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => at(["lessonHeader", "surface"], o.id)} className={`overflow-hidden rounded-lg border text-left transition ${on ? "border-accent ring-2 ring-accent/25" : "border-line"}`}>
                        <span className="flex h-7 items-center justify-center text-[12px] font-bold" style={sw ? { background: sw.bg, color: sw.fg } : { background: "linear-gradient(135deg,#94a3b8,#475569)", color: "#fff" }}>
                          Aa
                        </span>
                        <span className="block truncate px-1.5 py-0.5 text-[10.5px] font-semibold text-ink-2">{o.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              {h.surface === "custom" && <ColorField label="Header colour" placeholder="#rrggbb" value={h.color} path={["lessonHeader", "color"]} ops={ops} />}
              {h.surface === "image" && (
                <>
                  <MediaField bare value={h.image as Record<string, unknown> | undefined} path={["lessonHeader", "image"]} ops={ops} />
                  <Seg label="Over the image" value={h.overlay.tone} onChange={(v) => at(["lessonHeader", "overlay", "tone"], v)} options={[{ id: "dark", label: "Dark" }, { id: "light", label: "Light" }]} />
                  <label className="block space-y-1.5">
                    <span className="flex justify-between text-[12px] font-semibold text-ink-2">
                      Strength <span className="font-normal tabular-nums text-ink-3">{Math.round(h.overlay.opacity * 100)}%</span>
                    </span>
                    <input type="range" min={0} max={100} step={5} className="w-full accent-[var(--color-accent)]" aria-label="Header overlay strength" value={Math.round(h.overlay.opacity * 100)} onChange={(e) => at(["lessonHeader", "overlay", "opacity"], +e.target.value / 100)} />
                    {h.overlay.opacity < 0.5 && <span className="block text-[12px] text-amber-700">The title may be hard to read over the image.</span>}
                  </label>
                </>
              )}
              <Seg label="Height" value={h.size} onChange={(v) => at(["lessonHeader", "size"], v)} options={[{ id: "S", label: "Small" }, { id: "M", label: "Medium" }, { id: "L", label: "Large" }, { id: "full", label: "Full screen" }]} />
              {!micro && <Toggle label="“Lesson 2 of 6” label" on={h.showLessonCount} onChange={(v) => at(["lessonHeader", "showLessonCount"], v)} />}
              {!micro && <Toggle label="Author" on={h.showAuthor} onChange={(v) => at(["lessonHeader", "showAuthor"], v)} />}
            </>
          )}
        </Section>

        <Section title="Author">
          <label className="block space-y-1.5">
            <span className="text-[12px] font-semibold text-ink-2">Name</span>
            <input
              className="h-8 w-full rounded-md border border-line bg-white px-2 text-[13px]"
              value={course.author?.name ?? ""}
              placeholder="Shown on the cover and lesson headers when turned on"
              onChange={(e) => at(["author"], e.target.value.trim() ? { ...(course.author ?? {}), name: e.target.value } : undefined)}
            />
          </label>
          {course.author && (
            <div className="space-y-1.5">
              <p className="text-[12px] font-semibold text-ink-2">Photo</p>
              <MediaField bare value={course.author.avatar as Record<string, unknown> | undefined} path={["author", "avatar"]} ops={ops} />
            </div>
          )}
          {course.author && (
            <div className="space-y-2">
              <p className="text-[12px] font-semibold text-ink-2">More authors</p>
              {course.authors.map((a, i) => (
                <div key={a.id} className="space-y-1.5 rounded-md border border-line p-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      aria-label={`Author ${i + 2} name`}
                      className="h-8 min-w-0 flex-1 rounded-md border border-line bg-white px-2 text-[13px]"
                      value={a.name}
                      onChange={(e) => at(["authors"], course.authors.map((x) => (x.id === a.id ? { ...x, name: e.target.value } : x)))}
                    />
                    <button
                      type="button"
                      className="btn-ghost h-8 px-2 text-[12px] text-red-700"
                      aria-label={`Remove ${a.name || `author ${i + 2}`}`}
                      onClick={() => at(["authors"], course.authors.filter((x) => x.id !== a.id))}
                    >
                      Remove
                    </button>
                  </div>
                  <MediaField bare value={a.avatar as Record<string, unknown> | undefined} path={["authors", i, "avatar"]} ops={authorOps(a.id)} />
                </div>
              ))}
              {course.authors.length < 12 && (
                <button type="button" className="btn-ghost h-8 px-2 text-[12.5px]" onClick={() => at(["authors"], [...course.authors, { id: Math.random().toString(36).slice(2, 10), name: "New author" }])}>
                  + Add an author
                </button>
              )}
              {course.authors.length > 0 && <p className="text-[11.5px] leading-snug text-ink-3">Everyone shows wherever the author shows. To credit one person on a lesson, pick them under that lesson’s title.</p>}
            </div>
          )}
        </Section>

        <Section title="Fonts">
          <p className="text-[12px] leading-snug text-ink-3">Heading and body fonts come from the theme or brand kit (top bar). The interface font is used for buttons, menus and labels.</p>
          <Seg
            label="Text size"
            value={course.theme.textSize ?? "standard"}
            options={[
              { id: "compact", label: "Compact" },
              { id: "standard", label: "Standard" },
              { id: "large", label: "Large" },
            ]}
            onChange={(v) => at(["theme", "textSize"], v === "standard" ? undefined : v)}
          />
          <p className="text-[11.5px] leading-snug text-ink-3">Compact uses Rise’s sizes (body 17px); Large suits courses read at a distance.</p>
          <label className={`block space-y-1.5 ${fontsLocked ? "opacity-50" : ""}`}>
            <span className="text-[12px] font-semibold text-ink-2">Interface font</span>
            <input
              className="h-8 w-full rounded-md border border-line bg-white px-2 text-[13px]"
              value={course.theme.brand.uiFont ?? ""}
              disabled={fontsLocked}
              placeholder={`Body font (${theme.fonts.body.family})`}
              onChange={(e) => at(["theme", "brand", "uiFont"], e.target.value.trim() ? e.target.value : undefined)}
              title={fontsLocked ? "Locked by the brand kit" : undefined}
            />
          </label>
        </Section>

        <Section title="Blocks">
          <Toggle label="Entrance animations" help="Blocks animate in as learners scroll. Learners who prefer reduced motion never see them." on={course.animateBlocks} onChange={(v) => at(["animateBlocks"], v)} />
        </Section>

        <Section title="Block defaults">
          <p className="text-[12px] leading-snug text-ink-3">How new blocks of a type start: their variant, background, width and spacing.</p>
          <BlockDefaultsEditor
            value={course.blockDefaults}
            counts={course.lessons.reduce<Record<string, number>>((acc, l) => (l.blocks.forEach((b) => (acc[b.type] = (acc[b.type] ?? 0) + 1)), acc), {})}
            onChange={(next) => setBlockDefaults(next)}
            onApply={(type) => setBlockDefaults(course.blockDefaults ?? {}, [type])}
          />
        </Section>
      </div>
    </aside>
  );
}
