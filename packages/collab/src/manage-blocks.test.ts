import type { CourseInput } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import golden from "../../../examples/golden/the-art-of-feedback.json";
import { Y, copyBlocks, createDocState, deleteBlocks, duplicateBlocks, moveBlocks, readCourse, styleBlocks } from "./index.ts";

const load = () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, createDocState(golden as CourseInput));
  return doc;
};
const ids = (doc: Y.Doc, l: number) => readCourse(doc).lessons[l]!.blocks.map((b) => b.id);

describe("manage blocks", () => {
  it("duplicates a selection, in course order, after the last selected block, as one undo step", () => {
    const doc = load();
    const before = ids(doc, 0);
    const um = new Y.UndoManager(doc.getMap("course"));
    const fresh = duplicateBlocks(doc, [before[2]!, before[0]!]);
    const after = ids(doc, 0);
    expect(after.length).toBe(before.length + 2);
    expect(after.slice(3, 5)).toEqual(fresh);
    const c = readCourse(doc).lessons[0]!.blocks;
    expect(c[3]!.type).toBe(c[0]!.type);
    expect(c[4]!.type).toBe(c[2]!.type);
    um.undo();
    expect(ids(doc, 0)).toEqual(before);
  });

  it("deletes several blocks at once", () => {
    const doc = load();
    const before = ids(doc, 0);
    expect(deleteBlocks(doc, [before[1]!, before[0]!, "nope"])).toBe(2);
    expect(ids(doc, 0)).toEqual(before.slice(2));
  });

  it("moves blocks to the end of another lesson, keeping their order", () => {
    const doc = load();
    const [a, b0, c] = ids(doc, 0);
    const target = ids(doc, 1);
    moveBlocks(doc, [c!, a!], readCourse(doc).lessons[1]!.id);
    expect(ids(doc, 1)).toEqual([...target, a, c]);
    expect(ids(doc, 0)[0]).toBe(b0);
  });

  it("copies blocks to another lesson with fresh ids", () => {
    const doc = load();
    const [a] = ids(doc, 0);
    const [copy] = copyBlocks(doc, [a!], readCourse(doc).lessons[1]!.id);
    expect(copy).not.toBe(a);
    expect(ids(doc, 1).at(-1)).toBe(copy);
    expect(ids(doc, 0)[0]).toBe(a);
  });

  it("applies one style to many, and clears a custom background", () => {
    const doc = load();
    const [a, b] = ids(doc, 0);
    styleBlocks(doc, [a!, b!], { surface: "subtle", paddingTop: "L", background: null });
    const blocks = readCourse(doc).lessons[0]!.blocks;
    expect(blocks.slice(0, 2).map((x) => [x.style.surface, x.style.paddingTop, x.style.background])).toEqual([
      ["subtle", "L", undefined],
      ["subtle", "L", undefined],
    ]);
  });
});
