"use client";

import { BookmarkPlus, ClipboardCopy, ClipboardPaste, Copy, Paintbrush, Scissors, Trash2, X } from "lucide-react";
import { useState } from "react";

export interface ManageBlockActions {
  duplicate: () => void;
  remove: () => void;
  moveTo: (lessonId: string) => void;
  copyTo: (lessonId: string) => void;
  style: (style: Record<string, unknown>) => void;
  saveTemplate: () => void;
}

/** The block clipboard for the ticked blocks: paste goes after the last ticked one (or at the end of the lesson). */
export interface ManageClipboard {
  copy: () => void;
  cut: () => void;
  paste: () => void;
}

const SURFACES = [
  ["page", "Page"],
  ["subtle", "Subtle"],
  ["raised", "Raised"],
  ["brand-tint", "Brand tint"],
  ["brand", "Brand"],
  ["inverse", "Inverse"],
] as const;
const PADDING = ["none", "S", "M", "L", "XL"] as const;

/**
 * Rise's "Manage blocks": select several blocks, then duplicate, move or copy them to another lesson,
 * give them one style, save them as a template (to reuse in any course) or delete them. Each action is
 * one undo step.
 */
export function ManageBlocksBar({
  count, total, lessons, onSelectAll, onSelectNone, onDone, actions, clipboard,
}: {
  count: number; total: number; lessons: { id: string; title: string }[]; onSelectAll: () => void; onSelectNone: () => void; onDone: () => void; actions: ManageBlockActions;
  clipboard?: ManageClipboard;
}) {
  const [styleOpen, setStyleOpen] = useState(false);
  const [surface, setSurface] = useState("");
  const [padTop, setPadTop] = useState("");
  const [padBottom, setPadBottom] = useState("");
  const none = count === 0;
  const btn = "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold text-ink-2 hover:bg-black/[0.05] disabled:opacity-40 disabled:hover:bg-transparent";
  const select = "h-8 rounded-md border border-control bg-white px-2 text-[12.5px] font-semibold text-ink-2 disabled:opacity-40";
  return (
    <div role="toolbar" aria-label="Manage blocks" className="sticky top-2 z-20 mx-auto mb-3 flex max-w-[1180px] flex-wrap items-center gap-1 rounded-xl border border-line bg-white p-1.5 text-ink shadow-[0_8px_24px_-8px_rgb(0_0_0/0.25)]">
      <p className="px-2 text-[13px] font-semibold" aria-live="polite">
        {count} of {total} selected
      </p>
      <button type="button" className={btn} onClick={count === total ? onSelectNone : onSelectAll}>
        {count === total ? "Select none" : "Select all"}
      </button>
      <span className="mx-1 h-5 w-px bg-line" aria-hidden />
      {clipboard && (
        <>
          <button type="button" className={btn} disabled={none} onClick={clipboard.copy} aria-keyshortcuts="Control+C Meta+C" title="Copy to paste into any lesson or course (Ctrl+C)">
            <ClipboardCopy size={14} /> Copy
          </button>
          <button type="button" className={btn} disabled={none} onClick={clipboard.cut} aria-keyshortcuts="Control+X Meta+X" title="Cut (Ctrl+X)">
            <Scissors size={14} /> Cut
          </button>
          <button type="button" className={btn} onClick={clipboard.paste} aria-keyshortcuts="Control+V Meta+V" title="Paste after the last selected block, or at the end of the lesson (Ctrl+V)">
            <ClipboardPaste size={14} /> Paste
          </button>
        </>
      )}
      <button type="button" className={btn} disabled={none} onClick={actions.duplicate}>
        <Copy size={14} /> Duplicate
      </button>
      <select
        className={select}
        aria-label="Move selected blocks to lesson"
        disabled={none || lessons.length === 0}
        value=""
        onChange={(e) => e.target.value && actions.moveTo(e.target.value)}
      >
        <option value="">Move to…</option>
        {lessons.map((l) => (
          <option key={l.id} value={l.id}>
            {l.title || "Untitled lesson"}
          </option>
        ))}
      </select>
      <select
        className={select}
        aria-label="Copy selected blocks to lesson"
        disabled={none || lessons.length === 0}
        value=""
        onChange={(e) => e.target.value && actions.copyTo(e.target.value)}
      >
        <option value="">Copy to…</option>
        {lessons.map((l) => (
          <option key={l.id} value={l.id}>
            {l.title || "Untitled lesson"}
          </option>
        ))}
      </select>
      <div className="relative">
        <button type="button" className={btn} disabled={none} aria-expanded={styleOpen} onClick={() => setStyleOpen((o) => !o)}>
          <Paintbrush size={14} /> Style
        </button>
        {styleOpen && !none && (
          <div
            role="group"
            aria-label="Style for the selected blocks"
            className="absolute left-0 top-10 z-30 w-[260px] space-y-2 rounded-xl border border-line bg-white p-3 shadow-lg"
            onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setStyleOpen(false))}
          >
            <label className="block text-[12px] font-semibold text-ink-2">
              Background
              <select className={`${select} mt-1 w-full`} value={surface} onChange={(e) => setSurface(e.target.value)}>
                <option value="">Keep each block's</option>
                {SURFACES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["Padding top", padTop, setPadTop],
                  ["Padding bottom", padBottom, setPadBottom],
                ] as const
              ).map(([label, v, set]) => (
                <label key={label} className="block text-[12px] font-semibold text-ink-2">
                  {label}
                  <select className={`${select} mt-1 w-full`} value={v} onChange={(e) => set(e.target.value)}>
                    <option value="">Keep</option>
                    {PADDING.map((p) => (
                      <option key={p} value={p}>
                        {p === "none" ? "None" : p}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button
              type="button"
              className="btn-primary h-8 w-full text-[12.5px]"
              disabled={!surface && !padTop && !padBottom}
              onClick={() => {
                actions.style({
                  ...(surface ? { surface, background: null } : {}),
                  ...(padTop ? { paddingTop: padTop } : {}),
                  ...(padBottom ? { paddingBottom: padBottom } : {}),
                });
                setStyleOpen(false);
              }}
            >
              Apply to {count} block{count === 1 ? "" : "s"}
            </button>
          </div>
        )}
      </div>
      <button type="button" className={btn} disabled={none} onClick={actions.saveTemplate}>
        <BookmarkPlus size={14} /> Save as template
      </button>
      <button type="button" className={`${btn} hover:!bg-red-50 hover:!text-red-700`} disabled={none} onClick={actions.remove}>
        <Trash2 size={14} /> Delete
      </button>
      <span className="flex-1" />
      <button type="button" className={btn} onClick={onDone}>
        <X size={14} /> Done
      </button>
    </div>
  );
}
