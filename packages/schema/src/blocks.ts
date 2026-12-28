import { z } from "zod";
import { BlockStyle, HexColor, IconName, Id, InlineText, Media, Narration, PlainText, RichText } from "./primitives.ts";
import { AnswerColors, AnswerReveal, checkQuestion, InlineVideo, questionFields } from "./questions.ts";

/** Corner shape of a button (Rise's button corner radius): the theme's, square, slightly rounded, or a pill. */
const ButtonShape = z.enum(["theme", "square", "rounded", "pill"]).describe("Corner shape (default: the theme's)");

const ButtonAction = z
  .object({
    kind: z.enum(["url", "lesson", "email"]).default("url"),
    url: z.string().optional().describe("Web address (for kind 'url')"),
    lessonId: z.string().optional().describe("Lesson to jump to (for kind 'lesson')"),
    email: z.string().optional().describe("Email address (for kind 'email')"),
    opens: z.enum(["tab", "window", "same"]).optional().describe("Where a web page opens (for kind 'url'): a new tab (default), a new window, or 'same', in place of the course"),
  })
  .describe("What the button does");


/**
 * Every block shares { id, type, variant, style, narration?, notes? } and has a typed `content`.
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
      narration: Narration.optional().describe("Audio narration (any block, like Rise's block audio)"),
      notes: PlainText.max(5000)
        .optional()
        .describe("Speaker notes for a Training Deck (format 'deck'): shown in presenter view, never on the slide. Put the talk track here, not on the slide"),
      content,
    })
    .describe(description);
}

const ItemId = { id: Id };
const Step = z.enum(["S", "M", "L"]);

/** The level of a block's item titles (or its title), for the page's outline. The size stays the same. */
const HeadingLevel = {
  headingLevel: z.enum(["h2", "h3", "h4", "h5"]).optional().meta({ title: "Heading level", enumLabels: { h2: "Heading 2", h3: "Heading 3", h4: "Heading 4", h5: "Heading 5" } }).describe("Heading level of the titles, for screen readers and the page's outline (looks don't change). Leave out for the usual one"),
};
const ItemVideo = { video: InlineVideo.optional().meta({ title: "Video", collapsed: true }).describe("A video in this item: an upload (add captions) or a YouTube/Vimeo link") };

export const TextBlock = block(
  "text",
  ["paragraph", "heading-paragraph", "heading", "columns", "subheading-paragraph", "subheading"],
  z.object({
    heading: InlineText.optional(),
    body: RichText.default(""),
    columns: z.array(RichText).max(4).optional().describe("Used by the 'columns' variant (2–4 columns)"),
    columnImages: z.array(z.object({ image: Media.optional() })).max(4).optional().describe("'columns' variant: a picture above each column, in the same order as `columns` (use {} for a column without one)"),
  }),
  "Body text, with optional heading or multiple columns",
);

export const StatementBlock = block(
  "statement",
  ["bold", "rule", "band", "marker", "framed", "accent", "shaded", "shaded-accent"],
  z.object({
    text: RichText,
    attribution: InlineText.optional(),
    divider: z.boolean().default(true).describe("The rule or bar that goes with rule, framed, accent, marker and shaded-accent"),
    dividerSize: Step.optional().describe("How thick the divider is (accent and shaded-accent: how long)"),
    dividerSpacing: Step.optional().describe("Space between the divider and the words"),
  }),
  "A key idea set large to stand out. Variants: bold (big type), rule (top/bottom rules), band (filled brand band), marker (accent bar), framed (small bold text between thin rules), accent (light type under a short accent bar), shaded (very large light type on a shaded band; bold words stand out), shaded-accent (bold text under an accent bar on a shaded band). The last four match Rise's statements A–D",
);

export const NoteBlock = block(
  "note",
  ["info", "tip", "warning", "success", "accent"],
  z.object({
    title: InlineText.optional(),
    body: RichText,
    icon: IconName.optional().describe("Replace the variant's icon with one from the built-in set"),
    iconImage: Media.optional().describe("Your own picture as the icon, instead of one from the set"),
    iconColor: HexColor.optional().describe("Icon color (contrast is solved)"),
    hideIcon: z.boolean().default(false).describe("Show no icon"),
    size: Step.optional().describe("Text size of the note"),
    color: HexColor.optional().describe("Note color instead of the variant's (contrast is solved automatically)"),
  }),
  "A callout box for supplementary information, tips or warnings",
);

export const QuoteBlock = block(
  "quote",
  ["classic", "large", "card", "on-image", "carousel", "centered", "centered-large", "portrait", "shaded"],
  z.object({
    text: RichText,
    name: InlineText.optional(),
    role: InlineText.optional(),
    avatar: Media.optional(),
    image: Media.optional().describe("Background image for the 'on-image' variant"),
    imageSize: Step.optional().describe("Size of the speaker's photo"),
    spacing: Step.optional().describe("Space around the quote"),
    divider: z.boolean().default(true).describe("centered: the thin rules above and below"),
    dividerSize: Step.optional().describe("centered: how wide the rules are"),
    mark: z.boolean().default(true).describe("The large quotation mark"),
    align: z.enum(["left", "center", "right"]).optional().describe("on-image: where the words sit"),
    overlay: z.enum(["dark", "light"]).default("dark").describe("on-image: a dark wash with light words, or a light wash with dark words"),
    overlayOpacity: z.number().min(0).max(0.95).optional().describe("on-image: how strong the wash is (it never goes below what reading the words takes)"),
    border: z.boolean().default(false).describe("carousel: a card with a border around each quote"),
    more: z
      .array(z.object({ ...ItemId, text: RichText, name: InlineText.optional(), role: InlineText.optional(), avatar: Media.optional() }))
      .max(8)
      .default([])
      .describe("More quotes, shown one at a time by the 'carousel' variant"),
  }),
  "A quotation with optional attribution and avatar. centered: avatar above, text centered between thin rules; centered-large: avatar above, large light text; portrait: a large square photo beside the text; shaded: round photo beside the text on a shaded band (Rise's quotes A–D)",
);

export const ListBlock = block(
  "list",
  ["bulleted", "numbered", "checklist", "cards"],
  z.object({
    heading: InlineText.optional(),
    items: z.array(z.object({ ...ItemId, text: RichText })).min(1),
    indent: Step.optional().describe("How far the list sits in from the edge"),
    spacing: z.number().int().min(0).max(100).optional().describe("Space between items, in pixels"),
    color: HexColor.optional().describe("Color of the bullets, numbers or checkboxes (contrast is solved)"),
  }),
  "A list of points. 'checklist' lets learners tick items; 'cards' shows each point as a numbered card",
);

