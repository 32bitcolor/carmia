import * as Y from "yjs";
import { mutateBlock, newId } from "./index.ts";

/** The most a table holds (as in its schema). */
export const TABLE_MAX = { row: 60, col: 8 } as const;

/** One change to a table's rows or columns. Positions count from 0, the header row included. */
export type TableEdit =
  | { on: "row" | "col"; do: "insert" | "remove" | "duplicate" | "clear"; at: number }
  | { on: "row" | "col"; do: "move"; at: number; to: number }
  /** Cells (rich text) laid over the table from this one; it grows to hold them, as far as it can. */
  | { do: "paste"; row: number; col: number; cells: string[][] };

type Row = Y.Map<unknown>;
const cellsOf = (row: Row) => row.get("cells") as Y.Array<string>;
function newRow(cells: string[]): Row {
  const row = new Y.Map<unknown>();
  row.set("id", newId());
  row.set("cells", Y.Array.from(cells));
  return row;
}

/**
 * Change a table block's rows or columns in one transaction, touching only what changes: a co-editor typing in another
 * cell keeps their words. Returns false when some pasted cells didn't fit.
 */
export function editTable(doc: Y.Doc, blockId: string, edit: TableEdit): boolean {
  let whole = true;
  mutateBlock(doc, blockId, (block) => {
    const rows = (block.get("content") as Y.Map<unknown>).get("rows");
    if (!(rows instanceof Y.Array)) throw new Error("That block isn't a table.");
    const all = () => rows.toArray() as Row[];
    let width = Math.max(1, ...all().map((r) => cellsOf(r).length));
    /** Every row as wide as the table, so a column is the same place in each. */
    const square = () => all().forEach((r) => { const c = cellsOf(r); if (c.length < width) c.push(Array<string>(width - c.length).fill("")); });
    const set = (r: Row, col: number, html: string) => {
      const c = cellsOf(r);
      if (c.get(col) === html) return;
      c.delete(col, 1);
      c.insert(col, [html]);
    };
    square();
    if (edit.do === "paste") {
      const wide = Math.max(0, ...edit.cells.map((r) => r.length));
      const [tall, across] = [Math.min(TABLE_MAX.row, edit.row + edit.cells.length), Math.min(TABLE_MAX.col, edit.col + wide)];
      whole = tall === edit.row + edit.cells.length && across === edit.col + wide;
      width = Math.max(width, across);
      square();
      if (rows.length < tall) rows.push(Array.from({ length: tall - rows.length }, () => newRow(Array<string>(width).fill(""))));
      const now = all();
      edit.cells.forEach((line, i) => line.forEach((html, j) => edit.row + i < tall && edit.col + j < across && set(now[edit.row + i]!, edit.col + j, html)));
      return;
    }
    const count = edit.on === "row" ? rows.length : width;
    const { at } = edit;
    if (at < 0 || at > count || (edit.do !== "insert" && at === count)) throw new Error("That part of the table isn't there any more.");
    if ((edit.do === "insert" || edit.do === "duplicate") && count >= TABLE_MAX[edit.on]) throw new Error(`A table has up to ${TABLE_MAX[edit.on]} ${edit.on === "row" ? "rows" : "columns"}.`);
    if (edit.do === "remove" && count === 1) throw new Error(`A table needs at least one ${edit.on === "row" ? "row" : "column"}.`);
    const to = edit.do === "move" ? Math.max(0, Math.min(count - 1, edit.to)) : at;
    if (edit.on === "row") {
      const words = at < count ? cellsOf(all()[at]!).toArray() : [];
      if (edit.do === "insert") rows.insert(at, [newRow(Array<string>(width).fill(""))]);
      else if (edit.do === "duplicate") rows.insert(at + 1, [newRow(words)]);
      else if (edit.do === "remove") rows.delete(at, 1);
      else if (edit.do === "clear") words.forEach((_, c) => set(all()[at]!, c, ""));
      else if (to !== at) {
        const id = all()[at]!.get("id");
        rows.delete(at, 1);
        const moved = newRow(words);
        moved.set("id", id);
        rows.insert(to, [moved]);
      }
      return;
    }
    for (const r of all()) {
      const c = cellsOf(r);
      const word = at < count ? c.get(at) : "";
      if (edit.do === "insert") c.insert(at, [""]);
      else if (edit.do === "duplicate") c.insert(at + 1, [word]);
      else if (edit.do === "remove") c.delete(at, 1);
      else if (edit.do === "clear") set(r, at, "");
      else if (to !== at) (c.delete(at, 1), c.insert(to, [word]));
    }
  });
  return whole;
}
