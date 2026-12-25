import { describe, expect, it } from "vitest";
import { Y, addBlock, addLesson, atomic, changeBetween, createDocState, deleteBlock, deleteLesson, describeChange, moveBlock, moveLesson, readCourse, revertChange, root, setBlockField, setCourseFields, updateBlock, updateLesson, type CourseChange } from "./index.ts";

const text = (id: string, body: string) => ({ id, type: "text" as const, variant: "heading-paragraph" as const, content: { heading: id, body: `<p>${body}</p>` } });
const start = () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, createDocState({ id: "c", title: "Safety", lessons: [{ id: "l1", title: "Welcome", blocks: [text("a", "A"), text("b", "B"), text("c", "C")] }, { id: "l2", title: "Rules", blocks: [text("d", "D")] }, { id: "l3", title: "End", blocks: [text("e", "E")] }] } as never));
  return doc;
};
const raw = (doc: Y.Doc) => JSON.parse(JSON.stringify(root(doc).toJSON()));
/** The assistant does something; it's kept as JSON, as in the database. */
const assistant = (doc: Y.Doc, fn: () => unknown): CourseChange => {
  const before = raw(doc);
  atomic(doc, fn);
  return JSON.parse(JSON.stringify(changeBetween(before, raw(doc))));
};
const body = (doc: Y.Doc, id: string) => readCourse(doc).lessons.flatMap((l) => l.blocks).find((b) => b.id === id)?.content as { heading: string; body: string } | undefined;
const order = (doc: Y.Doc) => readCourse(doc).lessons.map((l) => `${l.id}:${l.blocks.map((b) => b.id).join("")}`).join(" ");