export const ImageBlock = block(
  "image",
  ["centered", "full", "banner", "hero", "image-text", "text-on-image"],
  z.object({
    image: Media,
    caption: InlineText.optional(),
    heading: InlineText.optional().describe("Used by hero, image-text and text-on-image"),
    body: RichText.optional(),
    imageSide: z.enum(["left", "right"]).default("left").describe("Image position for 'image-text'"),
    imageSize: z.enum(["small", "medium", "large"]).default("medium").describe("Image-text: how much of the width the image takes (small about a third, medium about half, large about two thirds)"),
    zoom: z.boolean().default(true).describe("Learners can click the image to see it full screen (centered, full, banner and image-text)"),
    actualSize: z.boolean().optional().describe("Centered: show the picture no wider than its own pixels, in the middle, instead of filling the column. For badges, icons and small screenshots, which blur when enlarged"),
    link: ButtonAction.optional().describe("Clicking the image opens a web page, goes to a lesson or starts an email (instead of zooming)"),
    textAlign: z.enum(["center", "start"]).default("center").describe("Text-on-image: centered, or set on the left under a short rule (Rise's text overlay)"),
    overlay: z.number().min(0).max(0.9).optional().describe("Text-on-image: how dark the wash over the photo is (0 to 0.9; default 0.6)"),
    overlayColor: HexColor.optional().describe("Text-on-image: the wash's color instead of near-black. The words' color is solved for it, and the wash never gets too weak to read them"),
    shape: z
      .enum(["original", "16:9", "4:3", "1:1", "21:9"])
      .default("original")
      .describe("Centered, full and image-text: 'original' shows the whole image at its own proportions (like Rise; best for screenshots and diagrams); the others crop it to that shape around the focal point"),
  }),
  "An image, optionally with text beside or over it",
);

export const DividerBlock = block(
  "divider",
  ["line", "numbered", "spacer", "ornament"],
  z.object({
    number: z.number().int().optional().describe("numbered: start counting here. Leave out to count on from the numbered divider above it"),
    label: PlainText.optional(),
    color: HexColor.optional().describe("Color of the line or number marker (default: the theme's). Made readable against the block's background automatically"),
  }),
  "A visual separator between sections",
);

export const ContinueBlock = block(
  "continue",
  ["button"],
  z.object({
    label: PlainText.default("Continue"),
    color: HexColor.optional().describe("Button color (default: the theme's). The label color is chosen for contrast"),
    shape: ButtonShape.optional(),
    radius: z.number().int().min(0).max(60).optional().describe("Corners in exact pixels, instead of `shape`"),
    fullWidth: z.boolean().default(false).describe("Stretch the button across the column, like Rise's continue bar"),
    width: z.number().int().min(100).max(1000).optional().describe("Width in pixels (never wider than the column)"),
    requireCompletion: z
      .boolean()
      .default(false)
      .describe("Learner must complete the block directly above before continuing: anything interactive, or an uploaded video or audio played to the end"),
    requireAll: z
      .boolean()
      .default(false)
      .describe("Learner must complete every such block above in the lesson, not only the one directly above. Also turns on Require completion"),
    requireCorrect: z
      .boolean()
      .default(false)
      .describe("Learner must answer the knowledge check directly above correctly before continuing (they can try again until they do). Also turns on Require completion"),
    hint: PlainText.optional().describe("What learners see under the button while it's locked (default: the course language's “Complete the activity above to continue.”)"),
  }),
  "Hides everything below it until the learner clicks continue",
);

/** Audio narration on one item of a multi-item block (Rise lets each panel, step or marker have its own). */
const ItemNarration = { narration: Narration.optional().describe("Audio narration for this item") };
const Panel = z.object({
  ...ItemId,
  title: PlainText,
  body: RichText,
  media: Media.optional(),
  imageAlign: z.enum(["left", "center", "right", "full"]).optional().meta({ title: "Picture position" }).describe("Where the picture sits, above the text. Leave out for the usual place (accordion: full width; tabs: beside the text)"),
  ...ItemVideo,
  ...ItemNarration,
});

export const AccordionBlock = block(
  "accordion",
  ["default", "cards"],
  z.object({ heading: InlineText.optional(), items: z.array(Panel).min(1), allowMultiple: z.boolean().default(false), ...HeadingLevel, zoom: z.boolean().default(true).describe("Learners can click an item's image to see it full screen (Rise's zoom on click)") }),
  "Expandable sections that let learners open one topic at a time",
);

export const TabsBlock = block(
  "tabs",
  ["underline", "pills"],
  z.object({ heading: InlineText.optional(), items: z.array(Panel).min(2), zoom: z.boolean().default(true).describe("Learners can click an item's image to see it full screen (Rise's zoom on click)") }),
  "Content split across switchable tabs",
);

/** One side of a flashcard: Rise's Text, Centered image or Full card image. */
const FlashSide = z.object({
  display: z
    .enum(["text", "image", "full"])
    .default("text")
    .describe("text: text (with an optional image above it); image: a centered image with optional text; full: the image fills the card (text becomes its caption for screen readers)"),
  text: RichText.default(""),
  image: Media.optional(),
  narration: Narration.optional().describe("Audio for this side"),
});

export const FlashcardsBlock = block(
  "flashcards",
  ["grid", "stack"],
  z.object({
    heading: InlineText.optional(),
    cardSize: z
      .enum(["small", "medium", "large"])
      .default("medium")
      .describe("How big the cards are. Grid: small fits more cards a row, large fewer (rows with fewer cards are centered). Stack: the card's width"),
    hint: z.boolean().default(true).describe("Show the small \"Flip\" hint on the front of each card"),
    items: z
      .array(
        z.object({
          ...ItemId,
          front: FlashSide.prefault({}),
          back: FlashSide.prefault({}),
        }),
      )
      .min(1),
  }),
  "Cards learners flip to reveal the answer. 'grid' shows all cards, 'stack' shows one at a time",
);

