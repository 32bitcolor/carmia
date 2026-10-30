import {
  AccordionBlock, ContinueBlock, DividerBlock, FlashcardsBlock, ImageBlock, KnowledgeCheckBlock, ListBlock, NoteBlock, ProcessBlock,
  QuoteBlock, StatementBlock, StatsBlock, TabsBlock, TextBlock, type BlockInput, type BlockType,
} from "./blocks.ts";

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
  "knowledge-check": KnowledgeCheckBlock,
} as const;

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
