import type { CourseInput } from "@carmia/schema";
import { describe, expect, it } from "vitest";
import golden from "../../../examples/golden/the-art-of-feedback.json";
import { Y, blocksToClipboard, clipboardText, createDocState, parseBlockClipboard, pasteBlocks, replaceTheme, readCourse } from "./index.ts";

const load = (input: CourseInput) => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, createDocState(input));
  return doc;
};

const source: CourseInput = {
  id: "src-course",
  title: "Source",
  banks: [{ id: "bank1", title: "Bank", questions: [] }],
  glossary: [
    { id: "t-feedback", term: "Feedback", definition: "<p>Words about work.</p>" },
    { id: "t-sbi", term: "SBI", definition: "<p>Situation, behavior, impact.</p>" },
  ],
  footnotes: [{ id: "fn1", text: "<p>A source.</p>" }],
  lessons: [
    {
      id: "l1",
      title: "One",
      blocks: [
        { id: "b1", type: "text", content: { body: '<p>Give <a href="#term:t-feedback">feedback</a> with <a href="#term:t-sbi">SBI</a><a href="#fn:fn1">*</a>.</p>' } },
        { id: "b2", type: "knowledge-check", content: { kind: "single", question: "<p>Q</p>", choices: [], bankId: "bank1" } },
        { id: "b3", type: "button", variant: "stack", content: { heading: "Next", items: [{ id: "x", label: "Go", action: { kind: "lesson", lessonId: "l2" } }] } },
      ],
    },
    { id: "l2", title: "Two", blocks: [{ id: "b4", type: "continue", content: {} }] },
  ],
} as unknown as CourseInput;

const target: CourseInput = {
  id: "dst-course",
  title: "Target",
  glossary: [{ id: "mine", term: "feedback", definition: "<p>Ours.</p>" }],
  lessons: [{ id: "t1", title: "Here", blocks: [{ id: "c1", type: "text", content: { body: "<p>Hi</p>" } }] }],
} as unknown as CourseInput;

