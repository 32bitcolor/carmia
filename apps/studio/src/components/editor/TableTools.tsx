"use client";

import { TABLE_MAX, type TableEdit } from "@carmia/collab";
import type { Block } from "@carmia/schema";
import { ArrowDown, ArrowDownToLine, ArrowLeft, ArrowLeftToLine, ArrowRight, ArrowRightToLine, ArrowUp, ArrowUpToLine, Copy, Eraser, GripHorizontal, GripVertical, Plus, Trash2 } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cellHtml, clipboardCells } from "@/lib/table-cells";
import { CanvasMenu, type MenuItem } from "./CanvasMenu";

/** Change a table; false when it couldn't be (the editor says why). */
export type EditTable = (blockId: string, edit: TableEdit) => boolean;
const Ctx = createContext<EditTable | null>(null);
export const TableToolsProvider = Ctx.Provider;
export const useEditTable = () => useContext(Ctx);

/** A cell. `id` is its row's, so the tools stay with that row when a co-editor adds or removes others. */
type Spot = { row: number; col: number; id?: string };
const spotOf = (target: EventTarget | null): Spot | null => {
  const cell = (target as Element | null)?.closest?.<HTMLTableCellElement>("th, td");
  return cell ? { row: (cell.parentElement as HTMLTableRowElement).rowIndex, col: cell.cellIndex } : null;
};

/**
 * Row and column menus for the cell being pointed at or typed in, on the edges of the table. Alt+F10 in a cell goes to
 * them (as it does to the tools of most text editors), so Tab still goes from cell to cell. Cells pasted from a
 * spreadsheet fill the table from the cell they're pasted in.
 */
