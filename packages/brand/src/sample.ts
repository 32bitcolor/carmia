import { Course, type CourseInput } from "@courseforge/schema";
import { applyKit, type KitRef } from "./apply.ts";
import type { BrandKit } from "./kit.ts";

/**
 * A short course that exercises every surface and the main block families, so
 * a brand kit can be judged at a glance (kit editor preview, MCP
 * preview_brand_kit). Images are the bundled samples.
 */
export function brandSampleCourse(kit: BrandKit, ref: KitRef = { id: "preview", version: 0 }): Course {
  const n = kit.name;
  const input: CourseInput = {
    id: "brand-preview",
    title: `Welcome to ${n}`,
    description: `<p>A short sample course in the ${n} brand: type, colour, surfaces and interactions.</p>`,
    cover: { layout: "split", image: { src: "/golden/desk.jpg", alt: "A tidy desk with a laptop and notebook" }, eyebrow: `${n} Academy`, estimatedMinutes: 6, showLessonCount: true },
    lessons: [
      {
        id: "l1",
        title: "Working the way we do",
        blocks: [
          { id: "b1", type: "text", variant: "heading-paragraph", content: { heading: "Why this matters", body: `<p>Every course from ${n} should feel like ${n}. Headings, body text, links like <a href="#">this one</a>, and buttons all follow the brand.</p>` } },
          { id: "b2", type: "statement", variant: "band", style: { surface: "brand" }, content: { text: "<p>Great training is clear, kind and memorable.</p>" } },
          { id: "b3", type: "stats", variant: "cards", content: { items: [{ id: "s1", value: 92, suffix: "%", label: "of learners finish the course" }, { id: "s2", value: 4.8, label: "average rating out of 5" }, { id: "s3", value: 12, label: "minutes, start to finish" }] } },
          { id: "b4", type: "note", variant: "tip", content: { title: "Tip", body: "<p>Notes, cards and panels sit on solved surfaces, so text is always readable.</p>" } },
          {
            id: "b5",
            type: "accordion",
            variant: "cards",
            content: {
              items: [
                { id: "a1", title: "Our voice", body: `<p>${kit.guidance.voice ? kit.guidance.voice.split("\n")[0]!.replace(/[<>&]/g, "") : "Plain words, short sentences, and a warm tone."}</p>` },
                { id: "a2", title: "Our colours", body: "<p>The primary colour leads; secondary and accent colours support it.</p>" },
              ],
            },
          },
          {
            id: "b6",
            type: "knowledge-check",
            variant: "default",
            style: { surface: "subtle" },
            content: {
              kind: "single",
              question: "<p>Which of these should feel on-brand?</p>",
              choices: [
                { id: "c1", text: "<p>Every course, page and slide</p>", correct: true },
                { id: "c2", text: "<p>Only the cover</p>" },
              ],
              feedback: { correct: "<p>Exactly. Consistency builds trust.</p>", incorrect: "<p>Not quite: the whole experience carries the brand.</p>" },
            },
          },
          { id: "b7", type: "quote", variant: "card", style: { surface: "inverse" }, content: { text: "<p>It finally looks like us.</p>", name: "Alex Rivera", role: "Learning Lead" } },
          { id: "b8", type: "button", variant: "single", content: { items: [{ id: "x1", label: "Continue learning", action: { kind: "url", url: "https://example.com" } }] } },
        ],
      },
      { id: "l2", title: "Next steps", blocks: [{ id: "c1", type: "text", variant: "paragraph", content: { body: "<p>More to come.</p>" } }] },
    ],
  };
  const course = Course.parse(input);
  const { theme, cover } = applyKit(course, kit, ref);
  return { ...course, theme, cover };
}
