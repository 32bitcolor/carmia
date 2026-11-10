import { describe, expect, it } from "vitest";
import { Course } from "@courseforge/schema";
import { storyboardToCourse } from "./storyboard.ts";

describe("storyboardToCourse", () => {
  const { course, notes } = storyboardToCourse({
    title: "Spot the Phish",
    description: "Recognise phishing before you click.",
    objectives: ["Identify five red flags in an email", "Report a suspicious message"],
    screens: [
      { id: "s1", title: "Why phishing works", type: "intro", onScreenText: "# It's not about being careless\n\nPhishing borrows **trust**.\n\n- Trust\n- Urgency\n- One small ask", narration: "Welcome. In ten minutes…", objectives: ["Identify five red flags in an email"] },
      { id: "s2", title: "Check yourself", type: "knowledge_check", onScreenText: "Which is a red flag?\n\n- [x] A mismatched sender address\n- [ ] A meeting you expected" },
      { id: "s3", title: "Watch: a real phish", type: "video", visualNotes: "Screen recording of an inbox." },
      { id: "s4", title: "Wrap-up", type: "summary", onScreenText: "> [!TIP]\n> Pause, then check another way." },
    ],
    assessmentItems: [{ prompt: "What should you do first?", type: "multiple_choice", objectives: ["Report a suspicious message"] }],
  });

  it("makes a valid course", () => {
    expect(() => Course.parse({ ...course, id: "x" })).not.toThrow();
  });
  it("one lesson per screen, knowledge checks joining the screen before", () => {
    expect(course.lessons.map((l) => l.title)).toEqual(["Why phishing works", "Watch: a real phish", "Wrap-up"]);
    expect(course.lessons[0]!.blocks!.some((b) => b.type === "knowledge-check")).toBe(true);
  });
  it("keeps screen headings inside the lesson", () => {
    const first = course.lessons[0]!.blocks![0] as { type: string; content: { heading?: string } };
    expect(JSON.stringify(first)).toContain("careless");
  });
  it("turns tips into notes", () => {
    expect(course.lessons[2]!.blocks!.some((b) => b.type === "note")).toBe(true);
  });
  it("puts objectives in the description", () => {
    expect(course.description).toContain("Identify five red flags");
  });
  it("sends builder-only text to build notes, never to blocks", () => {
    expect(JSON.stringify(course)).not.toContain("Welcome. In ten minutes");
    expect(notes.find((n) => n.label === "Narration / VO")?.body).toContain("Welcome");
    expect(notes.some((n) => n.label === "Screen type" && n.body.includes("video"))).toBe(true);
    expect(notes.some((n) => n.label === "On-screen text" && n.lessonId === course.lessons[1]!.id)).toBe(true);
    expect(notes.find((n) => n.label === "Assessment items")?.body).toContain("What should you do first?");
  });
});
