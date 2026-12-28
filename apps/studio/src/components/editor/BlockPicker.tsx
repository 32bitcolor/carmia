"use client";

import { BLOCK_CATALOG, starterBlock, type BlockCategory, type BlockType } from "@carmia/schema";
import {
  ClipboardList, ChartColumn, ChartPie, Clapperboard, Shapes, GalleryHorizontalEnd, ScrollText, LayoutGrid, SplitSquareHorizontal, ChevronsDown, CircleHelp, Code, Columns3, FileDown, Globe, Presentation, Image, Images, Layers, MapPin, MessagesSquare, MousePointerClick, Music, Sigma, SquareCode, Table, Video, List, ListCollapse, Megaphone, Minus, PanelsTopLeft, Quote, Search, StickyNote, Trash2, Type, Workflow, X,
  type LucideIcon,
} from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { later } from "../later";
import { BLOCK_ABOUT } from "./block-about";
import { Thumb } from "./panels/thumbs";

const CanvasGallery = later(() => import("./CanvasGallery").then((m) => m.CanvasGallery));

export const BLOCK_ICONS: Record<BlockType, LucideIcon> = {
  survey: ClipboardList,
  text: Type,
  statement: Megaphone,
  note: StickyNote,
  quote: Quote,
  list: List,
  image: Image,
  divider: Minus,
  continue: ChevronsDown,
  accordion: ListCollapse,
  tabs: PanelsTopLeft,
  flashcards: Layers,
  process: Workflow,
  stats: ChartColumn,
  gallery: Images,
  button: MousePointerClick,
  video: Video,
  "knowledge-check": CircleHelp,
  table: Table,
  audio: Music,
  embed: Globe,
  storyline: Presentation,
  attachment: FileDown,
  "code-snippet": Code,
  "labeled-graphic": MapPin,
  sorting: Columns3,
  scenario: MessagesSquare,
  chart: ChartPie,
  "code-block": SquareCode,
  math: Sigma,
  "before-after": SplitSquareHorizontal,
  cards: LayoutGrid,
  hero: GalleryHorizontalEnd,
  scrollytelling: ScrollText,
  "interactive-video": Clapperboard,
  canvas: Shapes,
};

const CATEGORY_LABEL: Record<BlockCategory, string> = { text: "Text", media: "Media", interactive: "Interactive", assessment: "Assessment", structure: "Structure" };
const ORDER: BlockCategory[] = ["text", "media", "interactive", "assessment", "structure"];

interface TemplateItem {
  id: string;
  name: string;
  description: string;
  builtIn: boolean;
  group?: "lesson" | "canvas";
  blockTypes: BlockType[];
  createdBy?: string;
}

