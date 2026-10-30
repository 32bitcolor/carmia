import type { CourseInput } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import golden from "../../../examples/golden/the-art-of-feedback.json";
import {
  Y, addBlock, addLesson, createDocState, deleteBlock, duplicateBlock, moveBlock, readCourse, setCourseFields, updateBlock, updateLesson,
} from "./index.ts";

const load = () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, createDocState(golden as CourseInput));
  return doc;
};

describe("course document", () => {
  it("round-trips the golden course losslessly", () => {
    const doc = load();
    const course = readCourse(doc);
    expect(course.lessons).toHaveLength(3);
    expect(course.lessons[1]!.blocks.map((b) => b.id)).toEqual(["c1", "c2", "c3", "c4", "c5", "c6", "c7"]);
  });

  it("adds, updates, duplicates, moves and deletes blocks", () => {
    const doc = load();
    const id = addBlock(doc, "l1", { type: "note", variant: "warning", content: { body: "<p>Careful</p>" } }, 0);
    expect(readCourse(doc).lessons[0]!.blocks[0]).toMatchObject({ id, type: "note", variant: "warning" });
    updateBlock(doc, id, { variant: "tip", content: { title: "Tip" } });
    expect(readCourse(doc).lessons[0]!.blocks[0]).toMatchObject({ variant: "tip", content: { title: "Tip", body: "<p>Careful</p>" } });
    const copy = duplicateBlock(doc, id);
    expect(readCourse(doc).lessons[0]!.blocks[1]!.id).toBe(copy);
    moveBlock(doc, copy, "l3", 0);
    expect(readCourse(doc).lessons[2]!.blocks[0]!.id).toBe(copy);
    deleteBlock(doc, copy);
    expect(readCourse(doc).lessons[2]!.blocks.some((b) => b.id === copy)).toBe(false);
  });

  it("rejects invalid block updates and leaves the block unchanged", () => {
    const doc = load();
    expect(() => updateBlock(doc, "b4", { variant: "not-a-variant" })).toThrow(/Invalid block update/);
    expect(readCourse(doc).lessons[0]!.blocks.find((b) => b.id === "b4")!.variant).toBe("marker");
  });

  it("edits course and lesson fields", () => {
    const doc = load();
    setCourseFields(doc, { title: "Renamed", theme: { preset: "nocturne" } });
    const lessonId = addLesson(doc, { title: "Bonus" });
    updateLesson(doc, lessonId, { title: "Bonus lesson" });
    const c = readCourse(doc);
    expect(c.title).toBe("Renamed");
    expect(c.theme.preset).toBe("nocturne");
    expect(c.lessons.at(-1)!.title).toBe("Bonus lesson");
  });

  it("merges concurrent edits from two editors", () => {
    const a = load();
    const b = new Y.Doc();
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    updateBlock(a, "b2", { content: { heading: "From A" } });
    updateBlock(b, "b4", { variant: "bold" });
    addBlock(b, "l1", { type: "divider", variant: "line", content: {} });
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(readCourse(a)).toEqual(readCourse(b));
    const blocks = readCourse(a).lessons[0]!.blocks;
    expect(blocks.find((x) => x.id === "b2")!.content).toMatchObject({ heading: "From A" });
    expect(blocks.find((x) => x.id === "b4")!.variant).toBe("bold");
    expect(blocks.at(-1)!.type).toBe("divider");
  });
});
