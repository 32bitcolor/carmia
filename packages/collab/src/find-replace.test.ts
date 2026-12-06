import type { CourseInput } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import { Y, addBlock, createDocState, findInCourse, readCourse, replaceInCourse } from "./index.ts";

const base: CourseInput = {
  id: "c",
  title: "Feedback basics",
  lessons: [{ id: "l1", title: "Why feedback matters", blocks: [{ id: "b1", type: "text", content: { body: '<p>Give <a href="https://feedback.example">feedback</a> often. Feedbacks, $5.</p>' } }] }],
};
const load = () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, createDocState(base));
  return doc;
};

describe("find and replace", () => {
  it("finds in titles and text, never in links", () => {
    const hits = findInCourse(readCourse(load()), "feedback");
    expect(hits.map((h) => [h.blockId, h.count])).toEqual([[null, 1], [null, 1], ["b1", 2]]);
  });
  it("match case and whole word", () => {
    const c = readCourse(load());
    expect(findInCourse(c, "Feedback", { matchCase: true }).reduce((n, h) => n + h.count, 0)).toBe(2);
    expect(findInCourse(c, "feedback", { wholeWord: true }).reduce((n, h) => n + h.count, 0)).toBe(3);
  });
  it("replaces text only (links and tags untouched), literally ($ is not special)", () => {
    const doc = load();
    expect(replaceInCourse(doc, "feedback", "input $&", { wholeWord: true })).toBe(3);
    const c = readCourse(doc);
    expect(c.title).toBe("input $& basics");
    expect((c.lessons[0]!.blocks[0]!.content as { body: string }).body).toBe('<p>Give <a href="https://feedback.example">input $&amp;</a> often. Feedbacks, $5.</p>');
  });
  it("can be limited to some blocks", () => {
    const doc = load();
    addBlock(doc, "l1", { type: "text", content: { body: "<p>feedback</p>" } });
    expect(replaceInCourse(doc, "feedback", "notes", {}, new Set(["b1"]))).toBe(2);
    expect(readCourse(doc).title).toBe("Feedback basics");
  });
});
