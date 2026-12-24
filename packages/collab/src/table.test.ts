import { describe, expect, it } from "vitest";
import { starterBlock } from "@carmia/schema";
import { addBlock, createDocState, editTable, readCourse, setBlockField, TABLE_MAX, Y, type TableEdit } from "./index.ts";

function table(rows: string[][]) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, createDocState({ id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks: [] }] }));
  const base = starterBlock("table");
  const id = addBlock(doc, "l", { ...base, content: { ...(base.content as object), rows: rows.map((cells, i) => ({ id: `r${i}`, cells })) } } as never);
  const read = () => (readCourse(doc).lessons[0]!.blocks[0]!.content as { rows: { id: string; cells: string[] }[] }).rows;
  return { doc, id, read, cells: () => read().map((r) => r.cells.join("|")), edit: (e: TableEdit) => editTable(doc, id, e) };
}
const abc = () => table([["a1", "b1", "c1"], ["a2", "b2", "c2"], ["a3", "b3", "c3"]]);

describe("table rows and columns", () => {
  it("adds, copies, moves, clears and removes rows anywhere", () => {
    const t = abc();
    t.edit({ on: "row", do: "insert", at: 1 });
    expect(t.cells()).toEqual(["a1|b1|c1", "||", "a2|b2|c2", "a3|b3|c3"]);
    t.edit({ on: "row", do: "remove", at: 1 });
    t.edit({ on: "row", do: "move", at: 2, to: 0 });
    expect(t.cells()).toEqual(["a3|b3|c3", "a1|b1|c1", "a2|b2|c2"]);
    expect(t.read()[0]!.id).toBe("r2"); // moved, not made again
    t.edit({ on: "row", do: "duplicate", at: 0 });
    expect(new Set(t.read().map((r) => r.id)).size).toBe(4);
    t.edit({ on: "row", do: "clear", at: 1 });
    expect(t.cells().slice(0, 2)).toEqual(["a3|b3|c3", "||"]);
  });
  it("adds, copies, moves, clears and removes columns anywhere", () => {
    const t = abc();
    t.edit({ on: "col", do: "insert", at: 1 });
    expect(t.cells()[0]).toBe("a1||b1|c1");
    t.edit({ on: "col", do: "remove", at: 1 });
    t.edit({ on: "col", do: "move", at: 0, to: 2 });
    expect(t.cells()).toEqual(["b1|c1|a1", "b2|c2|a2", "b3|c3|a3"]);
    t.edit({ on: "col", do: "duplicate", at: 2 });
    t.edit({ on: "col", do: "clear", at: 0 });
    expect(t.cells()[1]).toBe("|c2|a2|a2");
  });
  it("evens out rows of different lengths, so a column is one place in every row", () => {
    const t = table([["a", "b", "c"], ["d"]]);
    t.edit({ on: "col", do: "insert", at: 2 });
    expect(t.cells()).toEqual(["a|b||c", "d|||"]);
  });
  it("lays pasted cells over the table and grows it, up to its limits", () => {
    const t = abc();
    expect(t.edit({ do: "paste", row: 2, col: 2, cells: [["x", "y"], ["z", "w"]] })).toBe(true);
    expect(t.cells()).toEqual(["a1|b1|c1|", "a2|b2|c2|", "a3|b3|x|y", "||z|w"]);
    expect(t.edit({ do: "paste", row: 0, col: 0, cells: [Array.from({ length: 12 }, (_, i) => String(i))] })).toBe(false);
    expect(t.read()[0]!.cells).toHaveLength(TABLE_MAX.col);
    expect(t.edit({ do: "paste", row: 0, col: 0, cells: Array.from({ length: 90 }, () => ["n"]) })).toBe(false);
    expect(t.read()).toHaveLength(TABLE_MAX.row);
  });
  it("says no at the limits, and leaves the table alone", () => {
    const one = table([["only"]]);
    expect(() => one.edit({ on: "row", do: "remove", at: 0 })).toThrow("at least one row");
    expect(() => one.edit({ on: "col", do: "remove", at: 0 })).toThrow("at least one column");
    expect(() => one.edit({ on: "row", do: "remove", at: 4 })).toThrow("isn't there");
    const wide = table([Array.from({ length: 8 }, () => "x")]);
    expect(() => wide.edit({ on: "col", do: "insert", at: 0 })).toThrow("up to 8 columns");
    expect(one.cells()).toEqual(["only"]);
  });
  it("one change is one undo", () => {
    const t = abc();
    const undo = new Y.UndoManager(t.doc.getMap("course"), { captureTimeout: 0 });
    t.edit({ on: "col", do: "insert", at: 0 });
    undo.undo();
    expect(t.cells()).toEqual(["a1|b1|c1", "a2|b2|c2", "a3|b3|c3"]);
  });
  it("keeps what someone else types in another row at the same moment", () => {
    const t = abc();
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(t.doc));
    setBlockField(other, t.id, ["content", "rows", 2, "cells", 1], "theirs");
    t.edit({ on: "row", do: "remove", at: 0 });
    t.edit({ on: "row", do: "insert", at: 1 });
    Y.applyUpdate(t.doc, Y.encodeStateAsUpdate(other));
    expect(t.cells()).toEqual(["a2|b2|c2", "||", "a3|theirs|c3"]);
  });
});