export function TableTools({ block, children }: { block: Block; children: ReactNode }) {
  const edit = useContext(Ctx);
  const root = useRef<HTMLDivElement>(null);
  const rowButton = useRef<HTMLButtonElement>(null);
  const colButton = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<Spot | null>(null);
  const [menu, setMenu] = useState<"row" | "col" | null>(null);
  const [box, setBox] = useState<{ row: DOMRect; col: DOMRect; table: DOMRect; shown: boolean; rtl: boolean } | null>(null);
  const rows = (block.content as { rows: { id: string; cells: string[] }[] }).rows;
  const width = Math.max(1, ...rows.map((r) => r.cells.length));
  // Where that cell's row is now: gone with its tools (and their open menu) if someone deleted it.
  const found = at ? (at.id === undefined ? at.row : rows.findIndex((r) => r.id === at.id)) : -1;
  const [spotRow, spotCol] = [found, at?.col ?? 0];
  const spot = useMemo<Spot | null>(() => (spotRow >= 0 && spotCol < width ? { row: spotRow, col: spotCol } : null), [spotRow, spotCol, width]);
  const latest = useRef(rows);
  latest.current = rows;
  const setSpot = useCallback((s: Spot | null) => setAt(s && { ...s, id: latest.current[s.row]?.id }), []);

  const table = () => root.current?.querySelector("table") ?? null;
  const cellAt = (s: Spot) => table()?.rows[s.row]?.cells[s.col] ?? null;
  const type = (s: Spot) => cellAt(s)?.querySelector<HTMLElement>("[contenteditable]")?.focus();

  // Where the row and column are, in the wrapper's own pixels (a deck's slide is zoomed).
  const measure = useCallback(() => {
    const host = root.current, t = host?.querySelector("table");
    const cell = spot && t?.rows[spot.row]?.cells[spot.col];
    if (!host || !t || !cell) return setBox(null);
    const o = host.getBoundingClientRect(), scale = o.width / (host.offsetWidth || 1) || 1;
    const rel = (r: DOMRect) => new DOMRect((r.x - o.x) / scale, (r.y - o.y) / scale, r.width / scale, r.height / scale);
    const [row, col] = [rel(cell.parentElement!.getBoundingClientRect()), rel(cell.getBoundingClientRect())];
    const first = rel(t.rows[0]!.getBoundingClientRect()), last = rel(t.rows[t.rows.length - 1]!.getBoundingClientRect());
    const grid = new DOMRect(0, first.y, host.offsetWidth, last.bottom - first.y);
    // A wide table scrolls sideways: a column out of view has no button.
    setBox({ row, col, table: grid, shown: col.x + col.width / 2 > 0 && col.x + col.width / 2 < host.offsetWidth, rtl: getComputedStyle(t).direction === "rtl" });
  }, [spot]);
  useLayoutEffect(measure, [measure, rows]);
  useEffect(() => {
    const host = root.current;
    if (!host || !spot) return;
    const watch = new ResizeObserver(measure);
    watch.observe(host);
    if (table()) watch.observe(table()!);
    host.addEventListener("scroll", measure, true);
    return () => (watch.disconnect(), host.removeEventListener("scroll", measure, true));
  }, [spot, measure]);

  // After a change, type on: the cursor goes to the row or column it made or moved, once that's on the page.
  const next = useRef<Spot | null>(null);
  useEffect(() => {
    if (!next.current) return;
    const s = { row: Math.min(next.current.row, rows.length - 1), col: Math.min(next.current.col, width - 1) };
    next.current = null;
    setSpot(s);
    requestAnimationFrame(() => type(s));
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!edit) return children;
  const change = (e: TableEdit, then: Spot) => {
    next.current = then;
    if (!edit(block.id, e)) return void (next.current = null);
    // Nothing to change (an empty row cleared): type on here, rather than wait and be moved by someone else's change.
    setTimeout(() => {
      if (next.current !== then) return;
      next.current = null;
      type(then);
    }, 250);
  };
  const focused = () => (root.current?.contains(document.activeElement) ? spotOf(document.activeElement) : null);
  const { row = 0, col = 0 } = spot ?? {};
  const [moreRows, moreCols] = [rows.length < TABLE_MAX.row, width < TABLE_MAX.col];
  const size = 14;
  const rtl = !!box?.rtl;
  const [BeforeLine, AfterLine, Back, Forward] = rtl ? [ArrowRightToLine, ArrowLeftToLine, ArrowRight, ArrowLeft] : [ArrowLeftToLine, ArrowRightToLine, ArrowLeft, ArrowRight];
  const rowItems: MenuItem[] = [
    { label: "Insert row above", icon: <ArrowUpToLine size={size} />, disabled: !moreRows, run: () => change({ on: "row", do: "insert", at: row }, { row, col }) },
    { label: "Insert row below", icon: <ArrowDownToLine size={size} />, disabled: !moreRows, run: () => change({ on: "row", do: "insert", at: row + 1 }, { row: row + 1, col }) },
    { label: "Duplicate row", icon: <Copy size={size} />, disabled: !moreRows, run: () => change({ on: "row", do: "duplicate", at: row }, { row: row + 1, col }) },
    { label: "Move row up", icon: <ArrowUp size={size} />, disabled: row === 0, group: true, run: () => change({ on: "row", do: "move", at: row, to: row - 1 }, { row: row - 1, col }) },
    { label: "Move row down", icon: <ArrowDown size={size} />, disabled: row >= rows.length - 1, run: () => change({ on: "row", do: "move", at: row, to: row + 1 }, { row: row + 1, col }) },
    { label: "Clear row", icon: <Eraser size={size} />, group: true, run: () => change({ on: "row", do: "clear", at: row }, { row, col }) },
    { label: "Delete row", icon: <Trash2 size={size} />, danger: true, disabled: rows.length === 1, run: () => change({ on: "row", do: "remove", at: row }, { row, col }) },
  ];
  const colItems: MenuItem[] = [
    { label: "Insert column before", icon: <BeforeLine size={size} />, disabled: !moreCols, run: () => change({ on: "col", do: "insert", at: col }, { row, col }) },
    { label: "Insert column after", icon: <AfterLine size={size} />, disabled: !moreCols, run: () => change({ on: "col", do: "insert", at: col + 1 }, { row, col: col + 1 }) },
    { label: "Duplicate column", icon: <Copy size={size} />, disabled: !moreCols, run: () => change({ on: "col", do: "duplicate", at: col }, { row, col: col + 1 }) },
    { label: "Move column back", icon: <Back size={size} />, disabled: col === 0, group: true, run: () => change({ on: "col", do: "move", at: col, to: col - 1 }, { row, col: col - 1 }) },
    { label: "Move column forward", icon: <Forward size={size} />, disabled: col >= width - 1, run: () => change({ on: "col", do: "move", at: col, to: col + 1 }, { row, col: col + 1 }) },
    { label: "Clear column", icon: <Eraser size={size} />, group: true, run: () => change({ on: "col", do: "clear", at: col }, { row, col }) },
    { label: "Delete column", icon: <Trash2 size={size} />, danger: true, disabled: width === 1, run: () => change({ on: "col", do: "remove", at: col }, { row, col }) },
  ];
  const mark = box && menu && (menu === "row" ? new DOMRect(0, box.row.y, box.table.width, box.row.height) : new DOMRect(Math.max(0, box.col.x), box.table.y, box.col.width, box.table.height));

  return (
    <div
      ref={root}
      className="ed-table"
      onPointerOver={(e) => {
        if (e.pointerType !== "mouse" || menu) return;
        const s = spotOf(e.target);
        if (s && (s.row !== spot?.row || s.col !== spot.col)) setSpot(s);
      }}
      onPointerLeave={() => !menu && !root.current?.querySelector(".ed-table__tools :focus") && setSpot(focused())}
      onFocusCapture={(e) => {
        const s = spotOf(e.target);
        if (s) setSpot(s);
      }}
      onBlurCapture={(e) => !menu && !e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.matches(":hover") && setSpot(null)}
      onKeyDownCapture={(e) => {
        if (e.key === "F10" && e.altKey && spotOf(e.target)) {
          e.preventDefault();
          e.stopPropagation();
          setSpot(spotOf(e.target));
          rowButton.current?.focus();
        }
      }}
      onPasteCapture={(e) => {
        const at = spotOf(e.target);
        const cells = at && clipboardCells(e.clipboardData);
        if (!cells) return;
        e.preventDefault();
        e.stopPropagation();
        change({ do: "paste", ...at, cells: cells.slice(0, TABLE_MAX.row + 1).map((r) => r.slice(0, TABLE_MAX.col + 1).map(cellHtml)) }, at); // one over: enough to say some didn't fit
      }}
    >
      {children}
      {box && spot && (
        <div
          className="ed-table__tools"
          onKeyDown={(e) => {
            if (menu) return;
            const other = e.target === rowButton.current ? colButton.current : rowButton.current;
            if (/^Arrow/.test(e.key)) (e.preventDefault(), e.stopPropagation(), other?.focus());
            if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), type(spot));
          }}
        >
          {mark && <span className="ed-table__mark" aria-hidden style={{ left: mark.x, top: mark.y, width: mark.width, height: mark.height }} />}
          <span className="ed-table__at ed-table__at--row" data-rtl={rtl || undefined} style={{ left: rtl ? box.table.width : 0, top: box.row.y + box.row.height / 2 }}>
            <CanvasMenu buttonRef={rowButton} tabIndex={-1} label={`Row ${row + 1} options`} menuLabel={`Row ${row + 1}`} className="ed-table__grip" icon={<GripVertical size={14} />} items={rowItems} width={220} onOpen={(o) => setMenu((m) => (o ? "row" : m === "row" ? null : m))} />
          </span>
          {box.shown && (
            <span className="ed-table__at ed-table__at--col" style={{ left: box.col.x + box.col.width / 2, top: box.table.y }}>
              <CanvasMenu buttonRef={colButton} tabIndex={-1} label={`Column ${col + 1} options`} menuLabel={`Column ${col + 1}`} className="ed-table__grip ed-table__grip--col" icon={<GripHorizontal size={14} />} items={colItems} width={220} onOpen={(o) => setMenu((m) => (o ? "col" : m === "col" ? null : m))} />
            </span>
          )}
          {moreRows && (
            <span className="ed-table__at" style={{ left: box.table.width / 2, top: box.table.bottom }}>
              <button type="button" tabIndex={-1} className="ed-table__add" aria-label="Add a row at the end" title="Add a row at the end" onClick={() => change({ on: "row", do: "insert", at: rows.length }, { row: rows.length, col: 0 })}>
                <Plus size={14} strokeWidth={2.5} />
              </button>
            </span>
          )}
          {moreCols && (
            <span className="ed-table__at" style={{ left: rtl ? 0 : box.table.width, top: box.table.y + box.table.height / 2 }}>
              <button type="button" tabIndex={-1} className="ed-table__add" aria-label="Add a column at the end" title="Add a column at the end" onClick={() => change({ on: "col", do: "insert", at: width }, { row: 0, col: width })}>
                <Plus size={14} strokeWidth={2.5} />
              </button>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
