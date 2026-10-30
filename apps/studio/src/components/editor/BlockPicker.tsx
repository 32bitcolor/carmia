"use client";

import { BLOCK_CATALOG, type BlockCategory, type BlockType } from "@courseforge/schema";
import {
  ChartColumn, ChartPie, ChevronsDown, CircleHelp, Code, Columns3, FileDown, Globe, Image, Images, Layers, MapPin, MessagesSquare, MousePointerClick, Music, Sigma, SquareCode, Table, Video, List, ListCollapse, Megaphone, Minus, PanelsTopLeft, Quote, Search, StickyNote, Type, Workflow,
  type LucideIcon,
} from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";

export const BLOCK_ICONS: Record<BlockType, LucideIcon> = {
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
  attachment: FileDown,
  "code-snippet": Code,
  "labeled-graphic": MapPin,
  sorting: Columns3,
  scenario: MessagesSquare,
  chart: ChartPie,
  "code-block": SquareCode,
  math: Sigma,
};

const CATEGORY_LABEL: Record<BlockCategory, string> = { text: "Text", media: "Media", interactive: "Interactive", assessment: "Assessment", structure: "Structure" };
const ORDER: BlockCategory[] = ["text", "media", "interactive", "assessment", "structure"];

/** Searchable, keyboard-driven block menu (↑ ↓ Enter, Esc to close). */
export function BlockPicker({ onPick, onClose }: { onPick: (type: BlockType) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const items = useMemo(() => {
    const all = ORDER.flatMap((c) => Object.values(BLOCK_CATALOG).filter((m) => m.category === c));
    const needle = q.trim().toLowerCase();
    return needle ? all.filter((m) => `${m.label} ${m.type} ${m.useWhen}`.toLowerCase().includes(needle)) : all;
  }, [q]);

  useEffect(() => {
    setActive(0);
  }, [q]);
  useEffect(() => {
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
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
      aria-label="Insert block"
      initial={{ opacity: 0, y: -6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 500, damping: 34 }}
      className="w-[380px] overflow-hidden rounded-xl border border-line bg-white text-ink shadow-[0_24px_60px_-12px_rgb(0_0_0/0.3)]"
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") (e.preventDefault(), setActive((a) => Math.min(items.length - 1, a + 1)));
        else if (e.key === "ArrowUp") (e.preventDefault(), setActive((a) => Math.max(0, a - 1)));
        else if (e.key === "Enter" && items[active]) (e.preventDefault(), onPick(items[active]!.type));
        else if (e.key === "Escape") (e.preventDefault(), onClose());
      }}
    >
      <div className="flex items-center gap-2 border-b border-line px-3">
        <Search size={15} className="text-ink-3" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search blocks…" aria-label="Search blocks" className="h-11 flex-1 bg-transparent text-sm outline-none" />
      </div>
      <div className="max-h-[360px] overflow-y-auto p-1.5" role="listbox" aria-label="Blocks" aria-activedescendant={items[active] ? `bp-${items[active]!.type}` : undefined}>
        {ORDER.map((cat) => {
          const group = items.filter((m) => m.category === cat);
          if (group.length === 0) return null;
          return (
            <div key={cat} role="group" aria-label={CATEGORY_LABEL[cat]}>
              {!q && (
                <p role="presentation" className="px-2.5 pb-1 pt-2.5 text-[11px] font-semibold tracking-wide text-ink-3">
                  {CATEGORY_LABEL[cat].toUpperCase()}
                </p>
              )}
              {group.map((m) => {
                const i = items.indexOf(m);
                const Icon = BLOCK_ICONS[m.type];
                return (
                  <button
                    key={m.type}
                    id={`bp-${m.type}`}
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    data-index={i}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => onPick(m.type)}
                    className={`flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left ${i === active ? "bg-accent/10" : ""}`}
                  >
                    <span className={`grid size-8 shrink-0 place-items-center rounded-md border ${i === active ? "border-accent/30 bg-white text-accent" : "border-line text-ink-2"}`}>
                      <Icon size={16} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{m.label}</span>
                      <span className="line-clamp-2 block text-xs text-ink-2">{m.useWhen}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
        {items.length === 0 && <p className="px-3 py-6 text-center text-sm text-ink-3">No blocks match “{q}”.</p>}
      </div>
    </motion.div>
  );
}
