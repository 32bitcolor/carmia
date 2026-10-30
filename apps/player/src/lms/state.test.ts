import { Course } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import { decodeState, encodeState, summarize, type ProgressState } from "./state.ts";
import { formatResponse, isoDuration, timespan12, timestamp2004 } from "./interactions.ts";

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
});

describe("SCORM formats", () => {
  const e = { kind: "matching", itemIds: ["p1", "p2", "p3"] } as never;
  it("matching responses use positions and letters", () => {
    expect(formatResponse(e, { p1: "p2", p2: "p1", p3: "p3" }, "1.2")).toBe("1.b,2.a,3.c");
    expect(formatResponse(e, { p1: "p2", p2: "p1", p3: "p3" }, "2004")).toBe("1[.]b[,]2[.]a[,]3[.]c");
  });
  it("durations and timestamps match the data model types", () => {
    expect(timespan12(3_725_500)).toBe("0001:02:05.50");
    expect(isoDuration(3_725_500)).toBe("PT1H2M5.5S");
    expect(timestamp2004(new Date("2026-10-30T12:00:00.123Z"))).toBe("2026-10-30T12:00:00.12Z");
  });
});
