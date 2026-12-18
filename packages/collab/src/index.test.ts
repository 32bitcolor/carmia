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
    expect(course.lessons).toHaveLength(4);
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

import { editBlockArray, setBlockField } from "./index.ts";
import { BLOCK_CATALOG, Block, starterBlock, type BlockType } from "@courseforge/schema";

describe("field-level editing", () => {
  it("sets nested fields and array items", () => {
    const doc = load();
    setBlockField(doc, "b9", ["content", "items", 1, "title"], "Edited title");
    const acc = readCourse(doc).lessons[0]!.blocks.find((b) => b.id === "b9") as { content: { items: { title: string }[] } };
    expect(acc.content.items[1]!.title).toBe("Edited title");
    setBlockField(doc, "b2", ["style", "surface"], "brand-tint");
    expect(readCourse(doc).lessons[0]!.blocks.find((b) => b.id === "b2")!.style.surface).toBe("brand-tint");
  });
  it("inserts, moves and removes array items", () => {
    const doc = load();
    const items = () => (readCourse(doc).lessons[0]!.blocks.find((b) => b.id === "b9") as { content: { items: { id: string; title: string }[] } }).content.items;
    editBlockArray(doc, "b9", ["content", "items"], { insert: { id: "new", title: "New", body: "<p>x</p>" }, at: 0 });
    expect(items()[0]!.id).toBe("new");
    editBlockArray(doc, "b9", ["content", "items"], { move: 0, to: 4 });
    expect(items()[4]!.id).toBe("new");
    editBlockArray(doc, "b9", ["content", "items"], { remove: 4 });
    expect(items().some((i) => i.id === "new")).toBe(false);
  });
  it("refuses to remove the last required item", () => {
    const doc = load();
    editBlockArray(doc, "c3", ["content", "items"], { remove: 0 }); // 3 → 2 tabs
    expect(() => editBlockArray(doc, "c3", ["content", "items"], { remove: 0 })).toThrow(/Invalid/); // tabs need ≥ 2
  });
  it("every block type has valid starter content", () => {
    for (const type of Object.keys(BLOCK_CATALOG) as BlockType[]) expect(() => Block.parse({ ...starterBlock(type), id: "x" })).not.toThrow();
  });
});

import { deleteLesson, duplicateLesson, moveLesson } from "./index.ts";

describe("lesson management", () => {
  it("duplicates with fresh ids, moves and deletes lessons", () => {
    const doc = load();
    const copy = duplicateLesson(doc, "l2");
    let c = readCourse(doc);
    expect(c.lessons.map((l) => l.id)).toEqual(["l1", "l2", copy, "l3", "l4"]);
    expect(c.lessons[2]!.title).toBe("The SBI model (copy)");
    const ids = c.lessons.flatMap((l) => l.blocks.map((b) => b.id));
    expect(new Set(ids).size).toBe(ids.length); // block ids stay unique across the course
    moveLesson(doc, copy, 0);
    deleteLesson(doc, "l3");
    c = readCourse(doc);
    expect(c.lessons.map((l) => l.id)).toEqual([copy, "l1", "l2", "l4"]);
  });
  it("refuses to delete the last lesson", () => {
    const doc = load();
    for (const id of ["l1", "l2", "l3"]) deleteLesson(doc, id);
    expect(() => deleteLesson(doc, "l4")).toThrow(/at least one lesson/);
  });
});

describe("quizzes and banks", () => {
  it("adds a quiz lesson, edits questions, validates, and manages banks", async () => {
    const { Y, addLesson, setLessonField, editLessonArray, addBank, editBankArray, setBankField, deleteBank, createDocState, readCourse } = await import("./index.ts");
    const doc = new Y.Doc();
    Y.applyUpdate(doc, createDocState({ id: "c", title: "T", lessons: [{ id: "l1", title: "One", blocks: [] }] }));
    const id = addLesson(doc, { title: "Quiz", type: "quiz" });
    editLessonArray(doc, id, ["quiz", "questions"], { insert: { id: "q1", kind: "fill-in", question: "<p>?</p>", answers: ["yes"] } });
    setLessonField(doc, id, ["quiz", "passingScore"], 90);
    expect(() => setLessonField(doc, id, ["quiz", "passingScore"], 150)).toThrow(/passingScore/);
    expect(() => setLessonField(doc, id, ["quiz", "questions", 0, "answers"], [])).toThrow(/at least 1/);
    const bank = addBank(doc, { title: "Pool" });
    editBankArray(doc, bank, ["questions"], { insert: { id: "b1", kind: "single", question: "<p>?</p>", choices: [{ id: "a", text: "A", correct: true }, { id: "b", text: "B" }] } });
    setBankField(doc, bank, ["title"], "Renamed");
    const c = readCourse(doc);
    expect(c.lessons[1]!.quiz!.passingScore).toBe(90);
    expect(c.lessons[1]!.quiz!.questions[0]!.answers).toEqual(["yes"]);
    expect(c.banks[0]!.title).toBe("Renamed");
    deleteBank(doc, bank);
    expect(readCourse(doc).banks).toEqual([]);
  });
});

