"use client";

/** The kit's item lists: rows with picture and words, drag to reorder, a row menu, edit in place, paste a list. */
import { ArrowDown, ArrowUp, ClipboardPaste, Copy, GripVertical, MoreHorizontal, Plus, Trash2, X } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { itemsFromLines, pasteKey } from "@/lib/form-items";
import type { Path } from "../SchemaForm";
import { freshIds, inputCls, schemaAt, usePanel, valueAt } from "./kit-base";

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
  const items = (valueAt(block.content, rel) ?? []) as T[];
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
