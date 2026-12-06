import { Course } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import { decodeState, encodeState, mergeStoryline, resultStoryline, summarize, type ProgressState } from "./state.ts";

const sl = (id: string) => ({ id, type: "storyline", content: { title: "Sim", package: { src: "/storyline/0123456789abcdef01234567/index_lms.html", name: "sim.zip" } } });
const course = (tracking: object) =>
  Course.parse({
    id: "c", title: "T", tracking,
    lessons: [
      { id: "a", title: "A", blocks: [sl("s1")] },
      { id: "b", title: "B", blocks: [sl("s2")] },
    ],
  });
const st = (storyline?: ProgressState["storyline"], done: string[] = ["a", "b"]): ProgressState => ({ done, quizzes: {}, ...(storyline && { storyline }) });

describe("tracking by a Storyline block", () => {
  it("decides by the configured block, else the first", () => {
    expect(resultStoryline(course({ completeBy: "storyline" }))?.id).toBe("s1");
    expect(resultStoryline(course({ completeBy: "storyline", storylineBlockId: "s2" }))?.id).toBe("s2");
    expect(resultStoryline(course({ completeBy: "storyline", storylineBlockId: "gone" }))?.id).toBe("s1");
  });
  it("viewing every lesson isn't enough; the block's completion is", () => {
    const c = course({ completeBy: "storyline" });
    expect(summarize(c, st()).status).toBe("incomplete");
    expect(summarize(c, st({ blockId: "s1", completed: true })).status).toBe("completed");
    expect(summarize(c, st({ blockId: "s2", completed: true })).status).toBe("incomplete"); // not the deciding block
  });
  it("status pairs: passed, failed and the score come from Storyline", () => {
    const pf = course({ completeBy: "storyline", report: "passed-failed" });
    expect(summarize(pf, st({ blockId: "s1", completed: true, passed: true, score: 90 }))).toMatchObject({ status: "passed", success: "passed", completion: "completed", score: 90 });
    expect(summarize(pf, st({ blockId: "s1", completed: true, passed: false, score: 40 }))).toMatchObject({ status: "failed", success: "failed", score: 40 });
    const ci = course({ completeBy: "storyline", report: "completed-incomplete" });
    expect(summarize(ci, st({ blockId: "s1", completed: true, passed: false, score: 40 }))).toMatchObject({ status: "incomplete", success: "unknown" });
    expect(summarize(ci, st({ blockId: "s1", completed: false, passed: true })).status).toBe("completed"); // passed implies complete
  });
  it("no Storyline block: falls back to lessons", () => {
    const c = Course.parse({ id: "c", title: "T", tracking: { completeBy: "storyline" }, lessons: [{ id: "a", title: "A", blocks: [] }] });
    expect(summarize(c, st(undefined, ["a"])).status).toBe("completed");
  });
  it("keeps the best result: a pass or completion is never taken back", () => {
    let r = mergeStoryline(undefined, { blockId: "s1", completed: true, passed: false, score: 40 });
    r = mergeStoryline(r, { blockId: "s1", completed: true, passed: true, score: 85 });
    r = mergeStoryline(r, { blockId: "s1", completed: false, passed: false, score: 10 });
    expect(r).toEqual({ blockId: "s1", completed: true, passed: true, score: 85 });
  });
  it("survives suspend data (by block key) and a course that changed", () => {
    const c = course({ completeBy: "storyline" });
    const raw = encodeState(c, st({ blockId: "s1", completed: true, passed: true, score: 72.5 }), 4096);
    expect(decodeState(c, raw)?.storyline).toEqual({ blockId: "s1", completed: true, passed: true, score: 72.5 });
    const unknown = encodeState(c, st({ blockId: "s1", completed: true }));
    expect(decodeState(c, unknown)?.storyline).toEqual({ blockId: "s1", completed: true });
    const without = Course.parse({ id: "c", title: "T", lessons: [{ id: "a", title: "A", blocks: [] }] });
    expect(decodeState(without, raw)?.storyline).toBeUndefined();
  });
});
