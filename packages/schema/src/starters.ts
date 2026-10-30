import {
  AccordionBlock, ContinueBlock, DividerBlock, FlashcardsBlock, ImageBlock, KnowledgeCheckBlock, ListBlock, NoteBlock, ProcessBlock,
  QuoteBlock, StatementBlock, StatsBlock, TabsBlock, TextBlock, GalleryBlock, ButtonBlock, VideoBlock, type BlockInput, type BlockType,
} from "./blocks.ts";
import type { QuestionInput, QuestionKind } from "./questions.ts";

/** Per-type Zod schemas (used by the editor's generated inspector and by MCP tool docs). */
export const BLOCK_SCHEMAS = {
  text: TextBlock,
  statement: StatementBlock,
  note: NoteBlock,
  quote: QuoteBlock,
  list: ListBlock,
  image: ImageBlock,
  divider: DividerBlock,
  continue: ContinueBlock,
  accordion: AccordionBlock,
  tabs: TabsBlock,
  flashcards: FlashcardsBlock,
  process: ProcessBlock,
  stats: StatsBlock,
  gallery: GalleryBlock,
  button: ButtonBlock,
  video: VideoBlock,
  "knowledge-check": KnowledgeCheckBlock,
} as const;

/** Example content for a new question of a kind (also used to fill the fields when an author switches kind). */
export function starterQuestion(kind: QuestionKind): Omit<QuestionInput, "id"> {
  switch (kind) {
    case "fill-in":
      return { kind, question: "<p>Complete the sentence: the opposite of hot is …</p>", answers: ["cold"] };
    case "matching":
      return { kind, question: "<p>Match each term to its meaning.</p>", pairs: [{ id: uid(), prompt: "Term one", match: "Meaning one" }, { id: uid(), prompt: "Term two", match: "Meaning two" }, { id: uid(), prompt: "Term three", match: "Meaning three" }] };
    case "ordering":
      return { kind, question: "<p>Put these steps in the right order.</p>", sequence: ["First step", "Second step", "Third step"].map((text) => ({ id: uid(), text })) };
    case "multiple":
      return { kind, question: "<p>Which of these apply? Select all that are correct.</p>", choices: [{ id: uid(), text: "<p>A correct answer</p>", correct: true }, { id: uid(), text: "<p>Another correct answer</p>", correct: true }, { id: uid(), text: "<p>A plausible distractor</p>" }] };
    default:
      return { kind: "single", question: "<p>Ask a question about what learners just read.</p>", choices: [{ id: uid(), text: "<p>The correct answer</p>", correct: true }, { id: uid(), text: "<p>A plausible distractor</p>" }, { id: uid(), text: "<p>Another plausible distractor</p>" }], feedback: { correct: "<p>Explain why this is right.</p>", incorrect: "<p>Point learners back to the key idea.</p>" } };
  }
}

/** Switch a question's kind, keeping its text and filling the new kind's fields if they're empty. */
export function withKind<T extends { kind?: QuestionKind; question?: string; choices?: unknown[]; answers?: unknown[]; pairs?: unknown[]; sequence?: unknown[] }>(q: T, kind: QuestionKind): T {
  const s = starterQuestion(kind) as Record<string, unknown>;
  const out: Record<string, unknown> = { ...q, kind };
  for (const f of ["choices", "answers", "pairs", "sequence"] as const) if (!(q[f] as unknown[] | undefined)?.length && s[f]) out[f] = s[f];
  // Single choice needs exactly one correct answer; keep the first.
  if (kind === "single" && Array.isArray(out.choices)) {
    let seen = false;
    out.choices = (out.choices as { correct?: boolean }[]).map((c) => {
      const correct = !!c.correct && !seen;
      if (correct) seen = true;
      return { ...c, correct };
    });
  }
  return out as T;
}

const PLACEHOLDER_IMAGE = { src: "/golden/valley.jpg", alt: "Mountains above a lake at dusk", focal: { x: 0.5, y: 0.5 } };
const uid = () => Math.random().toString(36).slice(2, 9);

