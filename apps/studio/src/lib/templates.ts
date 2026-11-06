import type { CourseInput } from "@courseforge/schema";
import golden from "../../../../examples/golden/the-art-of-feedback.json";

export const TEMPLATES = {
  blank: {
    label: "Blank course",
    description: "One lesson, ready for your content.",
    build: (title: string): CourseInput => ({
      id: "",
      title,
      theme: { preset: "meridian" },
      lessons: [
        {
          id: "lesson-1",
          title: "Introduction",
          blocks: [{ id: "b1", type: "text", variant: "heading-paragraph", content: { heading: "Welcome", body: "<p>Start writing here.</p>" } }],
        },
      ],
    }),
  },
  microlearning: {
    label: "Microlearning",
    description: "One focused page for a single objective: no cover or menu.",
    build: (title: string): CourseInput => ({
      id: "",
      title,
      format: "microlearning",
      theme: { preset: "meridian" },
      // Like Rise's microlearning: a full-screen image cover, then one block per screen.
      lessonHeader: { surface: "image", image: { src: "/golden/hero-perspective.jpg", alt: "", decorative: true }, size: "full", overlay: { tone: "dark", opacity: 0.55 } },
      navigation: { blocks: "step" },
      lessons: [
        {
          id: "lesson-1",
          title,
          blocks: [
            { id: "b1", type: "text", variant: "paragraph", content: { body: "<p>Start with why this matters to the learner, in a sentence or two.</p>" } },
            { id: "b2", type: "text", variant: "heading-paragraph", content: { heading: "The one thing to remember", body: "<p>Explain the idea, with an example.</p>" } },
            {
              id: "b3",
              type: "knowledge-check",
              variant: "default",
              content: {
                kind: "single",
                question: "<p>Check understanding with one question.</p>",
                choices: [
                  { id: "c1", text: "The right answer", correct: true },
                  { id: "c2", text: "A plausible wrong answer", correct: false },
                ],
              },
            },
          ],
        },
      ],
    }),
  },
  sample: {
    label: "Sample: The Art of Giving Feedback",
    description: "Three lessons showing every block type and the motion system.",
    build: (title: string): CourseInput => ({ ...(golden as CourseInput), id: "", title }),
  },
} as const;

export type TemplateId = keyof typeof TEMPLATES;
