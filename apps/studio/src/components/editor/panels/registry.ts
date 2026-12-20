import type { BlockType } from "@carmia/schema";
import type { ComponentType } from "react";
import { flashcards } from "./blocks/flashcards";
import { image } from "./blocks/image";
import { process } from "./blocks/process";
import { accordion, button, continueBlock, divider, gallery, list, note, quote, statement, stats, tabs, text } from "./blocks/text";
import { attachment, audio, beforeAfter, cards, codeBlock, codeSnippet, embed, hero, math, scrollytelling, storyline, video } from "./blocks/media";
import { knowledgeCheck, sorting, survey } from "./blocks/questions";
import { canvas, chart, interactiveVideo, labeledGraphic, scenario, table } from "./blocks/interactive";
import { PANEL_META, type PanelMeta } from "./meta";

/** A block's own settings panel: its content editor, plus its layouts and covered fields (meta.ts). */
export interface BlockPanel extends PanelMeta {
  Content: ComponentType;
}

const CONTENT: Record<BlockType, ComponentType> = {
  flashcards,
  image,
  process,
  text,
  statement,
  note,
  quote,
  list,
  divider,
  "continue": continueBlock,
  accordion,
  tabs,
  stats,
  gallery,
  button,
  video,
  audio,
  embed,
  attachment,
  storyline,
  "code-snippet": codeSnippet,
  "code-block": codeBlock,
  math,
  "before-after": beforeAfter,
  cards,
  hero,
  scrollytelling,
  "knowledge-check": knowledgeCheck,
  survey,
  sorting,
  "labeled-graphic": labeledGraphic,
  chart,
  table,
  "interactive-video": interactiveVideo,
  scenario,
  canvas,
};

export const PANELS = Object.fromEntries(
  Object.entries(CONTENT).map(([type, Content]) => [type, { ...PANEL_META[type as BlockType]!, Content }]),
) as Partial<Record<BlockType, BlockPanel>>;
