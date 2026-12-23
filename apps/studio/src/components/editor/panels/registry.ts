import type { BlockType } from "@carmia/schema";
import type { ComponentType } from "react";
import { flashcards } from "./blocks/flashcards";
import { image } from "./blocks/image";
import { process } from "./blocks/process";
import { AccordionPanel, ButtonPanel, ContinueBlockPanel, DividerPanel, GalleryPanel, ListPanel, NotePanel, QuotePanel, StatementPanel, StatsPanel, TabsPanel, TextPanel } from "./blocks/text";
import { AttachmentPanel, AudioPanel, BeforeAfterPanel, CardsPanel, CodeBlockPanel, CodeSnippetPanel, EmbedPanel, HeroPanel, MathPanel, ScrollytellingPanel, StorylinePanel, VideoPanel } from "./blocks/media";
import { KnowledgeCheckPanel, SortingPanel, SurveyPanel } from "./blocks/questions";
import { CanvasPanel, ChartPanel, InteractiveVideoPanel, LabeledGraphicPanel, ScenarioPanel, TablePanel } from "./blocks/interactive";
import { PANEL_META, type PanelMeta } from "./meta";

/** A block's own settings panel: its content editor, plus its layouts and covered fields (meta.ts). */
interface BlockPanel extends PanelMeta {
  Content: ComponentType;
}

const CONTENT: Record<BlockType, ComponentType> = {
  flashcards,
  image,
  process,
  text: TextPanel,
  statement: StatementPanel,
  note: NotePanel,
  quote: QuotePanel,
  list: ListPanel,
  divider: DividerPanel,
  "continue": ContinueBlockPanel,
  accordion: AccordionPanel,
  tabs: TabsPanel,
  stats: StatsPanel,
  gallery: GalleryPanel,
  button: ButtonPanel,
  video: VideoPanel,
  audio: AudioPanel,
  embed: EmbedPanel,
  attachment: AttachmentPanel,
  storyline: StorylinePanel,
  "code-snippet": CodeSnippetPanel,
  "code-block": CodeBlockPanel,
  math: MathPanel,
  "before-after": BeforeAfterPanel,
  cards: CardsPanel,
  hero: HeroPanel,
  scrollytelling: ScrollytellingPanel,
  "knowledge-check": KnowledgeCheckPanel,
  survey: SurveyPanel,
  sorting: SortingPanel,
  "labeled-graphic": LabeledGraphicPanel,
  chart: ChartPanel,
  table: TablePanel,
  "interactive-video": InteractiveVideoPanel,
  scenario: ScenarioPanel,
  canvas: CanvasPanel,
};

export const PANELS = Object.fromEntries(
  Object.entries(CONTENT).map(([type, Content]) => [type, { ...PANEL_META[type as BlockType]!, Content }]),
) as Partial<Record<BlockType, BlockPanel>>;
