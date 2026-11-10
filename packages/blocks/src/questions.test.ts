import { describe, expect, it } from "vitest";
import { buildQuizQuestions } from "./quiz.tsx";
import { correctAnswer, describeAnswer, feedbackFor, gradeQuestion, initialAnswer, isAnswered, isScored, itemIds, shuffled, type QuestionData } from "./questions.ts";

const base = { question: "<p>Q</p>", choices: [], answers: [], caseSensitive: false, pairs: [], sequence: [], feedback: {} } satisfies Omit<QuestionData, "kind">;
const q = (o: Partial<QuestionData>): QuestionData => ({ ...base, kind: "single", ...o }) as QuestionData;

describe("grading", () => {
  it("single and multiple choice need exactly the correct set", () => {
    const m = q({ kind: "multiple", choices: [{ id: "a", text: "A", correct: true }, { id: "b", text: "B", correct: true }, { id: "c", text: "C", correct: false }] });
    expect(gradeQuestion(m, ["a", "b"])).toBe(true);
    expect(gradeQuestion(m, ["a"])).toBe(false);
    expect(gradeQuestion(m, ["a", "b", "c"])).toBe(false);
    expect(gradeQuestion(q({ choices: [{ id: "a", text: "A", correct: false }] }), ["a"])).toBe(false); // no key → never right
  });
  it("fill-in ignores case, spacing and end punctuation unless case-sensitive", () => {
    const f = q({ kind: "fill-in", answers: ["New York", "NYC"] });
    expect(gradeQuestion(f, "  new   york. ")).toBe(true);
    expect(gradeQuestion(f, "nyc")).toBe(true);
    expect(gradeQuestion(f, "York")).toBe(false);
    expect(gradeQuestion({ ...f, caseSensitive: true }, "new york")).toBe(false);
    expect(gradeQuestion(q({ kind: "fill-in", answers: [""] }), "")).toBe(false);
  });
  it("matching accepts duplicate match texts either way", () => {
    const mq = q({ kind: "matching", pairs: [{ id: "1", prompt: "Dog", match: "Mammal" }, { id: "2", prompt: "Cat", match: "Mammal" }, { id: "3", prompt: "Eagle", match: "Bird" }] });
    expect(gradeQuestion(mq, { 1: "2", 2: "1", 3: "3" })).toBe(true);
    expect(gradeQuestion(mq, { 1: "3", 2: "1", 3: "2" })).toBe(false);
    expect(isAnswered(mq, { 1: "2" })).toBe(false);
  });
  it("ordering needs the exact order; the starting shuffle is never already solved", () => {
    const o = q({ kind: "ordering", sequence: ["a", "b", "c"].map((id) => ({ id, text: id.toUpperCase() })) });
    expect(gradeQuestion(o, ["a", "b", "c"])).toBe(true);
    for (let i = 0; i < 50; i++) expect(gradeQuestion(o, initialAnswer(o, `seed${i}`))).toBe(false);
    expect(describeAnswer(o, correctAnswer(o))).toBe("A → B → C");
  });
  it("shuffles are deterministic per seed", () => {
    expect(shuffled([1, 2, 3, 4, 5], "x")).toEqual(shuffled([1, 2, 3, 4, 5], "x"));
  });
});

describe("quiz question sets", () => {
  const mk = (id: string) => ({ ...base, id, kind: "single" as const, points: 1, image: undefined, choices: [{ id: "a", text: "A", correct: true }, { id: "b", text: "B", correct: false }] });
  it("draws unique random questions from banks, never repeating inline ones", () => {
    const quiz = { questions: [mk("x")], draws: [{ id: "d", bankId: "b", count: 3 }], shuffleQuestions: false } as never;
    const banks = [{ id: "b", title: "B", questions: ["x", "1", "2", "3", "4"].map(mk) }];
    const set = buildQuizQuestions(quiz, banks as never, "s1");
    expect(set.map((s) => s.id)[0]).toBe("x");
    expect(new Set(set.map((s) => s.id)).size).toBe(4);
    expect(buildQuizQuestions(quiz, banks as never, "s1").map((s) => s.id)).toEqual(set.map((s) => s.id));
  });
});

