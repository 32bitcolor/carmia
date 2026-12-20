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
    covers: ["heading", "cardSize", "items"],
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
    covers: ["image", "caption", "heading", "body", "imageSide", "imageSize", "zoom", "link", "textAlign", "overlay", "shape"],
  },
  process: {
    layouts: [
      { id: "steps", label: "Steps", hint: "A numbered list" },
      { id: "timeline", label: "Timeline", hint: "Dated events down the page" },
      { id: "slides", label: "Slides", hint: "One step at a time" },
    ],
    covers: ["heading", "items", "zoom"],
  },
};