export const ProcessBlock = block(
  "process",
  ["steps", "timeline", "slides"],
  z.object({
    heading: InlineText.optional(),
    items: z
      .array(
        z.object({
          ...ItemId,
          date: PlainText.max(80).optional().describe("Timeline variant: the date or period shown above the title (e.g. 1998, Q3 2026, Week 2)"),
          title: PlainText,
          body: RichText,
          media: Media.optional(),
          ...ItemVideo,
          ...ItemNarration,
        }),
      )
      .min(2),
    ...HeadingLevel,
    stepCount: z.boolean().default(true).describe("slides: show \"Step 1 of 4\" under the card (screen readers always hear it)"),
    stepLabel: PlainText.max(40).optional().describe("slides: a word instead of \"Step\", e.g. Phase or Day"),
    zoom: z.boolean().default(true).describe("Learners can click an item's image to see it full screen (Rise's zoom on click)"),
  }),
  "An ordered sequence: numbered steps, a vertical timeline, or slides (one step at a time, like Rise's process)",
);

export const StatsBlock = block(
  "stats",
  ["row", "cards"],
  z.object({
    heading: InlineText.optional(),
    items: z
      .array(
        z.object({
          ...ItemId,
          value: z.number(),
          decimals: z.number().int().min(0).max(3).default(0),
          prefix: PlainText.default(""),
          suffix: PlainText.default(""),
          label: InlineText,
          icon: IconName.optional(),
        }),
      )
      .min(1)
      .max(4),
    source: InlineText.optional(),
  }),
  "Headline numbers that count up when they come into view",
);

export const GalleryBlock = block(
  "gallery",
  ["carousel", "grid-2", "grid-3", "grid-4"],
  z.object({
    heading: InlineText.optional(),
    items: z.array(z.object({ ...ItemId, image: Media, caption: InlineText.optional(), link: ButtonAction.optional().describe("Clicking this image opens a web page, goes to a lesson or starts an email, instead of showing it full screen") })).min(1).max(24),
    lightbox: z.boolean().default(true).describe("Clicking an image opens it full screen"),
  }),
  "Several images as a carousel or a grid, with an optional full-screen lightbox",
);


export const ButtonBlock = block(
  "button",
  ["single", "stack", "list"],
  z.object({
    heading: InlineText.optional(),
    body: RichText.optional(),
    align: z.enum(["start", "center", "end"]).default("start"),
    color: HexColor.optional().describe("Button color (default: the theme's). The label color is chosen for contrast"),
    shape: ButtonShape.optional(),
    radius: z.number().int().min(0).max(60).optional().describe("Corners in exact pixels, instead of `shape`"),
    fullWidth: z.boolean().default(false).describe("Buttons stretch to fill their space"),
    width: z.number().int().min(80).max(760).optional().describe("Width of each button in pixels (never wider than its space)"),
    spacing: z.number().int().min(0).max(100).optional().describe("Space between buttons, in pixels"),
    items: z
      .array(
        z.object({
          ...ItemId,
          label: PlainText,
          action: ButtonAction.default({ kind: "url" }),
          emphasis: z.enum(["primary", "secondary"]).default("primary"),
          heading: InlineText.optional().describe("'list': this button's own title"),
          body: RichText.optional().describe("'list': this button's own description"),
        }),
      )
      .min(1)
      .max(6),
  }),
  "Call-to-action buttons: open a link, jump to a lesson or send an email. 'stack' shows several with one description; 'list' gives each button its own title and description on its own row (Rise's button stack)",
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
    caption: InlineText.optional(),
    transcript: RichText.optional().describe("Full transcript, shown in an expandable section"),
    preventSkip: z.boolean().default(false).describe("Uploaded videos: learners can't skip ahead past the furthest point they've watched (Rise's 'disable forward seeking')"),
  }),
  "A video: an uploaded file with captions, or a privacy-enhanced YouTube/Vimeo embed",
);

export const KnowledgeCheckBlock = block(
  "knowledge-check",
  ["default"],
  z
    .object({
      ...questionFields,
      allowRetry: z.boolean().default(true),
      retries: z.number().int().min(1).max(10).optional().describe("With allowRetry: how many times learners may try again (leave out for no limit)"),
      requireCorrect: z
        .boolean()
        .default(false)
        .describe("Learners must answer correctly: until they do, the lesson isn't finished, lessons after it stay closed and any Continue below waits. They can always try again"),
      answerReveal: AnswerReveal.optional().describe("What learners see after submitting: all (the right answers are marked), selected (only whether their own choices were right) or none. Leave out to show the right answer once they've got it or have no tries left"),
      colors: AnswerColors.optional().describe("Colors for correct and incorrect answers (contrast is solved; icons still say which is which)"),
      bankId: z.string().optional().describe("Instead of the question above, show a random question from this question bank"),
    })
    .superRefine((c, ctx) => (c.bankId ? undefined : checkQuestion(c, ctx))),
  "An ungraded practice question with feedback: single/multiple choice, fill-in, matching, ordering, hotspot, numeric, a likert rating or a reflection",
);

export const TableBlock = block(
  "table",
  ["default", "striped", "bordered"],
  z.object({
    caption: InlineText.optional().describe("Describes the table (read first by screen readers)"),
    cellPadding: Step.optional().describe("Space inside the cells (default M)"),
    header: z.boolean().default(true).describe("First row is a header row"),
    rowHeaders: z.boolean().default(true).describe("First column labels each row (set in bold)"),
    headerStyle: z.enum(["plain", "brand"]).default("plain").describe("'brand' fills the header row with the theme color (Rise's table header)"),
    headerColor: HexColor.optional().describe("Fill the header row with this color instead (its text color is solved for contrast)"),
    align: z.enum(["start", "center"]).default("start").describe("Cell text alignment (numeric columns stay right-aligned when 'start')"),
    sortable: z.boolean().default(false).describe("Learners can sort by clicking a column heading"),
    rows: z
      .array(z.object({ ...ItemId, cells: z.array(RichText).min(1).max(8) }))
      .min(1)
      .max(60)
      .describe("Rows of cells (keep every row the same length)"),
  }),
  "A data table with optional header row and sortable columns",
);

export const AudioBlock = block(
  "audio",
  ["default", "compact"],
  z.object({
    src: z.string().default("").describe("Audio file (MP3, M4A, OGG, WAV)"),
    title: PlainText.default(""),
    caption: InlineText.optional(),
    transcript: RichText.optional().describe("Full transcript (strongly recommended)"),
    preventSkip: z.boolean().default(false).describe("Learners can't skip ahead past the furthest point they've listened to"),
  }),
  "An audio clip with an accessible player and transcript",
);

