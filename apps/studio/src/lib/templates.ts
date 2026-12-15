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
  deck: {
    label: "Training Deck",
    description: "Slides to present live or share: one block per slide, with speaker notes.",
    build: (title: string): CourseInput => ({
      id: "",
      title,
      format: "deck",
      theme: { preset: "meridian" },
      cover: { eyebrow: "Training session", image: { src: "/golden/meeting-room.jpg", alt: "", decorative: true } },
      lessons: [
        {
          id: "lesson-1",
          title: "Why this matters",
          blocks: [
            { id: "b1", type: "statement", variant: "bold", content: { text: "<p>One sentence your audience should remember.</p>" }, notes: "Open with a question or a story. Speaker notes like these show only in presenter view." },
            {
              id: "b2",
              type: "stats",
              variant: "cards",
              content: {
                heading: "The numbers behind it",
                items: [
                  { id: "s1", value: 3, label: "a figure that makes the case" },
                  { id: "s2", value: 40, suffix: "%", label: "another figure" },
                  { id: "s3", value: 2, suffix: "×", label: "one more" },
                ],
              },
              notes: "Say where the figures come from.",
            },
          ],
        },
        {
          id: "lesson-2",
          title: "How it works",
          blocks: [
            {
              id: "b3",
              type: "process",
              variant: "steps",
              content: {
                heading: "Three steps",
                items: [
                  { id: "p1", title: "First", body: "<p>What happens first.</p>" },
                  { id: "p2", title: "Then", body: "<p>What happens next.</p>" },
                  { id: "p3", title: "Finally", body: "<p>How it ends.</p>" },
                ],
              },
            },
            { id: "b4", type: "image", variant: "image-text", content: { image: { src: "/golden/sticky-wall.jpg", alt: "A wall of sticky notes" }, heading: "An example", body: "<p>Show it in practice.</p>" } },
            { id: "b5", type: "list", variant: "numbered", content: { heading: "Key takeaways", items: [{ id: "k1", text: "<p>The first thing to remember.</p>" }, { id: "k2", text: "<p>The second.</p>" }, { id: "k3", text: "<p>The third.</p>" }] }, notes: "Pause for questions." },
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
