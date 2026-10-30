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
