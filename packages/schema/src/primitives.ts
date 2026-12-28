import { z } from "zod";

export const Id = z.string().min(1).max(64).describe("Stable unique id (any string; nanoid recommended)");

/**
 * Rich text is a restricted HTML subset so that humans, Tiptap and LLMs can all
 * read and write it. Allowed: p, br, strong, em, u, s, a[href, data-open], code, mark, sub,
 * sup, ul, ol, li, h2 to h5, span[lang] for a phrase in another language, and the formatting in text-style.ts. Anything else is stripped by the player's sanitizer.
 */
// Marker checks (they always pass) identify text fields to translation tools, and,
// unlike metadata, they survive .describe(), .default() and other clones.
export const RICH_TEXT_MARK = (_: string) => true;
export const PLAIN_TEXT_MARK = (_: string) => true;
export const INLINE_TEXT_MARK = (_: string) => true;

export const RichText = z
  .string()
  .refine(RICH_TEXT_MARK)
  // "x-cf-rich" survives a field's own .describe(), so the editor still knows it's rich text.
  .meta({ "x-cf-rich": true })
  .describe("Restricted HTML: p, h2 to h5, br, strong, em, u, s, a[href], code, mark, sub, sup, ul, ol, li. Formatting, used sparingly: <p style=\"text-align: center\"> (left, center, right, justify; line-height 1 to 3; margin-left in steps of 2em) and <span style=\"color: #0f766e; background-color: #fef08a; font-size: 24px; font-family: heading; letter-spacing: 1px\">; colors are adjusted for contrast. Put a formula in a sentence with <span data-math=\"x^2\"></span> (LaTeX, the element left empty; use the math block for one on its own line). Mark a word or phrase that isn't in the course's language with <span lang=\"fr\">déjà vu</span> (its BCP 47 code), so screen readers say it properly; not names, or words English has adopted. Link a glossary term with <a href=\"#term:ID\">word</a> and a footnote with <a href=\"#fn:ID\">*</a> (ids from the course glossary / footnotes). A link to a website opens in a new tab; add data-open=\"window\" for a new window or data-open=\"same\" to leave the course in the same tab. Link to a lesson with <a href=\"#lesson:LESSON_ID\">text</a> (or #lesson:LESSON_ID/BLOCK_ID for one block)");

export const PlainText = z.string().refine(PLAIN_TEXT_MARK).describe("Plain text, no markup");

/** A heading, name or caption: plain words, which can be formatted (text-style.ts tells which it is). */
export const InlineText = z.string().refine(INLINE_TEXT_MARK).meta({ "x-cf-inline": true }).describe("Plain text on one line. Can hold inline formatting: strong, em, u, s, mark, sub, sup, a[href], and span with the same lang and style as rich text; wrap it in <p style=\"text-align: center\"> to align it");

export const Media = z
  .object({
    src: z.string().min(1).describe("URL or asset path"),
    alt: PlainText.default("").describe("Alternative text. Required unless decorative is true"),
    decorative: z.boolean().default(false).describe("Purely decorative image: hidden from screen readers"),
    focal: z
      .object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })
      .default({ x: 0.5, y: 0.5 })
      .describe("Focal point (0..1) kept in view when the image is cropped"),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
    credit: PlainText.optional().describe("Attribution shown in small print"),
  })
  .describe("An image reference");
export type Media = z.infer<typeof Media>;

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
export const HexColor = z.string().regex(HEX_COLOR).describe("A color as #rrggbb");
export type HexColor = z.infer<typeof HexColor>;

export const Narration = z
  .object({
    src: z.string().min(1).describe("Audio file (MP3, M4A, OGG, WAV, WebM)"),
    transcript: RichText.optional().describe("What the narration says. Strongly recommended: learners who can't hear it read it instead (WCAG 1.2.1)"),
    position: z.enum(["top", "bottom"]).default("bottom").describe("The player above or below the block's content"),
    source: z.enum(["upload", "record", "ai"]).optional().describe("Where the audio came from"),
    voice: PlainText.optional().describe("The AI voice used (source 'ai')"),
  })
  .describe("Audio narration for a block: a compact player with a transcript");
