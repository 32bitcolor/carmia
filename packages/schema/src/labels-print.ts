import { registerLabels } from "./labels.ts";

/** The print / PDF layouts. See labels.ts for the message format. */
export const PRINT_LABELS = {
  printBankQuestion: "A question drawn at random from a question bank.",
  printOptions: "Options:",
  printChoose: "Choose:",
  printSort: "Sort these items:",
  printTracks: "Tracks:",
  printIf: "If",
  printOtherwise: "Otherwise →",
  printEnding: "Ending",
  printEnd: "end",
  printScene: "scene {n}",
  printStartsAt: "{name} (starts at {n})",
  printUntitled: "untitled",
  printOnline: "(available in the online course)",
  printInteractiveVideo: "Interactive video:",
  printChapters: "Chapters:",
  printInteractive: "Interactive:",
  printFullyOnline: "(fully interactive in the online course)",
  printRevealed: "Revealed online",
  printButton: "Button:",
  printQuizSummary: "{n, plural, one {# question} other {# questions}} · {pass}% to pass",
  printRandom: " · some questions are drawn at random online",
} as const;

registerLabels(PRINT_LABELS);