describe("block ids", () => {
  it("a block added with an id already in the course gets a fresh one", async () => {
    const { Y, createDocState, addBlock, readCourse } = await import("./index.ts");
    const doc = new Y.Doc();
    Y.applyUpdate(doc, createDocState({ id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks: [{ id: "dup", type: "text", content: { body: "<p>a</p>" } }] }] }));
    const id = addBlock(doc, "l", { id: "dup", type: "text", content: { body: "<p>b</p>" } } as never);
    expect(id).not.toBe("dup");
    expect(new Set(readCourse(doc).lessons[0]!.blocks.map((b) => b.id)).size).toBe(2);
  });
});

import { addBank, setBankField } from "./index.ts";

describe("library-linked question banks", () => {
  const q = { id: "q1", kind: "single", question: "<p>Q</p>", choices: [{ id: "a", text: "<p>Yes</p>", correct: true }, { id: "b", text: "<p>No</p>", correct: false }] };
  it("keeps the library link and version, and can unlink", () => {
    const doc = load();
    const id = addBank(doc, { title: "Triage", questions: [q], libraryId: "lib1", libraryVersion: 3 });
    let bank = readCourse(doc).banks.find((b) => b.id === id)!;
    expect(bank.libraryId).toBe("lib1");
    expect(bank.libraryVersion).toBe(3);
    // Updating from the library replaces the questions and moves the version on.
    setBankField(doc, id, ["questions"], [q, { ...q, id: "q2" }]);
    setBankField(doc, id, ["libraryVersion"], 4);
    bank = readCourse(doc).banks.find((b) => b.id === id)!;
    expect(bank.questions).toHaveLength(2);
    expect(bank.libraryVersion).toBe(4);
    // Unlinking removes both fields and leaves the questions.
    setBankField(doc, id, ["libraryId"], undefined);
    setBankField(doc, id, ["libraryVersion"], undefined);
    bank = readCourse(doc).banks.find((b) => b.id === id)!;
    expect(bank.libraryId).toBeUndefined();
    expect(bank.libraryVersion).toBeUndefined();
    expect(bank.questions).toHaveLength(2);
  });
  it("rejects a version that isn't a positive integer", () => {
    const doc = load();
    const id = addBank(doc, { title: "Triage", questions: [q], libraryId: "lib1", libraryVersion: 1 });
    expect(() => setBankField(doc, id, ["libraryVersion"], 0)).toThrow();
  });
});

import { replaceTheme } from "./index.ts";
describe("text size survives a theme or brand-kit change", () => {
  it("keeps the course's text size unless the new theme sets one", () => {
    const doc = load();
    setCourseFields(doc, { theme: { ...readCourse(doc).theme, textSize: "compact" } } as never);
    replaceTheme(doc, { preset: "atelier", brand: {}, fonts: [] } as never);
    expect(readCourse(doc).theme).toMatchObject({ preset: "atelier", textSize: "compact" });
    replaceTheme(doc, { preset: "grove", brand: {}, fonts: [], textSize: "large" } as never);
    expect(readCourse(doc).theme.textSize).toBe("large");
  });
});

import { readBlockDefaults, setBlockDefaults } from "./index.ts";
describe("block defaults", () => {
  it("new blocks take their type's defaults; one change can restyle existing blocks", () => {
    const doc = load();
    const lid = readCourse(doc).lessons[1]!.id;
    const quotes = () => readCourse(doc).lessons.flatMap((l) => l.blocks).filter((b) => b.type === "note");
    const before = quotes().map((b) => b.variant);
    expect(setBlockDefaults(doc, { note: { variant: "accent", surface: "subtle" } })).toBe(0);
    expect(readBlockDefaults(doc)).toEqual({ note: { variant: "accent", surface: "subtle" } });
    expect(quotes().map((b) => b.variant)).toEqual(before);
    const starter = addBlock(doc, lid, { type: "note", variant: "tip", content: { body: "<p>x</p>" } }, 0, "replace");
    const described = addBlock(doc, lid, { type: "note", variant: "warning", style: { surface: "raised" }, content: { body: "<p>y</p>" } } as never, 0, "fill");
    const plain = addBlock(doc, lid, { type: "note", variant: "tip", content: { body: "<p>z</p>" } }, 0);
    const get = (id: string) => readCourse(doc).lessons.flatMap((l) => l.blocks).find((b) => b.id === id)!;
    expect(get(starter)).toMatchObject({ variant: "accent", style: { surface: "subtle" } });
    expect(get(described)).toMatchObject({ variant: "warning", style: { surface: "raised" } });
    expect(get(plain)).toMatchObject({ variant: "tip", style: { surface: "page" } });
    const n = setBlockDefaults(doc, { note: { variant: "accent", surface: "subtle" } }, ["note"]);
    expect(n).toBe(quotes().length);
    expect(quotes().every((b) => b.variant === "accent" && b.style.surface === "subtle")).toBe(true);
    setBlockDefaults(doc, {});
    expect(readBlockDefaults(doc)).toBeUndefined();
  });
  it("rejects a bad default and leaves the course as it was", () => {
    const doc = load();
    expect(() => setBlockDefaults(doc, { note: { variant: "nope" } })).toThrow();
    expect(readBlockDefaults(doc)).toBeUndefined();
  });
});
