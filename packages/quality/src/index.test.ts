import { Course } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import golden from "../../../examples/golden/the-art-of-feedback.json";
import { validateCourse } from "./index.ts";

describe("validateCourse", () => {
  it("passes the golden sample with no errors", () => {
    const r = validateCourse(Course.parse(golden));
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.stats.lessons).toBe(4);
    expect(r.stats.knowledgeChecks).toBe(2);
  });

  it("finds accessibility and reference problems", () => {
    const c = Course.parse({
      id: "x",
      title: "Broken",
      lessons: [
        {
          id: "a",
          title: "One",
          blocks: [
            { id: "i", type: "image", content: { image: { src: "/x.jpg" } } },
            { id: "k", type: "knowledge-check", content: { question: "<p>Q</p>", choices: [{ id: "1", text: "<p>a</p>" }, { id: "2", text: "<p>b</p>" }] } },
            { id: "b", type: "button", content: { items: [{ id: "1", label: "Go", action: { kind: "lesson", lessonId: "nope" } }] } },
            { id: "v", type: "video", content: { source: "embed", src: "https://evil.example/v" } },
            { id: "c", type: "continue", content: {} },
          ],
        },
        { id: "e", title: "Empty", blocks: [] },
      ],
    });
    const codes = validateCourse(c).issues.map((i) => i.code);
    for (const code of ["alt-missing", "kc-no-answer", "button-lesson", "video-embed", "video-title", "continue-last", "lesson-empty"]) expect(codes).toContain(code);
    expect(validateCourse(c).ok).toBe(false);
  });
});

describe("questions and quizzes", () => {
  const base = (extra: object) => Course.parse({ id: "c", title: "T", description: "<p>d</p>", lessons: [{ id: "l1", title: "L", blocks: [{ id: "t", type: "text", content: { heading: "H", body: "<p>x</p>" } }] }], ...extra });
  it("checks answer keys for every question kind", () => {
    const c = base({});
    c.lessons[0]!.blocks.push(
      { id: "k1", type: "knowledge-check", variant: "default", style: c.lessons[0]!.blocks[0]!.style, content: { kind: "fill-in", question: "<p>Q</p>", answers: [" "], caseSensitive: false, choices: [], pairs: [], sequence: [], feedback: {}, allowRetry: true } } as never,
      { id: "k2", type: "knowledge-check", variant: "default", style: c.lessons[0]!.blocks[0]!.style, content: { kind: "single", question: "<p>Q</p>", bankId: "nope", answers: [], caseSensitive: false, choices: [], pairs: [], sequence: [], feedback: {}, allowRetry: true } } as never,
    );
    const codes = validateCourse(c).issues.map((i) => i.code);
    expect(codes).toContain("fillin-no-answer");
    expect(codes).toContain("kc-bank-missing");
  });
  it("checks quizzes and their bank draws", () => {
    const c = base({
      banks: [{ id: "b", title: "Pool", questions: [{ id: "q", kind: "single", question: "<p>?</p>", choices: [{ id: "a", text: "<p>A</p>", correct: true }, { id: "b", text: "<p>B</p>" }] }] }],
      lessons: [
        { id: "l1", title: "L", blocks: [{ id: "t", type: "text", content: { heading: "H", body: "<p>x</p>" } }] },
        { id: "q1", type: "quiz", title: "Quiz", quiz: { draws: [{ id: "d", bankId: "b", count: 5 }] } },
        { id: "q2", type: "quiz", title: "Empty quiz", quiz: {} },
      ],
    });
    const r = validateCourse(c);
    const codes = r.issues.map((i) => i.code);
    expect(codes).toContain("quiz-bank-small");
    expect(codes).toContain("quiz-empty");
    expect(codes).not.toContain("lesson-empty");
  });
});
