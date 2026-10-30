import { describe, expect, it } from "vitest";
import { buildQuizQuestions } from "./quiz.tsx";
import { correctAnswer, describeAnswer, gradeQuestion, initialAnswer, isAnswered, shuffled, type QuestionData } from "./questions.ts";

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