export const EmbedBlock = block(
  "embed",
  ["default", "wide"],
  z.object({
    url: z.string().default("").describe("https:// address of the page to embed (a form, a map, a slide deck…)"),
    title: PlainText.default("").describe("What the embedded content is (for screen readers)"),
    aspect: z.enum(["16:9", "4:3", "1:1", "9:16", "fixed"]).default("16:9"),
    height: z.number().int().min(120).max(2000).default(480).describe("Height in pixels when aspect is 'fixed'"),
    border: z.boolean().default(true).describe("A thin border around the frame (Rise's 'Show border'). Turn off for content that has its own edge"),
    caption: InlineText.optional(),
  }),
  "Any web page embedded in a sandboxed frame",
);

/** Where uploaded Storyline output lives: /storyline/<24 hex id>/<entry file>. */
export const STORYLINE_SRC = /^\/storyline\/[0-9a-f]{24}\/[^\s"'<>]+$/;

export const StorylineBlock = block(
  "storyline",
  ["default", "wide"],
  z.object({
    package: z
      .object({ src: z.string().default(""), name: z.string().max(200).default(""), size: z.number().int().nonnegative().optional() })
      .default({ src: "", name: "" })
      .describe("Published Storyline output (a .zip of the web publish). Upload it in the editor; src looks like /storyline/<id>/story.html"),
    title: PlainText.default("").describe("What the Storyline content is (for screen readers)"),
    aspect: z.enum(["16:9", "4:3", "1:1", "fixed"]).default("16:9"),
    height: z.number().int().min(120).max(2000).default(600).describe("Height in pixels when aspect is 'fixed'"),
    caption: InlineText.optional(),
  }),
  "An Articulate Storyline interaction (uploaded web publish) running inside the lesson",
);

export const AttachmentBlock = block(
  "attachment",
  ["default"],
  z.object({
    file: z
      .object({ src: z.string().default(""), name: PlainText.default(""), size: z.number().int().nonnegative().optional(), type: z.string().optional() })
      .default({ src: "", name: "" })
      .describe("The file learners download"),
    title: PlainText.optional(),
    description: RichText.optional(),
  }),
  "A downloadable file (PDF, slides, worksheet…)",
);

export const CODE_LANGUAGES = ["plaintext", "javascript", "typescript", "python", "html", "css", "json", "bash", "powershell", "sql", "java", "csharp", "go", "rust", "ruby", "php", "yaml", "xml", "markdown"] as const;

export const CodeSnippetBlock = block(
  "code-snippet",
  ["default"],
  z.object({
    code: z.string().default(""),
    language: z.enum(CODE_LANGUAGES).default("plaintext"),
    filename: PlainText.optional(),
    background: HexColor.optional().describe("Background color (default: dark). The code's colors are solved for contrast on it"),
    wrap: z.boolean().default(false).describe("Wrap long lines instead of scrolling sideways"),
    caption: InlineText.optional(),
  }),
  "Code with syntax highlighting and a copy button",
);

export const MARKER_ICONS = ["number", "dot", "plus", "info", "question", "check", "close", "heart", "pin", "star", "search", "arrow", "arrow-left", "arrow-up", "arrow-down", "arrow-up-left", "arrow-up-right", "arrow-down-left", "arrow-down-right", "alert", "lightbulb", "flag"] as const;
const MarkerIcon = z.enum(MARKER_ICONS);

export const LabeledGraphicBlock = block(
  "labeled-graphic",
  ["numbered", "dots"],
  z.object({
    image: Media,
    markers: z
      .array(
        z.object({
          ...ItemId,
          x: z.number().min(0).max(1),
          y: z.number().min(0).max(1),
          title: PlainText,
          body: RichText.default(""),
          icon: MarkerIcon.optional().describe("What the marker shows (default: its number, or a dot for the 'dots' variant)"),
          mark: PlainText.max(3).optional().describe("Up to three characters of your own on the marker instead, e.g. A or 12"),
          side: z.enum(["left", "right"]).optional().describe("Open the marker's card to its left or right (default: above or below it). Falls back when there's no room"),
          media: Media.optional().describe("An image shown in the marker's popover"),
          ...ItemVideo,
          ...ItemNarration,
        }),
      )
      .max(20)
      .default([])
      .describe("Hotspots on the image (x, y from 0 to 1)"),
    ...HeadingLevel,
    markerColor: HexColor.optional().describe("Marker color (default: the theme's). The icon color is chosen for contrast"),
    zoom: z.boolean().default(true).describe("Learners can click a marker's image to see it full screen (Rise's zoom on click)"),
  }),
  "An image with numbered hotspots that open labels",
);

export const SortingBlock = block(
  "sorting",
  ["default"],
  z.object({
    instructions: RichText.optional(),
    categories: z.array(z.object({ ...ItemId, title: PlainText })).min(2).max(12),
    items: z.array(z.object({ ...ItemId, text: PlainText, categoryId: z.string().describe("The category this item belongs in") })).min(2).max(30),
    feedback: z.object({ correct: RichText.optional(), incorrect: RichText.optional() }).default({}),
  }),
  "Learners sort items into categories, then check their answers",
);

/** The five core expressions, then Rise's finer character poses (each falls back to its core expression's picture). */
const EMOTIONS = ["neutral", "happy", "concerned", "upset", "surprised", "talking", "asking", "thinking", "worried", "confused", "stressed", "alarmed", "angry", "disappointed"] as const;
const Emotion = z.enum(EMOTIONS).describe("The character's expression in this scene");
export { EMOTION_BASE, emotionImage } from "./scenario.ts";

const VarRef = z.string().describe("A variable id from the scenario's variables");

export const ScenarioBlock = block(
  "scenario",
  ["default", "chat"],
  z.object({
    title: PlainText.optional(),
    ...HeadingLevel,
    intro: z
      .object({
        heading: PlainText.optional(),
        body: RichText.optional(),
        image: Media.optional(),
        startLabel: PlainText.optional().describe("The start button's text (default: Begin)"),
      })
      .optional()
      .describe("A start card shown before the first scene (Rise's scenario start card): a heading, a line or two, an image and a start button"),
    start: z.string().optional().describe("First scene id (default: the first scene)"),
    variables: z
      .array(
        z.object({
          ...ItemId,
          name: PlainText.describe("Shown to learners if 'show' is on, and usable in scene text as {{name}}"),
          initial: z.number().default(0),
          show: z.boolean().default(false).describe("Show the current value to learners while they play"),
        }),
      )
      .max(10)
      .default([])
      .describe("Numbers that choices change (trust, score, time…). Decision scenes route on them"),
    characters: z
      .array(
        z.object({
          ...ItemId,
          name: PlainText,
          role: PlainText.optional(),
          images: z
            .object(Object.fromEntries(EMOTIONS.map((e, i) => [e, i < 5 ? Media.optional() : Media.optional().meta({ more: true })])) as Record<(typeof EMOTIONS)[number], z.ZodOptional<typeof Media>>)
            .meta({ moreLabel: "More expressions" })
            .default({})
            .describe("A picture per expression (any can be empty: a finer pose uses its core expression's picture, and any other uses the neutral one)"),
        }),
      )
      .max(8)
      .default([])
      .describe("The cast: reuse a character across scenes with different expressions"),
    scenes: z
      .array(
        z.object({
          ...ItemId,
          label: PlainText.optional().describe("Short name for the scene in the editor's map (not shown to learners)"),
          background: Media.optional(),
          blur: z.boolean().default(true).meta({ title: "Soften the background" }).describe("Blur the background a little, so the people and words stand out. Off shows it sharp"),
          characterId: z.string().optional().describe("A character from the cast"),
          emotion: Emotion.default("neutral"),
          character: z.object({ name: PlainText, image: Media.optional() }).optional().describe("A one-off speaker (prefer the cast and characterId)"),
          text: RichText.describe("What the character says or what happens. {{Variable name}} shows a variable's value"),
          speaking: z.boolean().default(true).meta({ title: "The character says this" }).describe("Off: the words set the scene, and the character is only shown"),
          ...ItemNarration,
          choices: z
            .array(
              z.object({
                ...ItemId,
                text: PlainText,
                feedback: RichText.optional(),
                emotion: Emotion.optional().meta({ title: "Expression with the feedback" }).describe("The character's expression while the feedback shows (default: the scene's)"),
                next: z.string().describe("Scene id to go to, or 'end'"),
                effects: z
                  .array(z.object({ ...ItemId, variableId: VarRef, op: z.enum(["add", "set"]).default("add"), value: z.number() }))
                  .max(5)
                  .default([])
                  .describe("Changes to variables when this choice is picked"),
              }),
            )
            .max(4)
            .default([])
            .describe("Learner responses. A scene with no choices and no routes is an ending"),
          routes: z
            .array(
              z.object({
                ...ItemId,
                variableId: VarRef,
                op: z.enum(["gte", "gt", "lte", "lt", "eq"]).default("gte").describe("gte ≥, gt >, lte ≤, lt <, eq ="),
                value: z.number(),
                next: z.string().describe("Scene id to go to when the condition holds"),
              }),
            )
            .max(6)
            .default([])
            .describe("Decision scene: after its text, go to the first route whose condition holds, otherwise to 'next'"),
          next: z.string().optional().describe("Decision scenes: where to go when no route matches"),
          ending: z.enum(["good", "neutral", "bad"]).optional().describe("For endings: how it turned out"),
          pos: z.object({ x: z.number(), y: z.number() }).optional().describe("Position in the editor's map (editor only)"),
        }),
      )
      .min(1)
      .max(60),
  }),
  "A branching conversation or situation: choices lead to different scenes, can change variables, and decision scenes route on them. The 'chat' variant shows the character's photo beside the conversation so far, as chat bubbles (the learner's replies on the right)",
);

/** A #rrggbb color (charts). */

export const ChartBlock = block(
  "chart",
  ["bar", "column", "line", "donut", "pie"],
  z.object({
    title: InlineText.optional(),
    ...HeadingLevel,
    labels: z.array(PlainText).min(1).max(24).describe("Category labels (x axis / slices)"),
    series: z
      .array(z.object({ ...ItemId, name: PlainText, values: z.array(z.number()).max(24).describe("One value per label"), color: HexColor.optional().describe("This series' color (default: the theme's series colors)") }))
      .min(1)
      .max(6),
    colors: z
      .array(z.union([HexColor, z.literal("")]))
      .max(24)
      .optional()
      .describe("A color per label: each bar, column or slice (single-series charts). Use \"\" for one that keeps the theme's; leave out to use the theme's series colors"),
    unit: PlainText.optional().describe("Suffix for values, e.g. % or k"),
    categoryLabel: PlainText.max(80).optional().describe("Bar, column and line: the name of the axis the labels are on, e.g. Month"),
    valueLabel: PlainText.max(80).optional().describe("Bar, column and line: the name of the axis the values are on, e.g. Tickets closed"),
    sliceValues: z.enum(["percent", "number"]).default("percent").describe("Pie and donut: show each slice's share or its value"),
    curve: z.enum(["linear", "smooth"]).default("linear").describe("Line charts: straight segments or a smooth curve"),
    source: InlineText.optional(),
  }),
  "An animated bar, column, line, donut or pie chart with an accessible data table",
);

export const CodeBlockBlock = block(
  "code-block",
  ["default"],
  z.object({
    title: PlainText.default("Interactive activity").describe("What the activity is (for screen readers)"),
    html: z.string().default(""),
    css: z.string().default(""),
    js: z.string().default("").describe("Runs sandboxed. Call window.parent.postMessage({ type: 'complete' }, '*') when the learner finishes"),
    height: z.number().int().min(80).max(2000).default(400),
  }),
  "Custom HTML, CSS and JavaScript in a sandboxed frame (can signal completion)",
);

export const MathBlock = block(
  "math",
  ["display"],
  z.object({
    latex: z.string().default("").describe("LaTeX, e.g. E = mc^2"),
    caption: InlineText.optional(),
  }),
  "A formula written in LaTeX, rendered as accessible MathML",
);

export const BeforeAfterBlock = block(
  "before-after",
  ["slider", "toggle"],
  z.object({
    before: Media,
    after: Media.describe("Same size and framing as the before image"),
    beforeLabel: PlainText.default("Before"),
    afterLabel: PlainText.default("After"),
    start: z.number().min(0).max(1).default(0.5).describe("Slider starting position (0 shows all 'after', 1 all 'before')"),
    caption: InlineText.optional(),
  }),
  "Two images compared: drag a divider across them ('slider') or switch between them ('toggle')",
);

export const CardsBlock = block(
  "cards",
  ["image", "icon", "overlay"],
  z.object({
    heading: InlineText.optional(),
    intro: RichText.optional(),
    columns: z.number().int().min(2).max(4).default(3).describe("Cards per row on wide screens"),
    items: z
      .array(
        z.object({
          ...ItemId,
          title: PlainText,
          body: RichText.default(""),
          image: Media.optional().describe("Used by the 'image' and 'overlay' variants"),
          icon: IconName.optional().describe("Used by the 'icon' variant"),
          link: ButtonAction.optional().describe("Makes the whole card a link"),
        }),
      )
      .min(1)
      .max(12),
  }),
  "A grid of cards: image cards, icon cards, or text over full-bleed images ('overlay')",
);

export const HeroBlock = block(
  "hero",
  ["full-bleed", "split", "centered"],
  z.object({
    eyebrow: InlineText.optional().describe("Small label above the heading"),
    heading: InlineText,
    body: RichText.optional(),
    image: Media.optional(),
    cta: z.object({ label: PlainText, action: ButtonAction.default({ kind: "url" }) }).optional().describe("Optional call-to-action button"),
    height: z.enum(["auto", "tall", "screen"]).default("tall").describe("auto fits the text; tall is about two-thirds of the screen; screen fills it"),
    align: z.enum(["start", "center"]).default("start"),
  }),
  "A big opening band: heading and image with a slow cinematic entrance. Use once, at the top of a lesson",
);

export const ScrollytellingBlock = block(
  "scrollytelling",
  ["side", "overlay"],
  z.object({
    heading: InlineText.optional(),
    side: z.enum(["left", "right"]).default("right").describe("Where the sticky image sits in the 'side' layout"),
    steps: z
      .array(z.object({ ...ItemId, text: RichText, image: Media.optional().describe("Shown while this step is in view (if empty, the previous step's image stays)") }))
      .min(2)
      .max(12)
      .describe("The story, step by step. The first step needs an image"),
  }),
  "A story told in steps: as each step scrolls past, the sticky image beside it (or behind it, in 'overlay') changes. Falls back to a simple stack on small screens and in print",
);

const VideoTime = z.number().min(0).describe("Seconds from the start of the video");

export const InteractiveVideoBlock = block(
  "interactive-video",
  ["default", "wide"],
  z.object({
    src: z.string().default("").describe("Uploaded video file (MP4 or WebM). Interactions need an uploaded file, not a YouTube link"),
    title: PlainText.default("").describe("Describes the video for screen readers"),
    poster: Media.optional(),
    captions: z
      .array(z.object({ ...ItemId, src: z.string().default("").describe("WebVTT file path"), label: PlainText.default("English"), lang: z.string().default("en") }))
      .default([])
      .describe("WebVTT caption files"),
    transcript: RichText.optional().describe("Full transcript, shown in an expandable section"),
    chapters: z.array(z.object({ ...ItemId, time: VideoTime, title: PlainText })).max(30).default([]).describe("Named points learners can jump to"),
    preventSkip: z.boolean().default(false).describe("Learners can't skip ahead past the furthest point they've watched (chapters then only jump back)"),
    questions: z
      .array(
        z
          .object({
            ...ItemId,
            time: VideoTime.describe("When the video pauses for this question"),
            ...questionFields,
            requireCorrect: z.boolean().default(false).describe("Learners must answer correctly before the video continues"),
          })
          .superRefine(checkQuestion),
      )
      .max(20)
      .default([])
      .describe("Questions that pause the video at a moment"),
    hotspots: z
      .array(
        z.object({
          ...ItemId,
          start: VideoTime.describe("When the hotspot appears"),
          end: VideoTime.describe("When it disappears"),
          x: z.number().min(0).max(1).describe("0–1 across the video"),
          y: z.number().min(0).max(1).describe("0–1 down the video"),
          label: PlainText.describe("What the hotspot points at (also its accessible name)"),
          body: RichText.default(""),
        }),
      )
      .max(20)
      .default([])
      .describe("Clickable markers on the video that pause it and explain something on screen"),
    endChoices: z
      .array(
        z.object({
          ...ItemId,
          label: PlainText,
          action: z
            .object({
              kind: z.enum(["seek", "lesson", "url"]).default("seek").describe("seek: jump to a time in this video; lesson: go to a lesson; url: open a web page"),
              time: VideoTime.optional(),
              lessonId: z.string().optional(),
              url: z.string().optional(),
              opens: z.enum(["tab", "window", "same"]).optional().describe("Where a web page opens (for kind 'url'): a new tab (default), a new window, or 'same', in place of the course"),
            })
            .default({ kind: "seek" }),
        }),
      )
      .max(4)
      .default([])
      .describe("Branching: choices shown when the video ends"),
  }),
  "A video learners interact with: chapters, questions that pause playback, clickable hotspots and branching choices at the end. Needs an uploaded video file",
);

/* ------------------------------------------------------------------- canvas */

const Pct = (what: string) => z.number().min(0).max(100).describe(what);
/** Where an element sits on the canvas, in % of the canvas width (x, w) and height (y, h). */
const CanvasFrame = z
  .object({ x: Pct("Left edge, % of the canvas width"), y: Pct("Top edge, % of the canvas height"), w: z.number().min(1).max(100).describe("Width, % of the canvas width"), h: z.number().min(1).max(100).describe("Height, % of the canvas height") })
  .describe("Position and size in % of the canvas, so the layout scales with it");

export const CANVAS_ASPECTS = ["16:9", "3:2", "4:3", "1:1", "4:5"] as const;
export const CANVAS_PHONE_ASPECTS = ["1:1", "4:5", "3:4", "2:3", "9:16"] as const;
/** An element's tweaks for one device layout: anything left out follows the desktop layout. */
const CanvasDeviceTweak = z
  .object({
    frame: CanvasFrame.optional().describe("Position and size on this device (in % of the device layout's canvas). Left out: the desktop frame"),
    hide: z.boolean().optional().describe("Not shown on this device"),
  })
  .describe("Changes for this device");

/** Theme surfaces only: text colors are solved for contrast on each. 'none' is transparent (the canvas shows through). */
const CanvasSurface = z.enum(["none", "page", "subtle", "raised", "brand-tint", "brand", "inverse"]);

/** How an element looks in a state: anything left out keeps the normal look. */
const CanvasLook = z
  .object({
    surface: CanvasSurface.optional(),
    outline: z.boolean().optional().describe("An accent-colored border"),
    shadow: z.boolean().optional(),
    opacity: z.number().min(0).max(1).optional(),
    scale: z.number().min(0.5).max(1.5).optional().describe("1 = normal size"),
    rotate: z.number().min(-180).max(180).optional().describe("Degrees"),
    text: RichText.optional(),
    image: Media.optional().describe("Replaces the element's image in this state"),
  })
  .describe("Changes to the element's look in this state");

const CanvasVarRef = z.string().describe("A variable id from the canvas's variables");
/** Shape outlines (Rise's custom-block shapes). rect, pill and circle are rounded boxes; the rest are drawn. */
const CANVAS_SHAPES = ["rect", "pill", "circle", "triangle", "diamond", "chevron", "octagon", "hexagon", "star", "burst", "cloud", "bookmark", "plus", "parallelogram", "speech", "shield", "arrow"] as const;
const LINE_ENDS = ["none", "arrow", "dot", "bar", "diamond"] as const;
const textKinds = { showWhen: { kind: ["text", "shape", "button"] } };
const CanvasElRef = z.string().describe("An element id on this canvas");
const CanvasCondition = z.object({ variableId: CanvasVarRef, op: z.enum(["gte", "gt", "lte", "lt", "eq", "neq"]).default("eq").describe("gte ≥, gt >, lte ≤, lt <, eq =, neq ≠"), value: z.number() });

const CanvasAction = z
  .object({
    do: z
      .enum(["show", "hide", "toggle", "set-state", "toggle-selected", "set-variable", "add-variable", "go-to-lesson", "next-lesson", "open-url", "complete", "replay"])
      .describe(
        "show / hide / toggle: an element's visibility. set-state: put an element in a state. toggle-selected: switch an element between selected and normal. set-variable / add-variable: change a variable. go-to-lesson / next-lesson: navigate. open-url: open a web page in a new tab. complete: mark the block complete. replay: run the entrance timeline again",
      ),
    target: CanvasElRef.optional().describe("The element to change").meta({ showWhen: { do: ["show", "hide", "toggle", "set-state", "toggle-selected"] } }),
    state: z.enum(["normal", "selected", "visited"]).optional().describe("normal clears selected and visited").meta({ showWhen: { do: ["set-state"] } }),
    variableId: CanvasVarRef.optional().meta({ showWhen: { do: ["set-variable", "add-variable"] } }),
    value: z.number().optional().describe("The new value, or the amount to add (negative subtracts)").meta({ showWhen: { do: ["set-variable", "add-variable"] } }),
    lessonId: z.string().optional().meta({ showWhen: { do: ["go-to-lesson"] } }),
    url: z.string().optional().describe("https:// address").meta({ showWhen: { do: ["open-url"] } }),
  })
  .describe("What a trigger does");

export const CanvasBlock = block(
  "canvas",
  ["default"],
  z.object({
    title: PlainText.default("").describe("Names the canvas for screen readers (not shown)"),
    aspect: z.enum(CANVAS_ASPECTS).default("16:9").describe("Shape of the canvas"),
    small: z.enum(["stack", "scale"]).default("stack").describe("On phones without a phone layout: 'stack' lists the elements in reading order (best for text); 'scale' shrinks the whole canvas (for pictures and diagrams)"),
    devices: z
      .object({
        tablet: z.object({ aspect: z.enum(CANVAS_ASPECTS).default("4:3") }).optional().describe("A tablet layout (screens 560 to 1024 px wide): each element can have its own position, size and visibility"),
        phone: z.object({ aspect: z.enum(CANVAS_PHONE_ASPECTS).default("4:5") }).optional().describe("A phone layout (canvases under 560 px wide), used instead of stacking or scaling"),
      })
      .default({})
      .describe("Layouts for other devices. Without one, tablets show the desktop layout and phones stack or scale (see 'small')"),
    variables: z
      .array(z.object({ ...ItemId, name: PlainText.describe("Usable in element text as {{name}}"), initial: z.number().default(0) }))
      .max(10)
      .default([])
      .describe("Numbers triggers can change and test (a score, a count of things found, 0/1 for yes/no)")
      .meta({ addLabel: "variable" }),
    elements: z
      .array(
        z.object({
          ...ItemId,
          name: PlainText.optional().describe("Layer name in the editor (not shown to learners)"),
          kind: z
            .enum(["text", "image", "shape", "button", "icon", "line", "audio", "video"])
            .describe("text: rich text; image; shape: a box or one of the shape outlines (may hold text); button: a real button with a label; icon: a named icon; line: a line or arrow; audio / video: a player"),
          frame: CanvasFrame,
          devices: z
            .object({ tablet: CanvasDeviceTweak.optional(), phone: CanvasDeviceTweak.optional() })
            .default({})
            .describe("Per-device position, size and visibility, used when the canvas has that device's layout"),
          text: RichText.default("").meta(textKinds),
          textSize: z.enum(["s", "m", "l", "xl", "display"]).default("m").meta(textKinds),
          align: z.enum(["start", "center", "end"]).default("start").describe("Horizontal text alignment").meta(textKinds),
          valign: z.enum(["start", "center", "end"]).default("start").describe("Vertical alignment of the content in the box"),
          image: Media.optional().describe("The picture").meta({ showWhen: { kind: ["image"] } }),
          fit: z.enum(["cover", "contain"]).default("cover").describe("Fill the box (cropping) or fit inside it").meta({ showWhen: { kind: ["image"] } }),
          icon: IconName.optional().describe("Which icon").meta({ showWhen: { kind: ["icon"] } }),
          shape: z.enum(CANVAS_SHAPES).default("rect").describe("rect, pill and circle work for every element; the others (triangle, star, speech bubble…) are outlines for shapes"),
          gradient: z
            .object({ from: HexColor, to: HexColor, angle: z.number().int().min(0).max(360).default(135) })
            .optional()
            .describe("A two-color fill for shapes without text (text needs a theme surface so its contrast is solved)")
            .meta({ showWhen: { kind: ["shape"] } }),
          line: z
            .object({
              direction: z.enum(["horizontal", "vertical", "down", "up"]).default("horizontal").describe("down: top-left to bottom-right; up: bottom-left to top-right"),
              dash: z.enum(["solid", "dashed", "dotted"]).default("solid"),
              weight: z.number().min(1).max(12).default(3).describe("Thickness in pixels at full width"),
              color: z.enum(["text", "accent", "muted"]).default("text").describe("Theme colors, so the line always stands out (3:1)"),
              start: z.enum(LINE_ENDS).default("none"),
              end: z.enum(LINE_ENDS).default("arrow"),
            })
            .default({ direction: "horizontal", dash: "solid", weight: 3, color: "text", start: "none", end: "arrow" })
            .meta({ showWhen: { kind: ["line"] } }),
          audio: z.string().default("").describe("Audio file (MP3, M4A, OGG, WAV)").meta({ showWhen: { kind: ["audio"] } }),
          video: z.string().default("").describe("Video file (MP4, WebM)").meta({ showWhen: { kind: ["video"] } }),
          captionsSrc: z.string().default("").describe("WebVTT captions for the video").meta({ showWhen: { kind: ["video"] } }),
          transcript: RichText.optional().describe("What the audio or video says, in words: shown under the canvas for learners to open").meta({ showWhen: { kind: ["audio", "video"] } }),
          preventSkip: z.boolean().default(false).describe("Learners can't skip ahead past the furthest point they've played").meta({ showWhen: { kind: ["audio", "video"] } }),
          surface: CanvasSurface.default("none").describe("Background from the theme. Text color follows it, so contrast is always solved"),
          outline: z.boolean().default(false),
          shadow: z.boolean().default(false),
          opacity: z.number().min(0).max(1).default(1),
          label: PlainText.optional().describe("Accessible name for icons and for clickable elements without text"),
          hidden: z.boolean().default(false).describe("Starts hidden: a trigger shows it"),
          states: z
            .object({ hover: CanvasLook.optional(), selected: CanvasLook.optional(), visited: CanvasLook.optional() })
            .default({})
            .describe("hover also applies on keyboard focus; selected and visited are set by triggers (visited also after the first click)"),
          entrance: z
            .object({
              effect: z.enum(["none", "fade", "rise", "drop", "slide-left", "slide-right", "scale", "blur"]).default("none"),
              delay: z.number().min(0).max(30).default(0).describe("Seconds after the canvas comes into view"),
              duration: z.number().min(0.1).max(3).default(0.6),
            })
            .default({ effect: "none", delay: 0, duration: 0.6 })
            .describe("The timeline: how and when the element enters. Reduced motion shows it without movement"),
        }),
      )
      .max(40)
      .default([])
      .describe("Everything on the canvas. Later elements sit on top (layer order); screen readers read top-to-bottom, left-to-right unless focusOrder says otherwise"),
    focusOrder: z
      .array(CanvasElRef)
      .max(40)
      .optional()
      .describe(
        "Reading order: the element ids in the order screen readers read them and Tab reaches them (layer order and positions are unchanged). Left out: top to bottom, then left to right. Elements not listed (new ones) follow the listed ones in that positional order; unknown ids are ignored. Decorative elements (unlabeled lines and icons, decorative images, empty shapes) needn't be listed",
      ),
    triggers: z
      .array(
        z.object({
          ...ItemId,
          on: z.enum(["click", "hover", "enter-view", "time", "variable"]).describe("click (also Enter/Space) or hover (also keyboard focus) on an element; enter-view: the canvas comes into view; time: seconds after that; variable: the moment its conditions become true"),
          element: CanvasElRef.optional().describe("The element learners click or hover").meta({ showWhen: { on: ["click", "hover"] } }),
          at: z.number().min(0).max(120).optional().describe("Seconds after the canvas comes into view").meta({ showWhen: { on: ["time"] } }),
          when: z.array(CanvasCondition).max(4).default([]).describe("Conditions: all must hold for the trigger to run (for 'variable', the trigger runs when they become true)").meta({ addLabel: "condition" }),
          actions: z.array(CanvasAction).min(1).max(8).meta({ addLabel: "action" }),
        }),
      )
      .max(60)
      .default([])
      .describe("What happens, when")
      .meta({ addLabel: "trigger" }),
  }),
  "A free-form canvas: place text, images, shapes, icons and buttons anywhere, layer them, and make them interactive with states, triggers and variables, plus a timeline of entrances",
);

const SURVEY_KINDS = ["scale", "sentiment", "choice", "multi", "short", "long"] as const;
export const SurveyQuestion = z
  .object({
    ...ItemId,
    kind: z.enum(SURVEY_KINDS).default("scale").describe("scale: 2–10 points with end labels; sentiment: faces (2–5, five by default) with optional labels; choice: pick one; multi: pick any; short: up to 300 characters; long: up to 5000"),
    prompt: RichText,
    required: z.boolean().default(false),
    points: z.number().int().min(2).max(10).default(5).describe("Scale questions: number of points"),
    lowLabel: PlainText.max(60).optional().describe("Scale questions: label for the lowest point"),
    highLabel: PlainText.max(60).optional().describe("Scale questions: label for the highest point"),
    choices: z.array(z.object({ ...ItemId, text: PlainText.max(300) })).max(20).default([]).describe("Choice and multi questions"),
    faces: z.number().int().min(2).max(5).optional().describe("Sentiment questions: how many faces, 2–5 (default 5)"),
    labels: z.array(PlainText.max(60)).max(5).optional().describe("Sentiment questions: a label per face, most negative first, shown under the faces (default: Very negative … Very positive)"),
  })
  .meta({ addLabel: "question" });
export type SurveyQuestion = z.infer<typeof SurveyQuestion>;

/** The faces a sentiment question shows: positions in the five-face set (1 = most negative, 5 = most positive). */
export function sentimentFaces(q: Pick<SurveyQuestion, "faces">): number[] {
  return ({ 2: [1, 5], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5] } as Record<number, number[]>)[q.faces ?? 5] ?? [1, 2, 3, 4, 5];
}

