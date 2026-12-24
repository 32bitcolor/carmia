import { describe, expect, it } from "vitest";
import { createDocState, deleteLesson, duplicateLesson, moveLesson, readCourse, Y } from "./index.ts";

describe("a lesson that isn't there any more", () => {
  const load = () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, createDocState({ id: "c", title: "T", lessons: ["a", "b", "c"].map((id) => ({ id, title: id, blocks: [] })) }));
    return doc;
  };
  it("can't be deleted, moved or copied, and no other lesson is touched", () => {
    for (const act of [(d: Y.Doc) => deleteLesson(d, "gone"), (d: Y.Doc) => moveLesson(d, "gone", 0), (d: Y.Doc) => void duplicateLesson(d, "gone")]) {
      const doc = load();
      expect(() => act(doc)).toThrow("No lesson gone");
      expect(readCourse(doc).lessons.map((l) => l.id)).toEqual(["a", "b", "c"]);
    }
  });
});
