import { BLOCK_LABELS } from "./labels-blocks.ts";
import { CORE_LABELS, type LabelKey } from "./labels.ts";
import { DECK_LABELS } from "./labels-deck.ts";
import { PRINT_LABELS } from "./labels-print.ts";
import { QUESTION_LABELS } from "./labels-questions.ts";

/** Every player label with its English default (for translation and the studio). */
export const DEFAULT_LABELS: Record<LabelKey, string> = { ...CORE_LABELS, ...QUESTION_LABELS, ...BLOCK_LABELS, ...PRINT_LABELS, ...DECK_LABELS };
export const LABEL_KEYS = Object.keys(DEFAULT_LABELS) as LabelKey[];
