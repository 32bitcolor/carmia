import { starterBlock, type BlockInput } from "@courseforge/schema";

/**
 * Built-in whole-lesson templates (Rise's "Add lesson → From template"). Like any template, they can also be
 * inserted into an existing lesson.
 */
let seq = 0;
const b = (type: Parameters<typeof starterBlock>[0], patch: Partial<BlockInput> = {}): BlockInput => ({ id: `lt${++seq}`, ...starterBlock(type), ...patch }) as BlockInput;

export const LESSON_TEMPLATES: { id: string; name: string; description: string; group: "lesson"; blocks: () => BlockInput[] }[] = [
  {
    id: "builtin:lesson-intro",
    name: "Introduction",
    description: "A lesson that opens a course: a hero, what learners will be able to do, and a Continue.",
    group: "lesson" as const,
    blocks: () => [
      b("hero"),
      b("list", { variant: "checklist", content: { heading: "By the end of this course you'll be able to", items: [{ id: "a", text: "<p>Describe the first outcome</p>" }, { id: "b", text: "<p>Apply the second outcome</p>" }, { id: "c", text: "<p>Decide on the third outcome</p>" }] } as never }),
      b("text", { content: { heading: "Why it matters", body: "<p>One short paragraph on why this is worth learners' time.</p>" } as never }),
      b("continue"),
    ],
  },
  {
    id: "builtin:lesson-practice",
    name: "Practice",
    description: "Try it out: a short explanation, a branching scenario, then a knowledge check.",
    group: "lesson" as const,
    blocks: () => [
      b("text", { content: { heading: "Put it into practice", body: "<p>Set up the situation learners are about to work through.</p>" } as never }),
      b("scenario"),
      b("knowledge-check"),
    ],
  },
  {
    id: "builtin:lesson-summary",
    name: "Summary",
    description: "Close the course: the key takeaway, a checklist to act on, and where to go next.",
    group: "lesson" as const,
    blocks: () => [
      b("statement", { variant: "band", style: { surface: "brand" } as never }),
      b("list", { variant: "checklist", content: { heading: "Before you go", items: [{ id: "a", text: "<p>One thing to try this week</p>" }, { id: "b", text: "<p>One conversation to have</p>" }, { id: "c", text: "<p>One habit to drop</p>" }] } as never }),
      b("button"),
    ],
  },
];
