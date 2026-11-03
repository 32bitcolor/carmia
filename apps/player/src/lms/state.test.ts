import { Course } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import { decodeState, encodeState, summarize, type ProgressState } from "./state.ts";
import { formatResponse, interactionType, isoDuration, numericPattern, timespan12, timestamp2004 } from "./interactions.ts";
import { answerResult, interactionActivity } from "./xapi.ts";

const course = (tracking: object) =>
  Course.parse({
    id: "c", title: "T", tracking,
    lessons: [
      { id: "a", title: "A", blocks: [] },
      { id: "b", title: "B", blocks: [] },
      { id: "q", type: "quiz", title: "Q", quiz: { passingScore: 80 } },
    ],
  });
const attempt = (score: number) => ({ attempt: 1, score, passed: score >= 80, correct: 0, total: 0, correctIds: [], questionIds: [], at: 0 });
const state = (done: string[], scores: number[] = []): ProgressState => ({ done, quizzes: scores.length ? { q: scores.map(attempt) } : {} });

describe("status pairs", () => {
  it("completed/incomplete by lessons, with a threshold", () => {
    expect(summarize(course({}), state(["a", "b"])).status).toBe("incomplete");
    expect(summarize(course({ lessonThreshold: 60 }), state(["a", "b"])).status).toBe("completed");
  });
  it("passed/failed by quiz: failed after a failing attempt, passed on the best score", () => {
    const c = course({ completeBy: "quiz", report: "passed-failed" });
    expect(summarize(c, state(["a"])).status).toBe("incomplete");
    expect(summarize(c, state(["a"], [50]))).toMatchObject({ status: "failed", success: "failed", score: 50 });
    expect(summarize(c, state(["a"], [50, 90]))).toMatchObject({ status: "passed", success: "passed", score: 90 });
  });
  it("incomplete pairs never report failed", () => {
    expect(summarize(course({ completeBy: "quiz", report: "passed-incomplete" }), state([], [10])).status).toBe("incomplete");
  });
  it("cmi5 masteryScore overrides the quiz pass mark", () => {
    expect(summarize(course({ completeBy: "quiz", report: "passed-failed" }), state([], [85]), 0.9).status).toBe("failed");
  });
});

describe("suspend data", () => {
  it("round-trips compactly and stays under SCORM 1.2's 4,096 characters", () => {
    const c = course({});
    const s: ProgressState = { done: ["a", "q"], location: "b", quizzes: { q: [{ ...attempt(50), questionIds: ["x", "y"], correctIds: ["x"] }] } };
    const back = decodeState(c, encodeState(c, s, 4096))!;
    expect(back.done).toEqual(["a", "q"]);
    expect(back.location).toBe("b");
    expect(back.quizzes.q![0]).toMatchObject({ score: 50, questionIds: ["x", "y"], correctIds: ["x"] });
    const huge: ProgressState = { done: [], quizzes: { q: [{ ...attempt(10), questionIds: Array.from({ length: 900 }, (_, i) => `question-${i}`), correctIds: [] }] } };
    expect(encodeState(c, huge, 4096).length).toBeLessThanOrEqual(4096);
  });
  it("follows lessons by key when the course changed since (live packages)", () => {
    const c = course({});
    const saved = encodeState(c, { done: ["a", "q"], location: "b", quizzes: { q: [attempt(90)] } });
    // A lesson inserted at the front, B removed: positions no longer line up.
    const changed = Course.parse({ ...c, lessons: [{ id: "new", title: "N", blocks: [] }, c.lessons[0], c.lessons[2]] });
    const back = decodeState(changed, saved)!;
    expect(back.done).toEqual(["a", "q"]);
    expect(back.location).toBeUndefined();
    expect(back.quizzes.q![0]!.score).toBe(90);
    // Packages from before lesson keys still decode by position.
    expect(decodeState(c, JSON.stringify({ v: 1, d: [0], q: {} }))!.done).toEqual(["a"]);
  });
});

describe("SCORM formats", () => {
  const e = { kind: "matching", itemIds: ["p1", "p2", "p3"] } as never;
  it("matching responses use positions and letters", () => {
    expect(formatResponse(e, { p1: "p2", p2: "p1", p3: "p3" }, "1.2")).toBe("1.b,2.a,3.c");
    expect(formatResponse(e, { p1: "p2", p2: "p1", p3: "p3" }, "2004")).toBe("1[.]b[,]2[.]a[,]3[.]c");
  });
  it("numeric keys: one number in 1.2, a min[:]max range in 2004", () => {
    const n = { kind: "numeric", correctAnswer: "40", numericRange: [35, 45], itemIds: [] } as never;
    expect(numericPattern(n, "1.2")).toBe("40");
    expect(numericPattern(n, "2004")).toBe("35[:]45");
    expect(formatResponse(n, "42.5", "2004")).toBe("42.5");
  });
  it("hotspots report as choices, reflections as long fill-in (fill-in in 1.2), likert as a single character", () => {
    expect(interactionType("hotspot")).toBe("choice");
    expect(interactionType("reflection", "2004")).toBe("long-fill-in");
    expect(interactionType("reflection", "1.2")).toBe("fill-in");
    const h = { kind: "hotspot", itemIds: ["r1", "r2", "r3"] } as never;
    expect(formatResponse(h, ["r3", "r1"], "1.2")).toBe("c,a");
    expect(formatResponse({ kind: "likert", itemIds: [] } as never, "4", "1.2")).toBe("4");
  });
  it("xAPI: unscored answers carry no success or answer key; confidence is an extension", () => {
    const l = { kind: "likert", questionId: "q1", text: "I can do this", answer: "4", correct: true, correctAnswer: "", itemIds: ["1", "2", "3"], choices: [{ id: "1", text: "1" }], latencyMs: 1000 } as never;
    expect(answerResult(l)).not.toHaveProperty("success");
    const act = interactionActivity(l, "https://x");
    expect(act.definition).not.toHaveProperty("correctResponsesPattern");
    expect(act.definition).toHaveProperty("scale");
    const c = { kind: "single", answer: ["a"], correct: false, confidence: 3, itemIds: ["a"], latencyMs: 10 } as never;
    expect(answerResult(c)).toMatchObject({ success: false, extensions: { "https://courseforge.dev/xapi/extensions/confidence": 3 } });
  });
  it("durations and timestamps match the data model types", () => {
    expect(timespan12(3_725_500)).toBe("0001:02:05.50");
    expect(isoDuration(3_725_500)).toBe("PT1H2M5.5S");
    expect(timestamp2004(new Date("2026-10-30T12:00:00.123Z"))).toBe("2026-10-30T12:00:00.12Z");
  });
});