export type Narration = z.infer<typeof Narration>;

export const Surface = z
  .enum(["page", "subtle", "raised", "brand", "brand-tint", "inverse"])
  .describe("Background surface. Text colors are solved automatically for contrast on every surface");
export type Surface = z.infer<typeof Surface>;

export const ColumnWidth = z.enum(["narrow", "text", "wide", "full"]).describe("Content column width");
export type ColumnWidth = z.infer<typeof ColumnWidth>;

export const Spacing = z.enum(["none", "S", "M", "L", "XL"]);
export type Spacing = z.infer<typeof Spacing>;
/** Block padding: a theme step, or an exact number of pixels (0–200). */
export const Padding = z.union([Spacing, z.number().int().min(0).max(200)]).describe("A spacing step (none, S, M, L, XL) or exact pixels (0–200)");
export type Padding = z.infer<typeof Padding>;

export const Entrance = z
  .enum(["auto", "none", "fade", "rise", "slide-left", "slide-right", "scale", "blur", "reveal", "zoom-out"])
  .describe("Entrance animation when the block scrolls into view. 'auto' uses the theme's motion personality");
export type Entrance = z.infer<typeof Entrance>;

const Stagger = z.enum(["auto", "none", "sequence", "cascade"]).describe("How repeated children enter");
type Stagger = z.infer<typeof Stagger>;

export const BlockStyle = z
  .object({
    surface: Surface.default("page"),
    background: HexColor.optional().describe("A custom background color instead of a surface. Text, links and buttons on it are solved for contrast automatically"),
    width: ColumnWidth.optional().describe("Overrides the block's default width"),
    paddingTop: Padding.default("M"),
    paddingBottom: Padding.default("M"),
    headingSpacing: z.enum(["S", "M", "L"]).optional().describe("Space between the block's heading and its content (default S)"),
    headingAlign: z.enum(["start", "center", "end"]).optional().describe("Where the block's heading sits: start (the default), center or end. Text in the body has its own alignment, per paragraph"),
    corners: z.enum(["theme", "square", "rounded"]).optional().describe("Corners of the block's images, videos and frames: the theme's, square, or rounded"),
    cornerRadius: z.number().int().min(0).max(100).optional().describe("Corners in exact pixels, instead of `corners`: a note, images, videos, frames and cards"),
    plainCards: z.boolean().optional().describe("Cards in this block (accordion rows, steps, flashcards, questions…) take the block's own background instead of a raised white one"),
    joinNext: z.boolean().optional().describe("With step pacing: show this block on the same screen as the next one"),
    entrance: Entrance.default("auto"),
    stagger: Stagger.default("auto"),
    backgroundImage: Media.optional().describe("Optional band background image, under a wash of the block's background color"),
    overlayOpacity: z.number().min(0).max(1).optional().describe("How strongly the background color covers the background image, 0 (image only) to 1 (color only). Default 0.86; below about 0.7 text can be hard to read"),
  })
  .describe("Presentation settings shared by every block");
export type BlockStyle = z.infer<typeof BlockStyle>;

/** Icons blocks can show (stats, cards). Names, not SVG, so content stays portable. */
export const ICON_NAMES = [
  "lightbulb", "target", "shield", "users", "user", "clock", "chart", "trending-up", "heart", "star", "check", "alert", "book", "graduation", "rocket", "globe",
  "lock", "key", "message", "calendar", "trophy", "zap", "leaf", "compass", "flag", "gift", "wrench", "cloud", "home", "mail", "phone", "search",
  "settings", "smile", "puzzle", "layers", "money", "briefcase", "handshake", "sparkles",
] as const;
export const IconName = z.enum(ICON_NAMES).describe("An icon from Carmia's built-in set");
export type IconName = z.infer<typeof IconName>;
