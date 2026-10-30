import { z } from "zod";
import { BlockStyle, Id, Media, PlainText, RichText } from "./primitives.ts";

/**
 * Every block shares { id, type, variant, style } and has a typed `content`.
 * `variant` is the layout (Rise's "Statement A/B/C/D" etc.) and never changes
 * the content shape, so switching variant is always lossless.
 */
function block<T extends string, const V extends readonly [string, ...string[]], C extends z.ZodType>(
  type: T,
  variants: V,
  content: C,
  description: string,
) {
  return z
    .object({
      id: Id,
      type: z.literal(type),
      variant: z.enum(variants).default(variants[0]),
      style: BlockStyle.default(BlockStyle.parse({})),
      content,
    })
    .describe(description);
}

const ItemId = { id: Id };

export const TextBlock = block(
  "text",
  ["paragraph", "heading-paragraph", "heading", "columns"],
  z.object({
    heading: PlainText.optional(),
    body: RichText.default(""),
    columns: z.array(RichText).max(4).optional().describe("Used by the 'columns' variant (2–4 columns)"),
  }),
  "Body text, with optional heading or multiple columns",
);

export const StatementBlock = block(
  "statement",
  ["bold", "rule", "band", "marker"],
  z.object({ text: RichText, attribution: PlainText.optional() }),
  "A key idea set large to stand out. Variants: bold (big type), rule (top/bottom rules), band (filled brand band), marker (accent bar)",
);

export const NoteBlock = block(
  "note",
  ["info", "tip", "warning", "success"],
  z.object({ title: PlainText.optional(), body: RichText }),
  "A callout box for supplementary information, tips or warnings",
);

export const QuoteBlock = block(
  "quote",
  ["classic", "large", "card", "on-image"],
  z.object({
    text: RichText,
    name: PlainText.optional(),
    role: PlainText.optional(),
    avatar: Media.optional(),
    image: Media.optional().describe("Background image for the 'on-image' variant"),
  }),
  "A quotation with optional attribution and avatar",
);

export const ListBlock = block(
  "list",
  ["bulleted", "numbered", "checklist", "cards"],
  z.object({
    heading: PlainText.optional(),
    items: z.array(z.object({ ...ItemId, text: RichText })).min(1),
  }),
  "A list of points. 'checklist' lets learners tick items; 'cards' shows each point as a numbered card",
);

export const ImageBlock = block(
  "image",
  ["centered", "full", "hero", "image-text", "text-on-image"],
  z.object({
    image: Media,
    caption: PlainText.optional(),
    heading: PlainText.optional().describe("Used by hero, image-text and text-on-image"),
    body: RichText.optional(),
    imageSide: z.enum(["left", "right"]).default("left").describe("Image position for 'image-text'"),
  }),
  "An image, optionally with text beside or over it",
);

export const DividerBlock = block(
  "divider",
  ["line", "numbered", "spacer", "ornament"],
  z.object({ number: z.number().int().optional(), label: PlainText.optional() }),
  "A visual separator between sections",
);

export const ContinueBlock = block(
  "continue",
  ["button"],
  z.object({
    label: PlainText.default("Continue"),
    requireCompletion: z
      .boolean()
      .default(false)
      .describe("Learner must complete the interactive block directly above before continuing"),
  }),
  "Hides everything below it until the learner clicks continue",
);

const Panel = z.object({ ...ItemId, title: PlainText, body: RichText, media: Media.optional() });

export const AccordionBlock = block(
  "accordion",
  ["default", "cards"],
  z.object({ heading: PlainText.optional(), items: z.array(Panel).min(1), allowMultiple: z.boolean().default(false) }),
  "Expandable sections that let learners open one topic at a time",
);

export const TabsBlock = block(
  "tabs",
  ["underline", "pills"],
  z.object({ heading: PlainText.optional(), items: z.array(Panel).min(2) }),
  "Content split across switchable tabs",
);

export const FlashcardsBlock = block(
  "flashcards",
  ["grid", "stack"],
  z.object({
    heading: PlainText.optional(),
    items: z
      .array(
        z.object({
          ...ItemId,
          front: z.object({ text: RichText.default(""), image: Media.optional() }),
          back: z.object({ text: RichText }),
        }),
      )
      .min(1),
  }),
  "Cards learners flip to reveal the answer. 'grid' shows all cards, 'stack' shows one at a time",
);