describe("block clipboard", () => {
  it("copies blocks in course order with the banks, terms, footnotes and lessons they use", () => {
    const c = blocksToClipboard(readCourse(load(source)), ["b3", "b1", "b2", "nope"], "https://x.test");
    expect(c.blocks.map((b) => b.id)).toEqual(["b1", "b2", "b3"]);
    expect(c.banks.map((b) => b.id)).toEqual(["bank1"]);
    expect(c.glossary.map((g) => g.id)).toEqual(["t-feedback", "t-sbi"]);
    expect(c.footnotes.map((f) => f.id)).toEqual(["fn1"]);
    expect(c.lessons).toEqual([{ id: "l2", title: "Two" }]);
    expect(c.source).toMatchObject({ origin: "https://x.test", courseId: "src-course", courseTitle: "Source" });
    expect(() => blocksToClipboard(readCourse(load(source)), ["nope"])).toThrow();
  });

  it("brings the phrases in other languages its headings use, once", () => {
    const from = load({ ...source, phrases: [{ id: "p1", text: "Next", lang: "da" }, { id: "p2", text: "Elsewhere", lang: "fr" }] } as CourseInput);
    const c = parseBlockClipboard(JSON.stringify(blocksToClipboard(readCourse(from), ["b3"])))!;
    expect(c.phrases.map((p) => p.text)).toEqual(["Next"]);
    const doc = load(target);
    pasteBlocks(doc, c, "t1");
    pasteBlocks(doc, c, "t1");
    expect(readCourse(doc).phrases).toMatchObject([{ text: "Next", lang: "da" }]);
    // One made by an older Carmia has none.
    const { phrases: _, ...old } = c;
    expect(() => pasteBlocks(doc, old as typeof c, "t1")).not.toThrow();
  });

  it("round-trips through JSON and rejects anything else", () => {
    const c = blocksToClipboard(readCourse(load(source)), ["b1"]);
    expect(parseBlockClipboard(JSON.stringify(c))).toEqual(c);
    expect(parseBlockClipboard("hello")).toBeNull();
    expect(parseBlockClipboard('{"carmia":"other"}')).toBeNull();
    expect(parseBlockClipboard(null)).toBeNull();
  });

  it("has a plain-text version without markup, ids or links", () => {
    const c = blocksToClipboard(readCourse(load(source)), ["b1", "b3"]);
    const t = clipboardText(c);
    expect(t).toContain("Give feedback with SBI*.");
    expect(t).toContain("Go");
    expect(t).not.toMatch(/<|#term|l2/);
  });

  it("pastes into another course with fresh ids, its banks and terms, as one undo step", () => {
    const c = blocksToClipboard(readCourse(load(source)), ["b1", "b2", "b3"]);
    const doc = load(target);
    const um = new Y.UndoManager(doc.getMap("course"));
    const r = pasteBlocks(doc, JSON.parse(JSON.stringify(c)), "t1", 1);
    const after = readCourse(doc);
    const blocks = after.lessons[0]!.blocks;
    expect(blocks.map((b) => b.id)).toEqual(["c1", ...r.ids]);
    expect(r.ids).not.toContain("b1");
    expect(blocks[1]!.type).toBe("text");
    // "Feedback" already exists here as "feedback": linked to it; SBI is added.
    const body = (blocks[1]!.content as { body: string }).body;
    expect(body).toContain("#term:mine");
    expect(body).toContain("#term:t-sbi");
    expect(after.glossary.map((g) => g.id)).toEqual(["mine", "t-sbi"]);
    expect(after.footnotes.map((f) => f.id)).toEqual(["fn1"]);
    expect(after.banks.map((b) => b.id)).toEqual(["bank1"]);
    expect(r.notes.join(" ")).toMatch(/lesson “Two” in “Source”/);
    um.undo();
    const undone = readCourse(doc);
    expect(undone.lessons[0]!.blocks.map((b) => b.id)).toEqual(["c1"]);
    expect(undone.banks).toEqual([]);
    expect(undone.glossary.map((g) => g.id)).toEqual(["mine"]);
  });

  it("pastes into the same course without adding banks or terms again", () => {
    const doc = load(source);
    const c = blocksToClipboard(readCourse(doc), ["b1", "b2"]);
    const r = pasteBlocks(doc, c, "l2");
    const after = readCourse(doc);
    expect(after.lessons[1]!.blocks.map((b) => b.id)).toEqual(["b4", ...r.ids]);
    expect(after.banks).toHaveLength(1);
    expect(after.glossary).toHaveLength(2);
    expect(r.notes).toEqual([]);
  });

  it("skips blocks this version can't hold and says why; says when Continue won't show in a deck", () => {
    const c = blocksToClipboard(readCourse(load(source)), ["b4", "b1"]);
    c.blocks.push({ id: "z", type: "hologram", content: {} } as never);
    const deck = load({ ...target, format: "deck" } as CourseInput);
    const r = pasteBlocks(deck, c, "t1");
    expect(r.ids).toHaveLength(2);
    expect(r.notes.join(" ")).toMatch(/1 block couldn't be pasted: this version of Carmia has no “hologram” block/);
    expect(r.notes.join(" ")).toMatch(/Continue buttons don't show in a Training Deck/);
    const only = { ...c, blocks: [c.blocks.at(-1)!] };
    expect(() => pasteBlocks(deck, only, "t1")).toThrow(/hologram/);
  });

  it("copies golden blocks of every kind into an empty lesson intact", () => {
    const g = load(golden as CourseInput);
    const course = readCourse(g);
    const all = course.lessons.flatMap((l) => l.blocks.map((b) => b.id));
    const c = blocksToClipboard(course, all);
    const doc = load(target);
    const r = pasteBlocks(doc, c, "t1");
    expect(r.ids).toHaveLength(all.length);
    const pasted = readCourse(doc).lessons[0]!.blocks.slice(1);
    expect(pasted.map((b) => b.type)).toEqual(c.blocks.map((b) => b.type));
  });

  it("never lets a hostile clipboard break the course: bad banks, terms and footnotes are skipped, not written", () => {
    const text = JSON.stringify({
      carmia: "blocks",
      v: 1,
      source: { courseId: "elsewhere", courseTitle: 7, origin: 3 },
      blocks: [null, { type: "divider", content: {} }, { type: "text", content: { body: "<p>Hi</p>" }, __proto__: { polluted: true } }],
      banks: [{ bogus: 1 }, "x"],
      glossary: [{ id: "g1", term: 5 }, { id: "g2", term: "Ok", definition: "<p>Fine</p>" }],
      footnotes: [{ id: "f1" }],
      lessons: [null, { id: 3 }],
    });
    const c = parseBlockClipboard(text)!;
    expect(c.blocks).toHaveLength(2);
    expect(c.source.courseTitle).toBe("");
    expect(c.lessons).toEqual([]);
    const doc = load(target);
    const r = pasteBlocks(doc, c, "t1");
    expect(r.ids).toHaveLength(2);
    expect(r.notes.join(" ")).toMatch(/4 question banks, glossary terms or footnotes on the clipboard couldn't be added/);
    const after = readCourse(doc);
    expect(after.glossary.map((g) => g.id)).toEqual(["mine", "g2"]);
    expect(after.banks).toEqual([]);
    expect(after.footnotes).toEqual([]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("refuses clipboard text over the size limit", () => {
    expect(parseBlockClipboard(" ".repeat(20_000_001))).toBeNull();
  });
  it("brings the fonts given to words, but only files on this server", () => {
    const f = (family: string, src: string) => ({ family, src, weight: "400", style: "normal" as const });
    const from = load({ id: "a", title: "A", theme: { textFonts: [f("Acme Hand", "/assets/hand.woff2"), f("Unused", "/assets/unused.woff2")] }, lessons: [{ id: "l", title: "L", blocks: [{ id: "x", type: "text", content: { body: `<p><span style="font-family: 'Acme Hand'">Hi</span></p>` } }] }] });
    const c = blocksToClipboard(readCourse(from), ["x"]);
    expect(c.fonts?.map((x) => x.family)).toEqual(["Acme Hand"]);
    const to = load({ id: "b", title: "B", lessons: [{ id: "m", title: "M", blocks: [] }] });
    pasteBlocks(to, { ...c, fonts: [...c.fonts!, f("Evil", "https://x.test/f.woff2"), f("Up", "/assets/../secret")] }, "m");
    expect(readCourse(to).theme.textFonts?.map((x) => x.family)).toEqual(["Acme Hand"]);
    // A new theme or brand kit keeps them.
    replaceTheme(to, { preset: "modern", brand: {}, fonts: [] });
    expect(readCourse(to).theme.textFonts?.map((x) => x.family)).toEqual(["Acme Hand"]);
  });
});
