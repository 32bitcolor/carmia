import type { BlockType } from "@carmia/schema";
import type { LayoutOption } from "./layout-types";

/**
 * Each purpose-built panel's layouts (plain-language names and hints, in order) and `covers`: every
 * content field the panel edits. panels.test.ts checks `covers` against each block's schema, so a
 * field added to a block can't silently go missing from its panel.
 */
export interface PanelMeta {
  layouts?: LayoutOption[];
  covers: string[];
}

export const PANEL_META: Partial<Record<BlockType, PanelMeta>> = {
  flashcards: {
    layouts: [
      { id: "grid", label: "Grid", hint: "Every card at once" },
      { id: "stack", label: "Stack", hint: "A deck, one card at a time" },
    ],
    covers: ["heading", "cardSize", "items", "hint"],
  },
  image: {
    layouts: [
      { id: "centered", label: "Centered", hint: "In the reading column" },
      { id: "full", label: "Full width", hint: "Edge to edge" },
      { id: "banner", label: "Banner", hint: "A short strip across the page" },
      { id: "image-text", label: "Picture and text", hint: "Side by side" },
      { id: "hero", label: "Hero", hint: "Full screen, with a headline" },
      { id: "text-on-image", label: "Text on picture", hint: "Words over a darkened photo" },
    ],
    covers: ["image", "caption", "heading", "body", "imageSide", "imageSize", "actualSize", "zoom", "link", "textAlign", "overlay", "shape", "overlayColor"],
  },
  process: {
    layouts: [
      { id: "steps", label: "Steps", hint: "A numbered list" },
      { id: "timeline", label: "Timeline", hint: "Dated events down the page" },
      { id: "slides", label: "Slides", hint: "One step at a time" },
    ],
    covers: ["heading", "items", "headingLevel", "zoom", "stepCount", "stepLabel"],
  },
  text: {
    layouts: [
      { id: "paragraph", label: "Paragraph", hint: "Body text only" },
      { id: "heading-paragraph", label: "Heading and text", hint: "A heading, then text" },
      { id: "subheading-paragraph", label: "Subheading and text", hint: "A smaller heading, then text" },
      { id: "heading", label: "Heading", hint: "A section heading on its own" },
      { id: "subheading", label: "Subheading", hint: "A smaller heading on its own" },
      { id: "columns", label: "Columns", hint: "Two to four side by side" },
    ],
    covers: ["heading", "body", "columns", "columnImages"],
  },
  statement: {
    layouts: [
      { id: "bold", label: "Bold", hint: "Large display type" },
      { id: "rule", label: "Rules", hint: "Between top and bottom rules" },
      { id: "band", label: "Band", hint: "A full-width brand band" },
      { id: "marker", label: "Marker", hint: "An accent bar beside it" },
      { id: "framed", label: "Framed", hint: "Small bold text between rules" },
      { id: "accent", label: "Accent", hint: "Light type under an accent bar" },
      { id: "shaded", label: "Shaded", hint: "Very large type on a shaded band" },
      { id: "shaded-accent", label: "Shaded accent", hint: "Bold text on a shaded band" },
    ],
    covers: ["text", "attribution", "divider", "dividerSize", "dividerSpacing"],
  },
  note: {
    layouts: [
      { id: "info", label: "Info", hint: "Neutral information" },
      { id: "tip", label: "Tip", hint: "A helpful hint" },
      { id: "warning", label: "Warning", hint: "Something to watch out for" },
      { id: "success", label: "Success", hint: "A positive outcome" },
      { id: "accent", label: "Brand", hint: "In the theme color" },
    ],
    covers: ["title", "body", "icon", "hideIcon", "color", "iconImage", "iconColor", "size"],
  },
  quote: {
    layouts: [
      { id: "classic", label: "Classic", hint: "Quotation mark and attribution" },
      { id: "large", label: "Large", hint: "An oversized pull quote" },
      { id: "card", label: "Card", hint: "In a raised card with a photo" },
      { id: "on-image", label: "On a photo", hint: "Over a full-width picture" },
      { id: "carousel", label: "Carousel", hint: "Several quotes, one at a time" },
      { id: "centered", label: "Centered", hint: "Photo above, between rules" },
      { id: "centered-large", label: "Centered large", hint: "Photo above, large light text" },
      { id: "portrait", label: "Portrait", hint: "A large photo beside the text" },
      { id: "shaded", label: "Shaded", hint: "Round photo on a shaded band" },
    ],
    covers: ["text", "name", "role", "avatar", "image", "more", "imageSize", "spacing", "divider", "dividerSize", "mark", "align", "overlay", "overlayOpacity", "border"],
  },
  list: {
    layouts: [
      { id: "bulleted", label: "Bulleted", hint: "Bullet points" },
      { id: "numbered", label: "Numbered", hint: "Numbered points" },
      { id: "checklist", label: "Checklist", hint: "Learners tick items off" },
      { id: "cards", label: "Cards", hint: "Each point in a numbered card" },
    ],
    covers: ["heading", "items", "indent", "spacing", "color"],
  },
  divider: {
    layouts: [
      { id: "line", label: "Line", hint: "A thin rule" },
      { id: "numbered", label: "Numbered", hint: "A numbered section marker" },
      { id: "ornament", label: "Ornament", hint: "A decorative mark" },
      { id: "spacer", label: "Space", hint: "Empty space, no line" },
    ],
    covers: ["number", "label", "color"],
  },
  continue: {
    covers: ["label", "color", "shape", "fullWidth", "requireCompletion", "requireAll", "requireCorrect", "hint", "radius", "width"],
  },
  accordion: {
    layouts: [
      { id: "default", label: "Rows", hint: "Stacked rows that open" },
      { id: "cards", label: "Cards", hint: "Each row a raised card" },
    ],
    covers: ["heading", "items", "allowMultiple", "headingLevel", "zoom"],
  },
  tabs: {
    layouts: [
      { id: "underline", label: "Underline", hint: "Tabs with a gliding underline" },
      { id: "pills", label: "Pills", hint: "Segmented pill tabs" },
    ],
    covers: ["heading", "items", "zoom"],
  },
  stats: {
    layouts: [
      { id: "row", label: "Row", hint: "Numbers side by side" },
      { id: "cards", label: "Cards", hint: "Each number in a raised card" },
    ],
    covers: ["heading", "items", "source"],
  },
  gallery: {
    layouts: [
      { id: "carousel", label: "Carousel", hint: "One at a time, with arrows" },
      { id: "grid-2", label: "Two across", hint: "A two-column grid" },
      { id: "grid-3", label: "Three across", hint: "A three-column grid" },
      { id: "grid-4", label: "Four across", hint: "A four-column grid" },
    ],
    covers: ["heading", "items", "lightbox"],
  },
  button: {
    layouts: [
      { id: "single", label: "Button", hint: "Text with a button beside it" },
      { id: "stack", label: "Several buttons", hint: "Text and buttons in a panel" },
      { id: "list", label: "Button list", hint: "Each button on its own row, described" },
    ],
    covers: ["heading", "body", "align", "color", "shape", "fullWidth", "items", "radius", "width", "spacing"],
  },
  video: {
    layouts: [
      { id: "default", label: "Column", hint: "In the reading column" },
      { id: "wide", label: "Wide", hint: "Wider and more cinematic" },
    ],
    covers: ["source", "src", "title", "poster", "captions", "caption", "transcript", "preventSkip"],
  },
  "knowledge-check": {
    covers: ["kind", "question", "image", "video", "narration", "choices", "answers", "caseSensitive", "pairs", "sequence", "regions", "numeric", "scale", "sampleAnswer", "minWords", "confidence", "feedbackMode", "feedback", "allowRetry", "retries", "answerReveal", "colors", "bankId", "fixedColumn", "requireCorrect"],
  },
  table: {
    layouts: [
      { id: "default", label: "Clean", hint: "Plain rows" },
      { id: "striped", label: "Striped", hint: "Alternating row shading" },
      { id: "bordered", label: "Bordered", hint: "Ruled cells" },
    ],
    covers: ["caption", "header", "rowHeaders", "headerStyle", "align", "sortable", "rows", "cellPadding", "headerColor"],
  },
  audio: {
    layouts: [
      { id: "default", label: "Player card", hint: "A card with the title" },
      { id: "compact", label: "Compact", hint: "A slim inline player" },
    ],
    covers: ["src", "title", "caption", "transcript", "preventSkip"],
  },
  embed: {
    layouts: [
      { id: "default", label: "Column", hint: "In the reading column" },
      { id: "wide", label: "Wide", hint: "A wider frame" },
    ],
    covers: ["url", "title", "aspect", "height", "border", "caption"],
  },
  attachment: {
    covers: ["file", "title", "description"],
  },
  storyline: {
    layouts: [
      { id: "default", label: "Column", hint: "In the reading column" },
      { id: "wide", label: "Wide", hint: "A wider frame" },
    ],
    covers: ["package", "title", "aspect", "height", "caption"],
  },
  "code-snippet": {
    covers: ["code", "language", "filename", "caption", "background", "wrap"],
  },
  "labeled-graphic": {
    layouts: [
      { id: "numbered", label: "Numbers", hint: "Numbered markers" },
      { id: "dots", label: "Dots", hint: "Pulsing dots" },
    ],
    covers: ["image", "markers", "markerColor", "headingLevel", "zoom"],
  },
  sorting: {
    covers: ["instructions", "categories", "items", "feedback"],
  },
  scenario: {
    layouts: [
      { id: "default", label: "Scene", hint: "Character, dialogue and choices" },
      { id: "chat", label: "Chat", hint: "A conversation in chat bubbles" },
    ],
    covers: ["title", "headingLevel", "intro", "start", "variables", "characters", "scenes"],
  },
  chart: {
    layouts: [
      { id: "column", label: "Columns", hint: "Vertical columns" },
      { id: "bar", label: "Bars", hint: "Horizontal bars" },
      { id: "line", label: "Line", hint: "Change over time" },
      { id: "donut", label: "Donut", hint: "Shares of a whole, with the total" },
      { id: "pie", label: "Pie", hint: "Shares of a whole" },
    ],
    covers: ["title", "headingLevel", "labels", "series", "colors", "unit", "curve", "source", "categoryLabel", "valueLabel", "sliceValues"],
  },
  "code-block": {
    covers: ["title", "html", "css", "js", "height"],
  },
  math: {
    covers: ["latex", "caption"],
  },
  "before-after": {
    layouts: [
      { id: "slider", label: "Slider", hint: "Drag a divider across" },
      { id: "toggle", label: "Toggle", hint: "Switch between the two" },
    ],
    covers: ["before", "after", "beforeLabel", "afterLabel", "start", "caption"],
  },
  cards: {
    layouts: [
      { id: "image", label: "Picture cards", hint: "A picture above the text" },
      { id: "icon", label: "Icon cards", hint: "An icon above the text" },
      { id: "overlay", label: "Overlay", hint: "Text over a full picture" },
    ],
    covers: ["heading", "intro", "columns", "items"],
  },
  hero: {
    layouts: [
      { id: "full-bleed", label: "Full bleed", hint: "Text over a full-width picture" },
      { id: "split", label: "Split", hint: "Text beside the picture" },
      { id: "centered", label: "Centered", hint: "Centered text on a brand band" },
    ],
    covers: ["eyebrow", "heading", "body", "image", "cta", "height", "align"],
  },
  scrollytelling: {
    layouts: [
      { id: "side", label: "Side by side", hint: "A sticky picture beside the steps" },
      { id: "overlay", label: "Overlay", hint: "Steps scroll over the picture" },
    ],
    covers: ["heading", "side", "steps"],
  },
  "interactive-video": {
    layouts: [
      { id: "default", label: "Column", hint: "In the reading column" },
      { id: "wide", label: "Wide", hint: "A wider video" },
    ],
    covers: ["src", "title", "poster", "captions", "transcript", "chapters", "preventSkip", "questions", "hotspots", "endChoices"],
  },
  canvas: {
    covers: ["title", "aspect", "small", "devices", "variables", "elements", "triggers", "focusOrder"],
  },
  survey: {
    covers: ["title", "intro", "questions", "submitLabel", "thanks"],
  },
};
