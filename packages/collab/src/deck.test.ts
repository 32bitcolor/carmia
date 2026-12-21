import type { CourseInput } from "@carmia/schema";
import { describe, expect, it } from "vitest";
import golden from "../../../examples/golden/the-art-of-feedback.json";
import { Y, addBlockToSlide, addSlide, createDocState, deleteBlockInSlide, deleteSlide, duplicateBlockInSlide, duplicateSlide, lessonSlides, moveBlockInSlide, moveSlide, readCourse, setSlideNotes, slideNotesOf, updateBlock } from "./index.ts";

// Lesson 0 of the golden course: image, text, stats, statement, image, list, quote, continue, accordion, note.
const load = () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, createDocState({ ...(golden as CourseInput), format: "deck" }));
  return doc;
};
const lesson = (doc: Y.Doc, l = 0) => readCourse(doc).lessons[l]!;
const slides = (doc: Y.Doc, l = 0) => lessonSlides(lesson(doc, l).blocks).map((s) => s.ids);
const ids = (doc: Y.Doc, l = 0) => lesson(doc, l).blocks.map((b) => b.id);
/** Join blocks i..j of lesson 0 into one slide. */
const join = (doc: Y.Doc, ...at: number[]) => at.forEach((i) => updateBlock(doc, ids(doc)[i]!, { style: { joinNext: true } }));

describe("deck slides", () => {
  it("groups blocks into slides like the player (joinNext shares, Continue blocks drop out)", () => {
    const doc = load();
    join(doc, 0, 6); // image+text, and quote + (continue) + accordion
    const b = ids(doc);
    expect(slides(doc)).toEqual([[b[0], b[1]], [b[2]], [b[3]], [b[4]], [b[5]], [b[6], b[8]], [b[9]]]);
    const s = lessonSlides(lesson(doc).blocks)[5]!;
    expect([s.start, s.end, s.id]).toEqual([6, 8, b[6]]);
  });

  it("moves a whole slide, as one undo step, without merging it into its neighbors", () => {
    const doc = load();
    join(doc, 0);
    const b = ids(doc);
    const um = new Y.UndoManager(doc.getMap("course"));
    moveSlide(doc, b[1]!, 2); // the image+text slide goes third
    expect(slides(doc).slice(0, 3)).toEqual([[b[2]], [b[3]], [b[0], b[1]]]);
    um.undo();
    expect(ids(doc)).toEqual(b);
  });

  it("moves a slide to the end of another lesson, closing a dangling join there", () => {
    const doc = load();
    join(doc, 0);
    const to = lesson(doc, 1);
    updateBlock(doc, to.blocks.at(-1)!.id, { style: { joinNext: true } });
    const b = ids(doc);
    moveSlide(doc, b[0]!, 99, to.id);
    const after = slides(doc, 1);
    expect(after.at(-1)).toEqual([b[0], b[1]]);
    expect(after.at(-2)).toEqual([to.blocks.at(-1)!.id]);
    expect(ids(doc)).not.toContain(b[0]);
  });

  it("duplicates a slide after itself, notes and joins included", () => {
    const doc = load();
    join(doc, 0);
    setSlideNotes(doc, ids(doc)[0]!, "Say hello.");
    const copy = duplicateSlide(doc, ids(doc)[1]!);
    const s = lessonSlides(lesson(doc).blocks);
    expect(s[1]!.id).toBe(copy);
    expect(s[1]!.ids).toHaveLength(2);
    expect(slideNotesOf(lesson(doc).blocks, s[1]!)).toBe("Say hello.");
  });

  it("deletes a slide with every block on it", () => {
    const doc = load();
    join(doc, 0);
    const b = ids(doc);
    expect(deleteSlide(doc, b[0]!)).toBe(2);
    expect(ids(doc)).toEqual(b.slice(2));
  });

  it("adds a new slide at a slide position", () => {
    const doc = load();
    const b = ids(doc);
    const fresh = addSlide(doc, lesson(doc).id, [{ type: "text", content: { body: "<p>A</p>" } } as never, { type: "text", content: { body: "<p>B</p>" } } as never], 1);
    expect(slides(doc)[1]).toEqual(fresh);
    expect(slides(doc)[0]).toEqual([b[0]]);
  });

  it("keeps one notes field per slide", () => {
    const doc = load();
    join(doc, 0);
    const [a, t] = ids(doc);
    updateBlock(doc, t!, { notes: "Second." });
    const s = lessonSlides(lesson(doc).blocks)[0]!;
    expect(slideNotesOf(lesson(doc).blocks, s)).toBe("Second.");
    setSlideNotes(doc, a!, "First.\n\nSecond.");
    expect(lesson(doc).blocks[0]!.notes).toBe("First.\n\nSecond.");
    expect(lesson(doc).blocks[1]!.notes).toBeUndefined();
    setSlideNotes(doc, t!, "  ");
    expect(lesson(doc).blocks[0]!.notes).toBeUndefined();
  });

  it("adds, moves, duplicates and deletes blocks inside a slide without splitting or merging slides", () => {
    const doc = load();
    join(doc, 0);
    const b = ids(doc);
    // Add at the end of the image+text slide: it joins the slide.
    const n = addBlockToSlide(doc, b[0]!, { type: "text", content: { body: "<p>N</p>" } } as never, 2);
    expect(slides(doc)[0]).toEqual([b[0], b[1], n]);
    expect(slides(doc)[1]).toEqual([b[2]]);
    // Move the last block to the top: still one slide.
    moveBlockInSlide(doc, n, 0);
    expect(slides(doc)[0]).toEqual([n, b[0], b[1]]);
    // Duplicate the (now) last block: the copy stays on the slide.
    const d = duplicateBlockInSlide(doc, b[1]!);
    expect(slides(doc)[0]).toEqual([n, b[0], b[1], d]);
    // Delete the last block: the slide doesn't swallow the next one.
    deleteBlockInSlide(doc, d);
    deleteBlockInSlide(doc, b[1]!);
    expect(slides(doc)[0]).toEqual([n, b[0]]);
    expect(slides(doc)[1]).toEqual([b[2]]);
  });

  it("moving a slide to a lesson that doesn't exist (or a quiz) changes nothing", () => {
    const doc = load();
    const b = ids(doc);
    expect(() => moveSlide(doc, b[0]!, 0, "no-such-lesson")).toThrow();
    expect(ids(doc)).toEqual(b);
    const quiz = readCourse(doc).lessons.find((l) => l.type === "quiz");
    if (quiz) {
      expect(() => moveSlide(doc, b[0]!, 0, quiz.id)).toThrow(/quiz/);
      expect(ids(doc)).toEqual(b);
    }
  });
});
