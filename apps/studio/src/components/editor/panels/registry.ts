import type { BlockType } from "@carmia/schema";
import type { ComponentType } from "react";
import { flashcards } from "./blocks/flashcards";
import { image } from "./blocks/image";
import { process } from "./blocks/process";
import { PANEL_META, type PanelMeta } from "./meta";

/** A block's own settings panel: its content editor, plus its layouts and covered fields (meta.ts). */
export interface BlockPanel extends PanelMeta {
  Content: ComponentType;
}

const CONTENT: Partial<Record<BlockType, ComponentType>> = { flashcards, image, process };

export const PANELS = Object.fromEntries(
  Object.entries(CONTENT).map(([type, Content]) => [type, { ...PANEL_META[type as BlockType]!, Content }]),
) as Partial<Record<BlockType, BlockPanel>>;
