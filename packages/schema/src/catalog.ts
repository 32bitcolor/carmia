import type { BlockType } from "./blocks.ts";
import type { ColumnWidth, Surface } from "./primitives.ts";

export type BlockCategory = "text" | "media" | "interactive" | "assessment" | "structure";

export interface BlockMeta {
  type: BlockType;
  label: string;
  category: BlockCategory;
  /** Guidance for authors and AI agents: when this block is the right choice. */
  useWhen: string;
  defaultWidth: ColumnWidth;
  defaultSurface: Surface;
  /** Repeated children that can be staggered on entrance. */
  hasItems: boolean;
  variants: Record<string, string>;
}

/**
 * Pure-data catalogue of every block. The editor's block picker, the MCP
 * `list_block_types` tool and the docs are all generated from this.
 */
export const BLOCK_CATALOG: Record<BlockType, BlockMeta> = {
  text: {
    type: "text",
    label: "Text",
    category: "text",
    useWhen: "Explaining a concept in prose. Keep paragraphs short; break long text up with other blocks.",
    defaultWidth: "text",
    defaultSurface: "page",
    hasItems: false,
    variants: {
      paragraph: "Body text only",
      "heading-paragraph": "Heading followed by body text",
      heading: "A section heading on its own",
      columns: "Two to four side-by-side columns",
    },
  },
  statement: {
    type: "statement",
    label: "Statement",
    category: "text",
    useWhen: "One key takeaway that learners must not miss. Use sparingly: at most one or two per lesson.",
    defaultWidth: "narrow",
    defaultSurface: "page",
    hasItems: false,
    variants: {
      bold: "Large display type",
      rule: "Framed by top and bottom rules",
      band: "Full-width brand-coloured band",
      marker: "Accent bar beside the text",
    },
  },
  note: {
    type: "note",
    label: "Note",
    category: "text",
    useWhen: "Supplementary information, a tip, or a caution that sits beside the main flow.",
    defaultWidth: "text",
    defaultSurface: "page",
    hasItems: false,
    variants: { info: "Neutral information", tip: "Helpful tip", warning: "Caution", success: "Positive outcome" },
  },
  quote: {
    type: "quote",
    label: "Quote",
    category: "text",
    useWhen: "A human voice: testimonial, expert opinion or memorable line.",
    defaultWidth: "narrow",
    defaultSurface: "page",
    hasItems: false,
    variants: {
      classic: "Quotation mark with attribution",
      large: "Oversized editorial pull quote",
      card: "Quote in a raised card with avatar",
      "on-image": "Quote over a full-width photo",
    },
  },
  list: {
    type: "list",
    label: "List",
    category: "text",
    useWhen: "Three to seven parallel points, steps without detail, or a checklist.",
    defaultWidth: "text",
    defaultSurface: "page",
    hasItems: true,
    variants: {
      bulleted: "Bulleted list",
      numbered: "Numbered list",
      checklist: "Learners can tick items off",
      cards: "Each point in its own numbered card",
    },
  },
  image: {
    type: "image",
    label: "Image",
    category: "media",
    useWhen: "A photo or illustration that carries meaning. Always write alt text.",
    defaultWidth: "text",
    defaultSurface: "page",
    hasItems: false,
    variants: {
      centered: "Image in the reading column",
      full: "Edge-to-edge image",
      hero: "Large cinematic image with heading",
      "image-text": "Image beside text",
      "text-on-image": "Text over the image with a scrim",
    },
  },
  divider: {
    type: "divider",
    label: "Divider",
    category: "structure",
    useWhen: "Marking a change of topic within a lesson.",
    defaultWidth: "text",
    defaultSurface: "page",
    hasItems: false,
    variants: { line: "Thin rule", numbered: "Numbered section marker", spacer: "Empty space", ornament: "Decorative mark" },
  },
  continue: {
    type: "continue",
    label: "Continue",
    category: "structure",
    useWhen: "Pacing: reveal the rest of the lesson in steps, optionally after an interaction is completed.",
    defaultWidth: "text",
    defaultSurface: "page",
    hasItems: false,
    variants: { button: "Continue button" },
  },
  accordion: {
    type: "accordion",
    label: "Accordion",
    category: "interactive",
    useWhen: "Optional detail or reference content learners can explore in any order.",
    defaultWidth: "text",
    defaultSurface: "page",
    hasItems: true,
    variants: { default: "Stacked rows", cards: "Each row is a raised card" },
  },
  tabs: {
    type: "tabs",
    label: "Tabs",
    category: "interactive",
    useWhen: "Two to five parallel categories or perspectives on the same topic.",
    defaultWidth: "wide",
    defaultSurface: "page",
    hasItems: true,
    variants: { underline: "Gliding underline tabs", pills: "Segmented pill tabs" },
  },
  flashcards: {
    type: "flashcards",
    label: "Flashcards",
    category: "interactive",
    useWhen: "Terms and definitions, or prompts learners should try to recall before revealing.",
    defaultWidth: "wide",
    defaultSurface: "page",
    hasItems: true,
    variants: { grid: "All cards in a grid", stack: "One card at a time" },
  },
  process: {
    type: "process",
    label: "Process",
    category: "interactive",
    useWhen: "An ordered procedure or a chronology.",
    defaultWidth: "text",
    defaultSurface: "page",
    hasItems: true,
    variants: { steps: "Numbered steps", timeline: "Vertical timeline" },
  },
  stats: {
    type: "stats",
    label: "Stats",
    category: "media",
    useWhen: "One to four headline numbers that make the case for why a topic matters.",
    defaultWidth: "wide",
    defaultSurface: "page",
    hasItems: true,
    variants: { row: "Numbers in a row", cards: "Numbers in raised cards" },
  },
  gallery: {
    type: "gallery",
    label: "Gallery",
    category: "media",
    useWhen: "Several related images: examples, before/after, a set of products or places.",
    defaultWidth: "wide",
    defaultSurface: "page",
    hasItems: true,
    variants: { carousel: "One image at a time with arrows", "grid-2": "Two-column grid", "grid-3": "Three-column grid", "grid-4": "Four-column grid" },
  },
  button: {
    type: "button",
    label: "Button",
    category: "interactive",
    useWhen: "A clear next action: open a resource, jump to a lesson, or contact someone.",
    defaultWidth: "text",
    defaultSurface: "page",
    hasItems: true,
    variants: { single: "Buttons in a row", stack: "Heading, description and buttons in a panel" },
  },
  video: {
    type: "video",
    label: "Video",
    category: "media",
    useWhen: "Demonstrations, interviews or stories that need motion and sound. Add captions and a transcript.",
    defaultWidth: "text",
    defaultSurface: "page",
    hasItems: false,
    variants: { default: "Video in the reading column", wide: "Wider, more cinematic video" },
  },
  "knowledge-check": {
    type: "knowledge-check",
    label: "Knowledge check",
    category: "assessment",
    useWhen: "Practice retrieval right after teaching a concept. Write plausible distractors and feedback.",
    defaultWidth: "text",
    defaultSurface: "subtle",
    hasItems: false,
    variants: { default: "Question card" },
  },
};