describe("undoing an assistant's change", () => {
  const cases: [string, (d: Y.Doc) => unknown, string][] = [
    ["a block's words", (d) => updateBlock(d, "a", { content: { body: "<p>new</p>" } }), "Changed the block “a” in “Welcome”"],
    ["a new block", (d) => addBlock(d, "l2", text("n", "N") as never, 0), "Added the block “n” in “Rules”"],
    ["a deleted block", (d) => deleteBlock(d, "b"), "Deleted the block “b” in “Welcome”"],
    ["a block moved within a lesson", (d) => moveBlock(d, "c", "l1", 0), "Reordered blocks"],
    ["a block moved to another lesson", (d) => moveBlock(d, "b", "l2", 0), "Moved the block “b” to “Rules”"],
    ["a new lesson", (d) => addLesson(d, { title: "More" } as never), "Added the lesson “More”"],
    ["a deleted lesson", (d) => deleteLesson(d, "l2"), "Deleted the lesson “Rules”"],
    ["lessons in another order", (d) => moveLesson(d, "l3", 0), "Reordered the lessons"],
    ["a block moved out of a lesson that's then deleted", (d) => (moveBlock(d, "d", "l1", 1), deleteLesson(d, "l2")), "Deleted the lesson “Rules” and moved the block “d” to “Welcome”"],
    ["the title and a lesson's name", (d) => (setCourseFields(d, { title: "Safety first" }), updateLesson(d, "l1", { title: "Hello" })), "Changed the lesson “Hello” and changed the course title"],
  ];
  it.each(cases)("%s: exactly as it was, in one undo step that can be taken back", (_, fn, words) => {
    const doc = start();
    const before = raw(doc);
    const change = assistant(doc, () => fn(doc));
    expect(describeChange(change, raw(doc))).toBe(words);
    const after = raw(doc);
    const um = new Y.UndoManager(doc.getMap("course"), { captureTimeout: 0 });
    expect(revertChange(doc, change)).toEqual({ changed: true, kept: 0 });
    expect(raw(doc)).toEqual(before);
    expect(um.undoStack).toHaveLength(1);
    um.undo();
    expect(raw(doc)).toEqual(after);
  });

  it("several in a row, the last first", () => {
    const doc = start();
    const states = [raw(doc)];
    const changes = [cases[0]!, cases[1]!, cases[3]!, cases[4]!, cases[5]!, cases[7]!].map(([, fn]) => { const c = assistant(doc, () => fn(doc)); states.push(raw(doc)); return c; });
    for (const c of changes.reverse()) {
      states.pop();
      revertChange(doc, c);
      expect(raw(doc)).toEqual(states.at(-1));
    }
  });

  it("keeps only the parts it touched", () => {
    const doc = start();
    const c = assistant(doc, () => updateBlock(doc, "a", { content: { body: "<p>new</p>" } }));
    expect(JSON.stringify(c)).not.toMatch(/<p>[B-E]<\/p>/);
    expect(changeBetween(raw(doc), raw(doc))).toBeNull();
  });

  it("leaves what people did since: other fields, other blocks, and the same field", () => {
    const doc = start();
    const c = assistant(doc, () => (updateBlock(doc, "a", { content: { body: "<p>ai</p>", heading: "AI" } }), updateBlock(doc, "b", { content: { body: "<p>ai</p>" } })));
    setBlockField(doc, "a", ["content", "body"], "<p>mine</p>");
    updateBlock(doc, "c", { content: { body: "<p>mine too</p>" } });
    addBlock(doc, "l1", text("p", "person") as never, 0);
    expect(revertChange(doc, c)).toEqual({ changed: true, kept: 1 });
    expect(body(doc, "a")).toMatchObject({ heading: "a", body: "<p>mine</p>" });
    expect(body(doc, "b")!.body).toBe("<p>B</p>");
    expect(body(doc, "c")!.body).toBe("<p>mine too</p>");
    expect(order(doc)).toBe("l1:pabc l2:d l3:e");
  });

  it("an added block someone has worked on stays; a deleted one someone put back isn't doubled", () => {
    const doc = start();
    const c = assistant(doc, () => (addBlock(doc, "l2", text("n", "N") as never), addBlock(doc, "l2", text("o", "O") as never), deleteBlock(doc, "b")));
    setBlockField(doc, "n", ["content", "body"], "<p>mine</p>");
    addBlock(doc, "l3", text("b", "B") as never);
    expect(revertChange(doc, c).kept).toBe(2);
    expect(order(doc)).toBe("l1:ac l2:dn l3:eb");
  });

  it("a moved block goes home with what was typed in it since, wherever others have moved things", () => {
    const doc = start();
    const c = assistant(doc, () => moveBlock(doc, "b", "l2", 0));
    setBlockField(doc, "b", ["content", "body"], "<p>mine</p>");
    expect(revertChange(doc, c)).toEqual({ changed: true, kept: 0 });
    expect(order(doc)).toBe("l1:abc l2:d l3:e");
    expect(body(doc, "b")!.body).toBe("<p>mine</p>");
    // Its lesson is gone, or someone moved it on: it stays where it is.
    const c2 = assistant(doc, () => moveBlock(doc, "b", "l2", 0));
    deleteLesson(doc, "l1");
    expect(revertChange(doc, c2)).toMatchObject({ changed: false });
    expect(order(doc)).toBe("l2:bd l3:e");
    const c3 = assistant(doc, () => moveBlock(doc, "b", "l3", 0));
    moveBlock(doc, "b", "l2", 0);
    revertChange(doc, c3);
    expect(order(doc)).toBe("l2:bd l3:e");
  });

  it("a new lesson goes, but never takes someone's block with it", () => {
    const doc = start();
    const split = () => { const id = addLesson(doc, { title: "Part two" } as never); moveBlock(doc, "b", id, 0); };
    const c = assistant(doc, split);
    setBlockField(doc, "b", ["content", "body"], "<p>mine</p>");
    expect(revertChange(doc, c)).toEqual({ changed: true, kept: 0 });
    expect(order(doc)).toBe("l1:abc l2:d l3:e");
    expect(body(doc, "b")!.body).toBe("<p>mine</p>");
    const c2 = assistant(doc, split);
    deleteLesson(doc, "l1"); // nowhere to go back to
    expect(revertChange(doc, c2)).toEqual({ changed: false, kept: 1 });
    expect(body(doc, "b")!.body).toBe("<p>mine</p>");
  });

  it("a deleted lesson comes back without the block someone rescued from it", () => {
    const doc = start();
    const c = assistant(doc, () => deleteLesson(doc, "l2"));
    addBlock(doc, "l1", text("d", "D") as never);
    revertChange(doc, c);
    expect(order(doc)).toBe("l1:abcd l2: l3:e");
  });

  it("undone already, or by hand: nothing to do", () => {
    const doc = start();
    const c = assistant(doc, () => updateBlock(doc, "a", { content: { body: "<p>ai</p>" } }));
    setBlockField(doc, "a", ["content", "body"], "<p>A</p>");
    expect(revertChange(doc, c)).toEqual({ changed: false, kept: 0 });
  });

  it("random edits by an assistant and a person never double or lose the person's blocks", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let run = 0; run < 600; run++) {
      const doc = start();
      const act = (who: string) => {
        const c = readCourse(doc);
        const blocks = c.lessons.flatMap((l) => l.blocks);
        const l = c.lessons[rnd(c.lessons.length)]!.id;
        const b = blocks[rnd(blocks.length || 1)]?.id;
        const op = rnd(6);
        if (op === 0 || !b) addBlock(doc, l, text(`${who}${run}-${rnd(1e9)}`, who) as never, rnd(3));
        else if (op === 1) deleteBlock(doc, b);
        else if (op === 2) moveBlock(doc, b, l, rnd(3));
        else if (op === 3) moveLesson(doc, l, rnd(c.lessons.length));
        else if (op === 4 && c.lessons.length > 1) deleteLesson(doc, l);
        else setBlockField(doc, b, ["content", "body"], `<p>${who} ${rnd(1e9)}</p>`);
      };
      const change = assistant(doc, () => { for (let i = 0; i < 3; i++) act("ai"); });
      if (!change) continue;
      for (let i = 0; i < 3; i++) act("me");
      const mine = JSON.stringify(raw(doc)).match(/<p>me[^<]*<\/p>/g) ?? [];
      revertChange(doc, change);
      const ids = readCourse(doc).lessons.flatMap((l) => l.blocks.map((b) => b.id));
      expect(new Set(ids).size).toBe(ids.length);
      const left = JSON.stringify(raw(doc));
      for (const m of mine) expect(left).toContain(m);
    }
  });
});