export const ProcessBlock = block(
  "process",
  ["steps", "timeline"],
  z.object({
    heading: PlainText.optional(),
    items: z.array(z.object({ ...ItemId, title: PlainText, body: RichText, media: Media.optional() })).min(2),
  }),
  "An ordered sequence: numbered steps or a vertical timeline",
);

export const StatsBlock = block(
  "stats",
  ["row", "cards"],
  z.object({
    heading: PlainText.optional(),
    items: z
      .array(
        z.object({
          ...ItemId,
          value: z.number(),
          decimals: z.number().int().min(0).max(3).default(0),
          prefix: PlainText.default(""),
          suffix: PlainText.default(""),
          label: PlainText,
        }),
      )
      .min(1)
      .max(4),
    source: PlainText.optional(),
  }),
  "Headline numbers that count up when they come into view",
);

export const GalleryBlock = block(
  "gallery",
  ["carousel", "grid-2", "grid-3", "grid-4"],
  z.object({
    heading: PlainText.optional(),
    items: z.array(z.object({ ...ItemId, image: Media, caption: PlainText.optional() })).min(1).max(24),
    lightbox: z.boolean().default(true).describe("Clicking an image opens it full screen"),
  }),
  "Several images as a carousel or a grid, with an optional full-screen lightbox",
);

export const ButtonAction = z
  .object({
    kind: z.enum(["url", "lesson", "email"]).default("url"),
    url: z.string().optional().describe("Web address (for kind 'url')"),
    lessonId: z.string().optional().describe("Lesson to jump to (for kind 'lesson')"),
    email: z.string().optional().describe("Email address (for kind 'email')"),
  })
  .describe("What the button does");

export const ButtonBlock = block(
  "button",
  ["single", "stack"],
  z.object({
    heading: PlainText.optional(),
    body: RichText.optional(),
    align: z.enum(["start", "center"]).default("start"),
    items: z
      .array(z.object({ ...ItemId, label: PlainText, action: ButtonAction.default({ kind: "url" }), emphasis: z.enum(["primary", "secondary"]).default("primary") }))
      .min(1)
      .max(6),
  }),
  "Call-to-action buttons: open a link, jump to a lesson or send an email. 'stack' shows several with a description",
);

export const VideoBlock = block(
  "video",
  ["default", "wide"],
  z.object({
    source: z.enum(["file", "embed"]).default("embed").describe("'file' for an uploaded video, 'embed' for YouTube or Vimeo"),
    src: z.string().default("").describe("Uploaded video path, or a YouTube/Vimeo URL"),
    title: PlainText.default("").describe("Describes the video for screen readers"),
    poster: Media.optional().describe("Image shown before playback (uploaded videos)"),
    captions: z
      // src may be empty while the author is still uploading the file; the player skips empty tracks.
      .array(z.object({ ...ItemId, src: z.string().default("").describe("WebVTT file path"), label: PlainText.default("English"), lang: z.string().default("en") }))
      .default([])
      .describe("WebVTT caption files (uploaded videos)"),
    caption: PlainText.optional(),
    transcript: RichText.optional().describe("Full transcript, shown in an expandable section"),
  }),
  "A video: an uploaded file with captions, or a privacy-enhanced YouTube/Vimeo embed",
);

export const KnowledgeCheckBlock = block(
  "knowledge-check",
  ["default"],
  z.object({
    kind: z.enum(["single", "multiple"]).default("single"),
    question: RichText,
    choices: z
      .array(z.object({ ...ItemId, text: RichText, correct: z.boolean().default(false), feedback: RichText.optional() }))
      .min(2)
      .max(8),
    feedback: z.object({ correct: RichText.optional(), incorrect: RichText.optional() }).default({}),
    allowRetry: z.boolean().default(true),
  }),
  "An ungraded practice question with feedback (single or multiple correct answers)",
);

export const Block = z.discriminatedUnion("type", [
  TextBlock,
  StatementBlock,
  NoteBlock,
  QuoteBlock,
  ListBlock,
  ImageBlock,
  DividerBlock,
  ContinueBlock,
  AccordionBlock,
  TabsBlock,
  FlashcardsBlock,
  ProcessBlock,
  StatsBlock,
  GalleryBlock,
  ButtonBlock,
  VideoBlock,
  KnowledgeCheckBlock,
]);
export type Block = z.infer<typeof Block>;
export type BlockInput = z.input<typeof Block>;
export type BlockType = Block["type"];
export type BlockOf<T extends BlockType> = Extract<Block, { type: T }>;
