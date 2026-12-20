"use client";

import { useRef, type ReactNode } from "react";
import { ArrowDownUp, Bold, CalendarClock, ChevronDown, ChevronUp, CodeXml, Copy, Droplets, Ellipsis, Eraser, Eye, EyeOff, Film, Image as ImageIcon, ImageUp, Italic, Layers, Link2, MousePointer2, MoveVertical, Replace, Sparkles, Table2, Trash2, Type, Underline, WandSparkles, Check } from "lucide-react";
import { OP_ATTRS } from "@carmia/capture";
import { MenuItem, menuBox, menuHeading, useMenu } from "./ui";

const tb = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-ink-2 transition hover:bg-black/[0.06] hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 disabled:hover:bg-transparent aria-expanded:bg-black/[0.06] aria-pressed:bg-[#2f6fed]/12 aria-pressed:text-[#1d4fd0]";
const sep = <span className="mx-0.5 h-5 w-px bg-line" aria-hidden="true" />;

/** Left/Right move between a toolbar's buttons (WAI-ARIA toolbar). */
function toolbarKeys(e: React.KeyboardEvent<HTMLDivElement>) {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
  const t = e.target as HTMLElement;
  if (t.tagName === "INPUT" && (t as HTMLInputElement).type !== "color") return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(":scope > button:not([disabled]), :scope > label > input, :scope > div > button:not([disabled])")];
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const n = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + items.length) % items.length;
  items[n]?.focus();
}

const shell = "flex items-center gap-0.5 rounded-xl border border-line bg-white p-1 shadow-[0_8px_28px_-8px_rgb(0_0_0/0.28)]";

export type MoreAction = "hide" | "blur" | "redact" | "duplicate" | "background" | "scroll" | "delete";
export type AdvancedAction = "find" | "uptodate" | "hover" | "overlay" | "tether" | "sync" | "animate" | "embed";