export const SurveyBlock = block(
  "survey",
  ["default"],
  z.object({
    title: PlainText.optional(),
    intro: RichText.optional(),
    questions: z.array(SurveyQuestion).min(1).max(30),
    submitLabel: PlainText.max(40).optional(),
    thanks: RichText.default("<p>Thanks for your feedback.</p>").describe("Shown after the learner submits"),
  }),
  "An anonymous survey (Rise's Survey block): rating scales, sentiment faces, choices and free text, with optional required questions. Responses have no right answer; they're collected for the author (live packages and the studio) and reported to the LMS as neutral interactions",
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
  TableBlock,
  AudioBlock,
  EmbedBlock,
  AttachmentBlock,
  StorylineBlock,
  CodeSnippetBlock,
  LabeledGraphicBlock,
  SortingBlock,
  ScenarioBlock,
  ChartBlock,
  CodeBlockBlock,
  MathBlock,
  BeforeAfterBlock,
  CardsBlock,
  HeroBlock,
  ScrollytellingBlock,
  InteractiveVideoBlock,
  CanvasBlock,
  SurveyBlock,
]);
export type Block = z.infer<typeof Block>;
export type BlockInput = z.input<typeof Block>;
export type BlockType = Block["type"];
export type BlockOf<T extends BlockType> = Extract<Block, { type: T }>;