/**
 * Starter content for a newly inserted block: realistic enough to show the
 * layout, obviously placeholder so authors replace it.
 */
export function starterBlock(type: BlockType): Omit<BlockInput, "id"> {
  switch (type) {
    case "text":
      return { type, variant: "heading-paragraph", content: { heading: "Section heading", body: "<p>Write your content here. Keep paragraphs short and focused on one idea.</p>" } };
    case "statement":
      return { type, variant: "bold", content: { text: "<p>One key idea your learners must remember.</p>" } };
    case "note":
      return { type, variant: "tip", content: { title: "Tip", body: "<p>Add a helpful aside or practical tip.</p>" } };
    case "quote":
      return { type, variant: "classic", content: { text: "<p>A memorable quote from an expert or learner.</p>", name: "Name Surname", role: "Role" } };
    case "list":
      return { type, variant: "bulleted", content: { items: [1, 2, 3].map((n) => ({ id: uid(), text: `<p>Point ${n}</p>` })) } };
    case "image":
      return { type, variant: "centered", content: { image: PLACEHOLDER_IMAGE, caption: "Add a caption" } };
    case "divider":
      return { type, variant: "line", content: {} };
    case "continue":
      return { type, variant: "button", content: { label: "Continue" } };
    case "accordion":
      return { type, variant: "default", content: { items: ["First topic", "Second topic", "Third topic"].map((t) => ({ id: uid(), title: t, body: "<p>Details for this topic.</p>" })) } };
    case "tabs":
      return { type, variant: "underline", content: { items: ["First", "Second", "Third"].map((t) => ({ id: uid(), title: t, body: `<p>Content for the ${t.toLowerCase()} tab.</p>` })) } };
    case "flashcards":
      return { type, variant: "grid", content: { items: [1, 2, 3].map((n) => ({ id: uid(), front: { text: `<p>Term ${n}</p>` }, back: { text: `<p>Definition ${n}</p>` } })) } };
    case "process":
      return { type, variant: "steps", content: { items: ["Plan", "Do", "Review"].map((t) => ({ id: uid(), title: t, body: `<p>Describe the ${t.toLowerCase()} step.</p>` })) } };
    case "stats":
      return { type, variant: "row", content: { items: [{ id: uid(), value: 87, suffix: "%", label: "Describe what this number means" }, { id: uid(), value: 3, suffix: "×", label: "Another headline figure" }] } };
    case "gallery":
      return {
        type,
        variant: "carousel",
        content: {
          items: [
            { id: uid(), image: { src: "/golden/valley.jpg", alt: "Mountains above a lake at dusk" }, caption: "First image" },
            { id: uid(), image: { src: "/golden/canoe.jpg", alt: "Two people in a canoe on a misty lake" }, caption: "Second image" },
            { id: uid(), image: { src: "/golden/waterfall.jpg", alt: "A person in front of a waterfall with a rainbow" }, caption: "Third image" },
          ],
        },
      };
    case "button":
      return { type, variant: "single", content: { items: [{ id: uid(), label: "Open the resource", action: { kind: "url", url: "https://example.com" } }] } };
    case "video":
      return { type, variant: "default", content: { source: "embed", src: "", title: "", caption: "Paste a YouTube or Vimeo link, or upload a video, in the block settings." } };
    case "knowledge-check":
      return {
        type,
        variant: "default",
        style: { surface: "subtle" },
        content: {
          kind: "single",
          question: "<p>Ask a question about what learners just read.</p>",
          choices: [
            { id: uid(), text: "<p>The correct answer</p>", correct: true },
            { id: uid(), text: "<p>A plausible distractor</p>" },
            { id: uid(), text: "<p>Another plausible distractor</p>" },
          ],
          feedback: { correct: "<p>Explain why this is right.</p>", incorrect: "<p>Point learners back to the key idea.</p>" },
        },
      } as Omit<BlockInput, "id">;
  }
}
