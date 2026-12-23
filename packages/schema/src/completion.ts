import type { Block, QuestionBank } from "./index.ts";

/**
 * Whether learners can finish this block, so a Continue may wait for it. A block that can never say it's finished
 * (an empty one, a YouTube video, custom code that doesn't report) is left out, or the lesson would stay locked.
 */
export function completable(b: Block, banks: Pick<QuestionBank, "id" | "questions">[] = []): boolean {
  switch (b.type) {
    case "knowledge-check":
      return !b.content.bankId || !!banks.find((x) => x.id === b.content.bankId)?.questions.length;
    case "accordion":
    case "tabs":
    case "flashcards":
    case "sorting":
    case "scenario":
    case "survey":
    case "canvas": // by an action, by visiting everything, or just by being seen
      return true;
    case "process":
      return b.variant === "slides";
    case "labeled-graphic":
      return b.content.markers.length > 0;
    case "video":
      return b.content.source === "file" && !!b.content.src;
    case "audio":
    case "interactive-video":
      return !!b.content.src;
    case "storyline":
      return !!b.content.package.src;
    case "code-block":
      return /complete/.test(b.content.js + b.content.html);
    default:
      return false;
  }
}

/** The knowledge checks here that learners must answer correctly before they're done with the lesson. */
export const mustAnswer = (blocks: Block[], banks?: Pick<QuestionBank, "id" | "questions">[]): Block[] => blocks.filter((b) => b.type === "knowledge-check" && b.content.requireCorrect && completable(b, banks));

/** The blocks a Continue waits for: none, the one directly above, or every one above it in the lesson. */
export function gateBlocks(blocks: Block[], at: number, banks?: Pick<QuestionBank, "id" | "questions">[]): Block[] {
  const gate = blocks[at];
  if (gate?.type !== "continue") return [];
  const c = gate.content;
  const above = c.requireAll ? blocks.slice(0, at) : c.requireCompletion || (c.requireCorrect && blocks[at - 1]?.type === "knowledge-check") ? blocks.slice(Math.max(0, at - 1), at) : [];
  // A question that must be answered correctly holds every Continue after it, wherever it is.
  const held = mustAnswer(blocks.slice(0, at), banks).filter((b) => !above.includes(b));
  return [...held, ...above.filter((b) => completable(b, banks))];
}