/** The floating toolbar under the selection. */
export function Toolbar({
  el,
  isImage,
  canEditText,
  menu,
  setMenu,
  overlayHint,
  hasParent,
  hasChild,
  onEditText,
  onReplaceImage,
  onHtml,
  onMore,
  onAdvanced,
  onParent,
  onChild,
  onOpenOverlay,
  flip,
}: {
  el: HTMLElement;
  isImage: boolean;
  canEditText: boolean;
  menu: "more" | "advanced" | null;
  setMenu: (m: "more" | "advanced" | null) => void;
  overlayHint: boolean;
  hasParent: boolean;
  hasChild: boolean;
  onEditText: () => void;
  onReplaceImage: () => void;
  onHtml: () => void;
  onMore: (a: MoreAction) => void;
  onAdvanced: (a: AdvancedAction) => void;
  onParent: () => void;
  onChild: () => void;
  onOpenOverlay: () => void;
  flip: boolean;
}) {
  const moreBtn = useRef<HTMLButtonElement>(null);
  const advBtn = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const advRef = useRef<HTMLDivElement>(null);
  const close = () => setMenu(null);
  useMenu(menu === "more", close, moreRef, moreBtn);
  useMenu(menu === "advanced", close, advRef, advBtn);
  const hidden = el.hasAttribute(OP_ATTRS.hidden);
  const hovered = el.hasAttribute(OP_ATTRS.hover);
  const pop = `absolute ${flip ? "bottom-full mb-2" : "top-full mt-2"}`;
  const pick = <T,>(fn: (a: T) => void, a: T) => () => (setMenu(null), fn(a));

  return (
    <div className="relative">
      {overlayHint && (
        <div className={`absolute left-0 ${flip ? "bottom-full mb-2" : "top-full mt-2"} flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 py-1 pr-1 pl-2.5 text-[12.5px] whitespace-nowrap text-amber-950 shadow`}>
          <Layers size={13} aria-hidden="true" /> This element is likely an overlay
          <button type="button" className="h-6 rounded-md bg-amber-900 px-2 text-[12px] font-semibold text-white hover:bg-amber-950" onClick={onOpenOverlay}>
            Open overlay editor
          </button>
        </div>
      )}
      <div role="toolbar" aria-label="Edit the selected element" className={shell} onKeyDown={toolbarKeys}>
        {hidden && (
          <span className="ml-1 mr-0.5 inline-flex items-center gap-1 rounded-md bg-canvas px-1.5 py-0.5 text-[11.5px] font-semibold text-ink-3">
            <EyeOff size={12} aria-hidden="true" /> Hidden
          </span>
        )}
        {isImage ? (
          <button type="button" className={tb} onClick={onReplaceImage} title="Replace image">
            <ImageUp size={15} aria-hidden="true" /> Replace image
          </button>
        ) : (
          <button type="button" className={tb} onClick={onEditText} disabled={!canEditText} title={canEditText ? "Edit text (Enter)" : "This element has no text to edit"}>
            <Type size={15} aria-hidden="true" /> Edit text
          </button>
        )}
        <button type="button" className={tb} disabled title="AI edit is coming soon" aria-label="AI edit (coming soon)">
          <Sparkles size={15} aria-hidden="true" />
        </button>
        <div className="relative">
          <button ref={advBtn} type="button" className={tb} aria-haspopup="menu" aria-expanded={menu === "advanced"} aria-label="Advanced edits" title="Advanced edits" onClick={() => setMenu(menu === "advanced" ? null : "advanced")}>
            <WandSparkles size={15} aria-hidden="true" />
          </button>
          {menu === "advanced" && (
            <div ref={advRef} role="menu" aria-label="Advanced edits" className={`${pop} left-0 w-64 ${menuBox}`}>
              <MenuItem icon={<Type size={15} />} label="Animate text" onSelect={pick(onAdvanced, "animate")} />
              <MenuItem icon={<Replace size={15} />} label="Find and replace" onSelect={pick(onAdvanced, "find")} />
              <MenuItem icon={<CalendarClock size={15} />} label="Up-to-date" onSelect={pick(onAdvanced, "uptodate")} />
              <MenuItem icon={<Table2 size={15} />} label="Table AI" hint="Soon" disabled />
              <button type="button" role="menuitemcheckbox" aria-checked={hovered} className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] text-ink-2 hover:bg-black/[0.04] focus:bg-black/[0.04] focus:outline-none" onClick={pick(onAdvanced, "hover")}>
                <MousePointer2 size={15} aria-hidden="true" />
                <span className="flex-1">Force hover state</span>
                {hovered && <Check size={14} className="text-accent" aria-hidden="true" />}
              </button>
              <MenuItem icon={<Link2 size={15} />} label="Tether position" onSelect={pick(onAdvanced, "tether")} />
              <MenuItem icon={<ArrowDownUp size={15} />} label="Sync element scroll" onSelect={pick(onAdvanced, "sync")} />
              <MenuItem icon={<Layers size={15} />} label="Overlay drilling" onSelect={pick(onAdvanced, "overlay")} />
              <MenuItem icon={<Film size={15} />} label="Embed video" onSelect={pick(onAdvanced, "embed")} />
            </div>
          )}
        </div>
        <button type="button" className={tb} onClick={onHtml} aria-label="Edit HTML" title="Edit HTML and style">
          <CodeXml size={15} aria-hidden="true" />
        </button>
        <div className="relative">
          <button ref={moreBtn} type="button" className={tb} aria-haspopup="menu" aria-expanded={menu === "more"} aria-label="More" title="More" onClick={() => setMenu(menu === "more" ? null : "more")}>
            <Ellipsis size={15} aria-hidden="true" />
          </button>
          {menu === "more" && (
            <div ref={moreRef} role="menu" aria-label="More" className={`${pop} right-0 w-60 ${menuBox}`}>
              <MenuItem icon={hidden ? <Eye size={15} /> : <EyeOff size={15} />} label={hidden ? "Show" : "Hide"} onSelect={pick(onMore, "hide")} />
              <MenuItem icon={<Droplets size={15} />} label="Blur" onSelect={pick(onMore, "blur")} />
              <MenuItem icon={<Eraser size={15} />} label="Redact" hint="Removes the text" onSelect={pick(onMore, "redact")} />
              <MenuItem icon={<Copy size={15} />} label="Duplicate" onSelect={pick(onMore, "duplicate")} />
              <MenuItem icon={<ImageIcon size={15} />} label="Background" onSelect={pick(onMore, "background")} />
              <MenuItem icon={<MoveVertical size={15} />} label="Scroll settings" onSelect={pick(onMore, "scroll")} />
              <div className="my-1 h-px bg-line" role="separator" />
              <MenuItem icon={<Trash2 size={15} />} label="Delete element" danger onSelect={pick(onMore, "delete")} />
            </div>
          )}
        </div>
        {sep}
        <button type="button" className={tb} disabled={!hasParent} onClick={onParent} aria-label="Select parent" title="Select parent (↑)">
          <ChevronUp size={16} aria-hidden="true" />
        </button>
        <button type="button" className={tb} disabled={!hasChild} onClick={onChild} aria-label="Select first child" title="Select first child (↓)">
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** While editing text inline: size, bold, italic, underline, colors, HTML, Done. */
export function TextBar({ style, onStyle, onHtml, onDone }: { style: { size: number; bold: boolean; italic: boolean; underline: boolean; color: string; background: string }; onStyle: (property: string, value: string | null) => void; onHtml: () => void; onDone: () => void }) {
  // Buttons keep the caret where it is (mousedown would move focus out of the text).
  const keep = (e: React.MouseEvent) => e.preventDefault();
  return (
    <div role="toolbar" aria-label="Text formatting" className={shell} onKeyDown={toolbarKeys}>
      <label className="flex items-center gap-1 pl-1 text-[12px] text-ink-3">
        <span className="sr-only">Font size</span>
        <input type="number" min={6} max={200} value={Math.round(style.size)} onChange={(e) => e.target.value && onStyle("font-size", `${Number(e.target.value)}px`)} className="h-8 w-14 rounded-md border border-line px-1.5 text-[13px] text-ink outline-none focus:border-accent" aria-label="Font size in pixels" />
        px
      </label>
      {sep}
      <button type="button" className={tb} aria-pressed={style.bold} aria-label="Bold" onMouseDown={keep} onClick={() => onStyle("font-weight", style.bold ? "400" : "700")}>
        <Bold size={15} aria-hidden="true" />
      </button>
      <button type="button" className={tb} aria-pressed={style.italic} aria-label="Italic" onMouseDown={keep} onClick={() => onStyle("font-style", style.italic ? "normal" : "italic")}>
        <Italic size={15} aria-hidden="true" />
      </button>
      <button type="button" className={tb} aria-pressed={style.underline} aria-label="Underline" onMouseDown={keep} onClick={() => onStyle("text-decoration-line", style.underline ? "none" : "underline")}>
        <Underline size={15} aria-hidden="true" />
      </button>
      {sep}
      <ColorPick label="Text color" value={style.color} onChange={(v) => onStyle("color", v)} icon={<span className="text-[13px] font-bold">A</span>} />
      <ColorPick label="Background color" value={style.background} onChange={(v) => onStyle("background-color", v)} icon={<span className="size-3 rounded-sm border border-black/20" style={{ background: style.background }} />} />
      {sep}
      <button type="button" className={tb} aria-label="Edit HTML" title="Edit HTML" onMouseDown={keep} onClick={onHtml}>
        <CodeXml size={15} aria-hidden="true" />
      </button>
      <button type="button" className="ml-1 inline-flex h-8 items-center rounded-lg bg-accent px-3 text-[13px] font-semibold text-accent-ink hover:brightness-110" onMouseDown={keep} onClick={onDone}>
        Done
      </button>
    </div>
  );
}

function ColorPick({ label, value, onChange, icon }: { label: string; value: string; onChange: (v: string) => void; icon: ReactNode }) {
  return (
    <label className={`${tb} relative cursor-pointer flex-col gap-0 px-2`} title={label}>
      {icon}
      <span className="h-[3px] w-4 rounded-full" style={{ background: value }} aria-hidden="true" />
      <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
    </label>
  );
}