/** The option an arrow key goes to from option `from`: the next one along, or the nearest in the row above or below. */
function beside(root: HTMLElement | null, from: number, key: string): number {
  const all = [...(root?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
  if (key === "ArrowRight") return Math.min(all.length - 1, from + 1);
  if (key === "ArrowLeft") return Math.max(0, from - 1);
  const at = all[from]?.getBoundingClientRect();
  if (!at) return 0;
  const rows = all.map((el, i) => ({ i, r: el.getBoundingClientRect() })).filter(({ r }) => (key === "ArrowDown" ? r.top > at.top + 4 : r.top < at.top - 4));
  if (!rows.length) return from;
  const next = key === "ArrowDown" ? Math.min(...rows.map(({ r }) => r.top)) : Math.max(...rows.map(({ r }) => r.top));
  return rows.filter(({ r }) => Math.abs(r.top - next) < 4).sort((a, b) => Math.abs(a.r.left - at.left) - Math.abs(b.r.left - at.left))[0]!.i;
}

/** Searchable, keyboard-driven block menu (arrows, Enter, Esc to close), with a Templates tab. */
export function BlockPicker({
  onPick, onPickTemplate, onClose, templatesOnly, label = "Insert block", panel,
}: {
  onPick: (type: BlockType) => void; onPickTemplate?: (id: string) => void; onClose: () => void;
  /** Dock as the full-height block library at the window's left edge; `where` says where the block will go. */
  panel?: { where: string };
  /** Only the Templates list (e.g. "Add lesson from template"). */
  templatesOnly?: boolean; label?: string;
}) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [tab, setTab] = useState<"blocks" | "templates">(templatesOnly ? "templates" : "blocks");
  const [templates, setTemplates] = useState<TemplateItem[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // Custom canvas opens the layout gallery (Rise's custom-block templates) when templates can be inserted here.
  const [gallery, setGallery] = useState(false);
  const pick = (type: BlockType) => (type === "canvas" && onPickTemplate ? setGallery(true) : onPick(type));
  useEffect(() => {
    if (tab !== "templates" || templates) return;
    fetch("/api/templates")
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((d) => setTemplates(d.templates))
      .catch(() => setTemplates([]));
  }, [tab, templates]);
  const items = useMemo(() => {
    const all = ORDER.flatMap((c) => Object.values(BLOCK_CATALOG).filter((m) => m.category === c));
    const needle = q.trim().toLowerCase();
    if (!needle) return all;
    // Best matches first: the block's name, then its type, then what it's for ("process" finds Process before Cards).
    const score = (m: (typeof all)[number]) => {
      const label = m.label.toLowerCase();
      return label === needle ? 0 : label.startsWith(needle) ? 1 : label.includes(needle) ? 2 : m.type.includes(needle) ? 3 : 4;
    };
    return all
      .filter((m) => `${m.label} ${m.type} ${BLOCK_ABOUT[m.type]} ${m.useWhen}`.toLowerCase().includes(needle))
      .map((m, i) => ({ m, i, s: score(m) }))
      .sort((a, b) => a.s - b.s || a.i - b.i)
      .map((x) => x.m);
  }, [q]);
  const shownTemplates = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (templates ?? []).filter((t) => !needle || `${t.name} ${t.description} ${t.blockTypes.join(" ")}`.toLowerCase().includes(needle));
  }, [q, templates]);
  const count = tab === "blocks" ? items.length : shownTemplates.length;

  useEffect(() => {
    setActive(0);
  }, [q]);
  useEffect(() => {
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.("[data-canvas-gallery]") && onClose();
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [onClose]);
  useEffect(() => {
    ref.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <motion.div
      ref={ref}
      role="dialog"
      aria-label={label}
      initial={panel ? { opacity: 0, x: -24 } : { opacity: 0, y: -6, scale: 0.98 }}
      animate={panel ? { opacity: 1, x: 0 } : { opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 500, damping: 34 }}
      data-block-library={panel ? "" : undefined}
      className={
        panel
          ? "fixed bottom-0 left-0 top-14 z-50 flex w-[min(420px,100vw)] flex-col overflow-hidden border-r border-line bg-panel text-ink shadow-[24px_0_60px_-24px_rgb(0_0_0/0.35)]"
          : "w-[380px] overflow-hidden rounded-xl border border-line bg-panel text-ink shadow-[0_24px_60px_-12px_rgb(0_0_0/0.3)]"
      }
      onKeyDown={(e) => {
        if (tab === "blocks" && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) {
          // Left and right still move through the words being searched for.
          if (q && /Left|Right/.test(e.key)) return;
          e.preventDefault();
          setActive((a) => beside(ref.current, a, e.key));
        } else if (e.key === "ArrowDown") (e.preventDefault(), setActive((a) => Math.min(count - 1, a + 1)));
        else if (e.key === "ArrowUp") (e.preventDefault(), setActive((a) => Math.max(0, a - 1)));
        else if (e.key === "Enter" && tab === "blocks" && items[active]) (e.preventDefault(), pick(items[active]!.type));
        else if (e.key === "Enter" && tab === "templates" && shownTemplates[active]) (e.preventDefault(), onPickTemplate?.(shownTemplates[active]!.id));
        else if (e.key === "Escape") (e.preventDefault(), onClose());
      }}
    >
      {panel && (
        <div className="flex shrink-0 items-start gap-3 border-b border-line px-4 pb-3 pt-3.5">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold">{templatesOnly ? label : "Add a block"}</h2>
            <p className="text-xs text-ink-2">{panel.where}</p>
          </div>
          <button type="button" aria-label={templatesOnly ? "Close templates" : "Close block library"} className="grid size-8 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-shade/[0.05]" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
      )}
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3">
        <Search size={15} className="text-ink-3" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "blocks" ? "Search blocks…" : "Search templates…"} aria-label={tab === "blocks" ? "Search blocks" : "Search templates"} {...(tab === "blocks" && { role: "combobox", "aria-expanded": true, "aria-controls": "bp-list", "aria-autocomplete": "list" as const, "aria-activedescendant": items[active] ? `bp-${items[active]!.type}` : undefined })} className="h-11 flex-1 bg-transparent text-sm outline-none" />
      </div>
      {onPickTemplate && !templatesOnly && (
        <div role="tablist" aria-label="Insert" className="flex shrink-0 gap-1 border-b border-line px-2 py-1.5">
          {(["blocks", "templates"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => (setTab(t), setActive(0))} className={`h-7 rounded-md px-2.5 text-[12.5px] font-semibold ${tab === t ? "bg-accent text-accent-ink" : "text-ink-2 hover:text-ink"}`}>
              {t === "blocks" ? "Blocks" : "Templates"}
            </button>
          ))}
        </div>
      )}
      {tab === "templates" ? (
        <div className={`${panel ? "min-h-0 flex-1" : "max-h-[360px]"} overflow-y-auto p-1.5`} role="group" aria-label="Templates">
          {/* The arrow keys choose while focus stays in the search box, so say which. (Not a listbox: a team's own templates have a Delete button.) */}
          <p className="sr-only" aria-live="polite">{active > 0 ? shownTemplates[active]?.name : ""}</p>
          {templates === null && <p className="px-3 py-6 text-center text-sm text-ink-3">Loading…</p>}
          {!templatesOnly && (
            <button type="button" className="mb-1 flex w-full items-center gap-2 rounded-lg border border-dashed border-line px-2.5 py-2 text-left text-[13px] font-semibold text-ink-2 hover:border-accent hover:text-ink" onClick={() => setGallery(true)}>
              <Shapes size={15} /> Browse canvas layouts, with previews
            </button>
          )}
          {templates !== null && shownTemplates.length === 0 && <p className="px-3 py-6 text-center text-sm text-ink-3">{q ? `No templates match “${q}”.` : "No templates yet."}</p>}
          {shownTemplates.map((t, i) => (
            <div key={t.id} className="group relative">
            {t.group && t.group !== shownTemplates[i - 1]?.group && (
              <p role="presentation" className="px-2.5 pb-1 pt-2.5 text-[11px] font-semibold tracking-wide text-ink-3">{t.group === "lesson" ? "LESSON TEMPLATES" : "CANVAS LAYOUTS"}</p>
            )}
            <button
              id={`tp-${t.id}`}
              type="button"
              onMouseEnter={() => setActive(i)}
              onClick={() => onPickTemplate?.(t.id)}
              className={`flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left ${i === active ? "bg-accent/10" : ""}`}
            >
              <span className="flex shrink-0 -space-x-1.5 pt-0.5">
                {t.blockTypes.slice(0, 3).map((bt, j) => {
                  const I = BLOCK_ICONS[bt] ?? Type;
                  return (
                    <span key={j} className="grid size-7 place-items-center rounded-md border border-line bg-panel text-ink-2">
                      <I size={13} />
                    </span>
                  );
                })}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">
                  {t.name} <span className="text-xs font-normal text-ink-3">· {t.blockTypes.length} block{t.blockTypes.length === 1 ? "" : "s"}{t.builtIn ? " · built in" : t.createdBy ? ` · ${t.createdBy}` : ""}</span>
                </span>
                <span className="line-clamp-2 block text-xs text-ink-2">{t.description || t.blockTypes.map((bt) => BLOCK_CATALOG[bt]?.label ?? bt).join(", ")}</span>
              </span>
            </button>
            {!t.builtIn && (
              <button
                type="button"
                aria-label={`Delete template ${t.name}`}
                title="Delete template"
                className="absolute right-2 top-2 grid size-7 place-items-center rounded-md text-ink-3 opacity-0 transition hover:bg-red-50 hover:text-red-600 focus-visible:opacity-100 group-hover:opacity-100"
                onClick={async () => {
                  if (!window.confirm(`Delete the template “${t.name}” for everyone?`)) return;
                  const r = await fetch(`/api/templates/${encodeURIComponent(t.id)}`, { method: "DELETE" });
                  if (r.ok) setTemplates((list) => list?.filter((x) => x.id !== t.id) ?? null);
                  else window.alert((await r.json().catch(() => ({}))).error ?? "Couldn't delete the template.");
                }}
              >
                <Trash2 size={13} />
              </button>
            )}
            </div>
          ))}
        </div>
      ) : (
      <>
      {panel && !q && (
        <nav aria-label="Block categories" className="flex shrink-0 flex-wrap gap-1 border-b border-line px-3 py-2">
          {ORDER.map((cat) => (
            <button key={cat} type="button" className="h-7 rounded-full border border-line px-2.5 text-[12px] font-semibold text-ink-2 hover:border-accent hover:text-accent" onClick={() => ref.current?.querySelector(`#bp-cat-${cat}`)?.scrollIntoView({ block: "start", behavior: "smooth" })}>
              {CATEGORY_LABEL[cat]}
            </button>
          ))}
        </nav>
      )}
      <div className={`${panel ? "min-h-0 flex-1 scroll-pt-1" : "max-h-[360px]"} overflow-y-auto p-1.5`} role="listbox" id="bp-list" aria-label="Blocks">
        {(q.trim() ? [null] : ORDER).map((cat) => {
          // Searching: one list, best match first. Browsing: by category.
          const group = cat ? items.filter((m) => m.category === cat) : items;
          if (group.length === 0) return null;
          return (
            <div key={cat ?? "results"} id={cat ? `bp-cat-${cat}` : undefined} role="group" aria-label={cat ? CATEGORY_LABEL[cat] : "Results"}>
              {cat && (
                <p role="presentation" className="px-2.5 pb-1 pt-2.5 text-[11px] font-semibold tracking-wide text-ink-3">
                  {CATEGORY_LABEL[cat].toUpperCase()}
                </p>
              )}
              <div role="presentation" className="grid grid-cols-3 gap-1">
                {group.map((m) => {
                  const i = items.indexOf(m);
                  return (
                    <button
                      key={m.type}
                      id={`bp-${m.type}`}
                      type="button"
                      role="option"
                      tabIndex={-1}
                      aria-selected={i === active}
                      aria-label={`${m.label}: ${BLOCK_ABOUT[m.type]}`}
                      data-index={i}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => pick(m.type)}
                      className={`rounded-xl border p-1 text-center ${i === active ? "border-accent bg-accent/10" : "border-transparent"}`}
                    >
                      <Thumb type={m.type} variant={starterBlock(m.type).variant ?? "default"} />
                      <span className="block px-0.5 pb-0.5 pt-1.5 text-[12.5px] font-semibold leading-tight">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        {items.length === 0 && <p className="px-3 py-6 text-center text-sm text-ink-3">No blocks match “{q}”.</p>}
      </div>
      {/* What the chosen one is (screen readers get it with the option itself). */}
      {items[active] && (
        <p aria-hidden className="flex min-h-[52px] shrink-0 items-center border-t border-line px-4 py-2 text-[12.5px] leading-snug text-ink-2">
          <span>
            <strong className="text-ink">{items[active]!.label}:</strong> {BLOCK_ABOUT[items[active]!.type]}
          </span>
        </p>
      )}
      </>
      )}
      {gallery && (
        <CanvasGallery
          onClose={() => setGallery(false)}
          onPick={(id) => {
            setGallery(false);
            if (id === "blank") onPick("canvas");
            else onPickTemplate?.(id);
          }}
        />
      )}
    </motion.div>
  );
}