describe("Tier-2 kinds", () => {
  const regions = [
    { id: "r1", label: "Peak", x: 0.1, y: 0.1, w: 0.2, h: 0.2, correct: true },
    { id: "r2", label: "Lake", x: 0.5, y: 0.5, w: 0.2, h: 0.2, correct: false },
    { id: "r3", label: "Tree", x: 0.7, y: 0.1, w: 0.2, h: 0.2, correct: true },
  ];
  it("hotspot needs exactly the correct regions", () => {
    const h = q({ kind: "hotspot", regions });
    expect(gradeQuestion(h, ["r1", "r3"])).toBe(true);
    expect(gradeQuestion(h, ["r1"])).toBe(false);
    expect(gradeQuestion(h, ["r1", "r2", "r3"])).toBe(false);
    expect(correctAnswer(h)).toEqual(["r1", "r3"]);
    expect(describeAnswer(h, ["r2"])).toBe("Lake");
  });
  it("numeric accepts anything within the tolerance, and nothing unanswered", () => {
    const n = q({ kind: "numeric", numeric: { answer: 0.3, tolerance: 0, input: "field", min: 0, max: 1, step: 0.1, unit: "" } });
    expect(gradeQuestion(n, String(0.1 + 0.2))).toBe(true);
    expect(isAnswered(n, "")).toBe(false);
    expect(isAnswered(n, "abc")).toBe(false);
    const t = q({ kind: "numeric", numeric: { answer: 40, tolerance: 5, input: "slider", min: 0, max: 100, step: 1, unit: "%" } });
    expect(gradeQuestion(t, "45")).toBe(true);
    expect(gradeQuestion(t, "34")).toBe(false);
    expect(describeAnswer(t, "45")).toBe("45 %");
    expect(initialAnswer(t, "s")).toBe("");
  });
  it("likert and reflection are unscored: answered means done", () => {
    const l = q({ kind: "likert", scale: { points: 5, low: "Disagree", high: "Agree" } });
    expect(isScored(l)).toBe(false);
    expect(isAnswered(l, "")).toBe(false);
    expect(gradeQuestion(l, "4")).toBe(true);
    expect(itemIds(l)).toEqual(["1", "2", "3", "4", "5"]);
    const r = q({ kind: "reflection", minWords: 3 });
    expect(isAnswered(r, "too short")).toBe(false);
    expect(isAnswered(r, "this is long enough")).toBe(true);
    expect(correctAnswer(r)).toBe("");
  });
});

describe("footnote numbering", () => {
  it("numbers by first citation in reading order, ignoring unknown ids", async () => {
    const { numberFootnotes } = await import("./core.tsx");
    const blocks = [
      { id: "a", type: "text", content: { body: '<p>One<a href="#fn:x">*</a> two<a href="#fn:y">*</a></p>' } },
      { id: "b", type: "text", content: { body: '<p>Again<a href="#fn:x">*</a> and<a href="#fn:ghost">*</a></p>' } },
    ] as never[];
    const n = numberFootnotes(blocks, [{ id: "x" }, { id: "y" }]);
    expect([...n.entries()]).toEqual([["x", { n: 1, blockId: "a" }], ["y", { n: 2, blockId: "a" }]]);
  });
});

describe("feedbackFor (Rise's feedback types)", () => {
  const base = {
    kind: "single" as const,
    question: "<p>Q</p>",
    answers: [],
    caseSensitive: false,
    pairs: [],
    sequence: [],
    choices: [
      { id: "a", text: "<p>A</p>", correct: true, feedback: "<p>A is right because…</p>" },
      { id: "b", text: "<p>B</p>", correct: false, feedback: "<p>B is a trap.</p>" },
      { id: "c", text: "<p>C</p>", correct: false },
    ],
    feedback: { correct: "<p>Well done.</p>", incorrect: "<p>Not quite.</p>", any: "<p>Here's why.</p>" },
  };
  it("correct / incorrect, plus the picked choice's own feedback", () => {
    expect(feedbackFor(base, ["b"], false)).toEqual(["<p>Not quite.</p>", "<p>B is a trap.</p>"]);
    expect(feedbackFor(base, ["a"], true)).toEqual(["<p>Well done.</p>", "<p>A is right because…</p>"]);
  });
  it("any response: one message whatever the answer", () => {
    const q = { ...base, feedbackMode: "any" as const };
    expect(feedbackFor(q, ["b"], false)).toEqual(["<p>Here's why.</p>"]);
    expect(feedbackFor(q, ["a"], true)).toEqual(["<p>Here's why.</p>"]);
  });
  it("by choice: the picked answers' feedback, falling back to correct / incorrect", () => {
    const q = { ...base, feedbackMode: "choice" as const };
    expect(feedbackFor(q, ["b"], false)).toEqual(["<p>B is a trap.</p>"]);
    expect(feedbackFor(q, ["c"], false)).toEqual(["<p>Not quite.</p>"]);
  });
  it("skips empty messages", () => {
    expect(feedbackFor({ ...base, feedback: { correct: "<p></p>" } }, ["c"], false)).toEqual([]);
  });
});
