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
  sample: {
    label: "Sample: The Art of Giving Feedback",
    description: "Three lessons showing every block type and the motion system.",
    build: (title: string): CourseInput => ({ ...(golden as CourseInput), id: "", title }),
  },
} as const;

export type TemplateId = keyof typeof TEMPLATES;
