"use client";

/**
 * The canvas editor's left column: Layers (visual stacking) and Reading order
 * (what screen readers read and Tab reaches, in order) side by side as tabs.
 * The reading order list reorders by drag, by the move buttons, or with
 * Alt + Up/Down on a row; Reset goes back to the visual order.
 */
import { elementName, hiddenOn, moveInReadingOrder, readingOrderInfo, type CanvasDevice } from "@carmia/schema";
import { ArrowDown, ArrowUp, GripVertical, Info, RotateCcw } from "lucide-react";
import { useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import type { FormOps } from "../SchemaForm";
import { CanvasLayers } from "./CanvasPanels";
import { KIND_ICON, KIND_LABEL, type Content } from "./canvas-model";

export type SideTab = "layers" | "order";

const icon = "grid size-7 place-items-center rounded text-ink-3 hover:bg-black/5 disabled:opacity-30";
const tabBtn = (on: boolean) => `-mb-px border-b-2 px-1.5 pb-2 text-[12.5px] font-semibold ${on ? "border-accent text-ink" : "border-transparent text-ink-3 hover:text-ink-2"}`;

export function CanvasSidePanel({
  tab, setTab, content, device, selected, readOnly, ops, onSelect, restack,
}: {
  tab: SideTab; setTab: (t: SideTab) => void; content: Content; device: CanvasDevice; selected: string | null; readOnly: boolean; ops: FormOps; onSelect: (id: string) => void; restack: (id: string, by: number) => void;
}) {
  const tabs: [SideTab, string][] = [["layers", "Layers"], ["order", "Reading order"]];
  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = tab === "layers" ? "order" : "layers";
    setTab(next);
    document.getElementById(`cv-side-tab-${next}`)?.focus();
  };
  return (
    <aside aria-label="Layers and reading order" className="flex min-h-0 flex-col border-r border-line">
      <div role="tablist" aria-label="Element order" className="flex gap-2 border-b border-line px-3 pt-2" onKeyDown={onTabKey}>
        {tabs.map(([t, label]) => (
          <button key={t} id={`cv-side-tab-${t}`} type="button" role="tab" aria-selected={tab === t} aria-controls={tab === t ? `cv-side-panel-${t}` : undefined} tabIndex={tab === t ? 0 : -1} className={tabBtn(tab === t)} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </div>
      <div id={`cv-side-panel-${tab}`} role="tabpanel" aria-labelledby={`cv-side-tab-${tab}`} className="flex min-h-0 flex-1 flex-col">
        {tab === "layers" ? (
          <CanvasLayers content={content} device={device} selected={selected} readOnly={readOnly} ops={ops} onSelect={onSelect} restack={restack} />
        ) : (
          <CanvasReadingOrder content={content} device={device} selected={selected} readOnly={readOnly} ops={ops} onSelect={onSelect} />
        )}
      </div>
    </aside>
  );
}

/** The reading order list: numbered, first read first. */
export function CanvasReadingOrder({ content, device, selected, readOnly, ops, onSelect }: { content: Content; device: CanvasDevice; selected: string | null; readOnly: boolean; ops: FormOps; onSelect: (id: string) => void }) {
  const info = useMemo(() => readingOrderInfo(content), [content]);
  const [announce, setAnnounce] = useState("");
  const [drag, setDrag] = useState<{ id: string; over: number | null } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const n = info.items.length;
  const decorative = content.elements.length - n;
  const nameOf = (id: string) => {
    const i = content.elements.findIndex((e) => e.id === id);
    return i < 0 ? "" : elementName(content.elements[i]!, i);
  };

  const move = (id: string, to: number, focus?: "up" | "down" | "row") => {
    if (readOnly) return;
    const next = moveInReadingOrder(content, id, to);
    ops.set(["content", "focusOrder"], next);
    const at = next.indexOf(id);
    setAnnounce(`${nameOf(id)} moved to ${at + 1} of ${next.length}.`);
    // Keep focus on what the author was using; a move button that just became disabled hands it to the row.
    requestAnimationFrame(() => {
      const row = list.current?.querySelector<HTMLElement>(`[data-order-item="${CSS.escape(id)}"]`);
      const want = focus && focus !== "row" ? row?.querySelector<HTMLButtonElement>(`[data-move="${focus}"]`) : null;
      (want && !want.disabled ? want : row?.querySelector<HTMLElement>("[data-order-row]"))?.focus();
    });
  };
  const reset = () => {
    ops.set(["content", "focusOrder"], undefined);
    setAnnounce("Reading order reset to the visual order: top to bottom, then left to right.");
  };
  const keepNew = () => {
    ops.set(["content", "focusOrder"], info.items.map((x) => x.element.id));
    setAnnounce("New elements kept at the end of the reading order.");
  };

  const onRowKey = (e: KeyboardEvent, id: string, i: number) => {
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const to = e.key === "ArrowUp" ? i - 1 : i + 1;
    if (to >= 0 && to < n) move(id, to, "row");
  };
  const onDragOver = (e: DragEvent, i: number) => {
    if (!drag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const over = e.clientY < r.top + r.height / 2 ? i : i + 1;
    if (over !== drag.over) setDrag({ ...drag, over });
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    if (!drag || drag.over === null) return setDrag(null);
    const from = info.items.findIndex((x) => x.element.id === drag.id);
    const to = drag.over > from ? drag.over - 1 : drag.over;
    if (to !== from) move(drag.id, to);
    setDrag(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="px-3 pb-2 pt-2.5 text-[12px] leading-snug text-ink-3">The order screen readers read the canvas and <kbd>Tab</kbd> moves through it. It doesn&rsquo;t change how the canvas looks.</p>
      <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2">
        <span className="whitespace-nowrap text-[11.5px] font-semibold text-ink-2" data-reading-order-mode={info.custom ? "custom" : "visual"}>
          {info.custom ? (info.matchesVisual ? "Custom (same as visual)" : "Custom order") : "Visual order"}
        </span>
        {!readOnly && (
          <button type="button" className="btn-ghost ml-auto h-7 whitespace-nowrap border border-line px-2 text-[11.5px]" disabled={!info.custom} onClick={reset} title="Top to bottom, then left to right">
            <RotateCcw size={12} /> Reset to visual order
          </button>
        )}
      </div>
      {info.fresh.length > 0 && (
        <div className="mx-2 mb-2 flex gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-[12px] leading-snug text-amber-900" data-reading-order-hint>
          <Info size={13} className="mt-0.5 shrink-0" aria-hidden />
          <div>
            {info.fresh.length === 1 ? `“${nameOf(info.fresh[0]!)}” is new, so it's read last.` : `${info.fresh.length} new elements are read last.`} Move {info.fresh.length === 1 ? "it" : "them"} where {info.fresh.length === 1 ? "it belongs" : "they belong"}
            {!readOnly && (
              <>
                , or{" "}
                <button type="button" className="font-semibold underline" onClick={keepNew}>
                  keep {info.fresh.length === 1 ? "it" : "them"} last
                </button>
              </>
            )}
            .
          </div>
        </div>
      )}
      <ol ref={list} aria-label="Reading order, first read first" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1.5 pb-3" onDragLeave={(e) => e.currentTarget === e.target && drag && setDrag({ ...drag, over: null })}>
        {info.items.map(({ element: e, layer, fresh }, i) => {
          const I = KIND_ICON[e.kind];
          const on = selected === e.id;
          const name = elementName(e, layer);
          const off = hiddenOn(e, content, device);
          const line = drag && drag.over !== null ? (drag.over === i ? "before" : drag.over === n && i === n - 1 ? "after" : null) : null;
          return (
            <li
              key={e.id}
              data-order-item={e.id}
              draggable={!readOnly}
              onDragStart={(ev) => {
                ev.dataTransfer.effectAllowed = "move";
                ev.dataTransfer.setData("text/plain", e.id);
                setDrag({ id: e.id, over: null });
              }}
              onDragEnd={() => setDrag(null)}
              onDragOver={(ev) => onDragOver(ev, i)}
              onDrop={onDrop}
              className={`group relative flex items-center gap-0.5 rounded-md ${on ? "bg-accent/10" : "hover:bg-black/[0.03]"} ${drag?.id === e.id ? "opacity-50" : ""}`}
            >
              {line && <span aria-hidden className={`pointer-events-none absolute inset-x-1 h-0.5 rounded bg-accent ${line === "before" ? "-top-px" : "-bottom-px"}`} />}
              {!readOnly && <GripVertical size={13} aria-hidden className="ml-0.5 shrink-0 cursor-grab text-ink-3" />}
              <button
                type="button"
                data-order-row
                aria-pressed={on}
                aria-keyshortcuts={readOnly ? undefined : "Alt+ArrowUp Alt+ArrowDown"}
                className="flex min-w-0 flex-1 items-center gap-1.5 px-1 py-1.5 text-left text-[12.5px]"
                onClick={() => onSelect(e.id)}
                onKeyDown={(ev) => onRowKey(ev, e.id, i)}
              >
                <span aria-hidden className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-ink px-1 text-[10.5px] font-bold tabular-nums text-white">{i + 1}</span>
                <I size={13} aria-hidden className="shrink-0 text-ink-3" />
                {/* The name comes from the visible text (label in name); the list already says "n of N". */}
                <span className={`truncate ${e.hidden || off ? "text-ink-3 italic" : ""}`} title={name}>
                  {name}
                </span>
                <span className="sr-only">{`, ${KIND_LABEL[e.kind].toLowerCase()}${e.hidden ? ", starts hidden" : ""}`}</span>
                {fresh && <span className="ml-auto shrink-0 rounded bg-amber-100 px-1 text-[10.5px] font-semibold text-amber-900">New</span>}
                {!fresh && off && <span className="ml-auto shrink-0 text-[10.5px] text-ink-3">not on {device}</span>}
              </button>
              {!readOnly && (
                <>
                  <button type="button" data-move="up" className={icon} aria-label={`Move ${name} earlier`} disabled={i === 0} onClick={() => move(e.id, i - 1, "up")}>
                    <ArrowUp size={13} />
                  </button>
                  <button type="button" data-move="down" className={icon} aria-label={`Move ${name} later`} disabled={i === n - 1} onClick={() => move(e.id, i + 1, "down")}>
                    <ArrowDown size={13} />
                  </button>
                </>
              )}
            </li>
          );
        })}
        {n === 0 && <li className="px-2 py-6 text-center text-[12.5px] text-ink-3">Nothing for screen readers to read yet.</li>}
      </ol>
      <div className="border-t border-line px-3 py-2 text-[11.5px] leading-snug text-ink-3">
        {!readOnly && n > 1 && <p>
            Drag a row, or select it and press{" "}
            <span className="whitespace-nowrap">
              <kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd>
            </span>
            .
          </p>}
        {decorative > 0 && (
          <p>
            {decorative} decorative element{decorative === 1 ? " is" : "s are"} skipped by screen readers (unlabeled lines and icons, decorative images, empty shapes).
          </p>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
