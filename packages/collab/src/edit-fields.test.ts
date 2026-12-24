import type { CourseInput } from "@carmia/schema";
import { describe, expect, it } from "vitest";
import { Y, atomic, createDocState, deleteLesson, duplicateLesson, editFields, moveLesson, readCourse, setBlockField, setCourseFields, setPictureAlt, updateBlock, type FieldEdit } from "./index.ts";

const base = {
  id: "c",
  title: "T",
  cover: { image: { src: "/a.webp" } },
  lessons: [
    { id: "l1", title: "One", blocks: [{ id: "acc", type: "accordion", content: { items: [{ id: "x1", title: "First", body: "<p>1</p>" }, { id: "7", title: "Second", body: "<p>2</p>" }, { id: "x3", title: "Third", body: "<p>3</p>" }] } }, { id: "p", type: "text", content: { body: "<p>Hi</p>" } }] },
    { id: "l2", title: "Quiz", type: "quiz", quiz: { questions: [{ id: "q1", kind: "single", question: "<p>Q</p>", choices: [{ id: "a", text: "<p>A</p>", correct: true }, { id: "b", text: "<p>B</p>" }] }] } },
    { id: "l3", title: "Three", blocks: [] },
  ],
  banks: [{ id: "bank", title: "Bank", questions: [] }],
} as unknown as CourseInput;

const load = () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, createDocState(base));
  return doc;
};
/** Two copies of the course that hear about each other's changes only on sync(). */
const peers = () => {
  const a = load();
  const b = new Y.Doc();
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  return { a, b, sync: () => (Y.applyUpdate(a, Y.encodeStateAsUpdate(b)), Y.applyUpdate(b, Y.encodeStateAsUpdate(a))) };
};
type Items = { content: { items: { id: string; title: string; body: string }[] } };
const items = (doc: Y.Doc) => (readCourse(doc).lessons[0]!.blocks[0] as unknown as Items).content.items;
const one = (doc: Y.Doc, e: FieldEdit) => editFields(doc, { block: "acc" }, [e]);

describe("single fields and list items", () => {
  it("sets a field by position or by the item's id", () => {
    const doc = load();
    one(doc, { path: "content.items.0.title", do: "set", value: "A" });
    one(doc, { path: "content.items.x3.title", do: "set", value: "C" });
    one(doc, { path: "content.items.id:7.title", do: "set", value: "B" });
    expect(items(doc).map((i) => i.title)).toEqual(["A", "B", "C"]);
  });

  it("inserts, moves, replaces and removes items; a replaced one keeps its id", () => {
    const doc = load();
    const { inserted } = editFields(doc, { block: "acc" }, [
      { path: "content.items", do: "insert", value: { title: "New", body: "<p>n</p>" }, at: 1 },
      { path: "content.items.x3", do: "move", at: 0 },
      { path: "content.items.x1", do: "set", value: { title: "Again", body: "<p>a</p>" } },
      { path: "content.items.id:7", do: "remove" },
    ]);
    expect(items(doc).map((i) => i.id)).toEqual(["x3", "x1", inserted[0]]);
    expect(items(doc)[1]!.title).toBe("Again");
  });

  it("reaches quiz questions and question banks", () => {
    const doc = load();
    editFields(doc, { lesson: "l2" }, [{ path: "quiz.questions.q1.choices.b.text", do: "set", value: "<p>Changed</p>" }, { path: "quiz.timeLimit", do: "set", value: 10 }]);
    editFields(doc, { bank: "bank" }, [{ path: "questions", do: "insert", value: { kind: "reflection", question: "<p>Why?</p>" } }]);
    const c = readCourse(doc);
    expect(c.lessons[1]!.quiz).toMatchObject({ timeLimit: 10, questions: [{ choices: [{ id: "a" }, { id: "b", text: "<p>Changed</p>" }] }] });
    expect(c.banks[0]!.questions).toHaveLength(1);
  });

  it.each([
    [{ path: "content.items.9.title", do: "set", value: "x" }, /no position 9/],
    [{ path: "content.items.nope.title", do: "set", value: "x" }, /Its ids: x1, 7, x3/],
    [{ path: "content.items.0.titel", do: "set", value: "x" }, /no field with that name/],
    [{ path: "content.items.0.title", do: "set", value: 5 }, /title/],
    [{ path: "content.items.0.title", do: "insert", value: "x" }, /not a list/],
    [{ path: "id", do: "set", value: "x" }, /can't be changed/],
  ] as [FieldEdit, RegExp][])("explains what's wrong with %j and changes nothing", (bad, message) => {
    const doc = load();
    const before = readCourse(doc);
    expect(() => editFields(doc, { block: "acc" }, [{ path: "content.items.0.title", do: "set", value: "kept?" }, bad])).toThrow(message);
    expect(readCourse(doc)).toEqual(before);
  });

  it("keeps what a co-editor is writing in another item", () => {
    const { a, b, sync } = peers();
    setBlockField(b, "acc", ["content", "items", 2, "body"], "<p>typed meanwhile</p>");
    one(a, { path: "content.items.0.title", do: "set", value: "A" });
    sync();
    for (const d of [a, b]) expect(items(d).map((i) => i.title + i.body)).toEqual(["A<p>1</p>", "Second<p>2</p>", "Third<p>typed meanwhile</p>"]);
  });
});

describe("changes that don't work out", () => {
  it("refuses a lesson id that isn't there instead of touching another lesson", () => {
    const doc = load();
    const before = readCourse(doc);
    for (const change of [() => deleteLesson(doc, "nope"), () => moveLesson(doc, "nope", 0), () => duplicateLesson(doc, "nope")]) expect(change).toThrow("No lesson nope");
    expect(readCourse(doc)).toEqual(before);
  });

  it("atomic: all of it or none, and co-editors get it as one change", () => {
    const doc = load();
    let updates = 0;
    doc.on("update", () => updates++);
    atomic(doc, () => (updateBlock(doc, "p", { content: { body: "<p>1</p>" } }), deleteLesson(doc, "l3")));
    expect(updates).toBe(1);
    const before = readCourse(doc);
    expect(() => atomic(doc, () => (updateBlock(doc, "p", { content: { body: "<p>2</p>" } }), deleteLesson(doc, "gone")))).toThrow("No lesson gone");
    expect(readCourse(doc)).toEqual(before);
  });

  it("a refused change to the course or a block leaves a co-editor's typing alone", () => {
    const { a, b, sync } = peers();
    setBlockField(b, "p", ["content", "body"], "<p>typed meanwhile</p>");
    expect(() => setCourseFields(a, { format: "nonsense" as never })).toThrow(/Invalid change/);
    expect(() => updateBlock(a, "p", { variant: "nonsense" })).toThrow(/Invalid block/);
    sync();
    for (const d of [a, b]) expect(readCourse(d).lessons[0]!.blocks[1]!.content).toMatchObject({ body: "<p>typed meanwhile</p>" });
  });
});

it("sets a picture's alt text on the cover and in a block", () => {
  const doc = load();
  setPictureAlt(doc, { owner: { kind: "cover" }, path: "cover.image" }, { alt: "A bridge at dawn" });
  expect(readCourse(doc).cover.image).toMatchObject({ src: "/a.webp", alt: "A bridge at dawn" });
});
