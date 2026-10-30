import { z } from "zod";
import { Id, Media, PlainText, RichText } from "./primitives.ts";

export const QuestionKind = z.enum(["single", "multiple", "fill-in", "matching", "ordering"]).describe("single / multiple choice, fill in the blank, matching pairs, or put in order");
export type QuestionKind = z.infer<typeof QuestionKind>;

/** Editor hint: show a field only for some kinds (read by the studio's generated forms). */
const only = (...kinds: QuestionKind[]) => ({ showWhen: { kind: kinds } });

/**
 * The fields every question has, shared by knowledge-check blocks, quiz
 * lessons and question banks. One flat object (fields unused by a kind stay
 * empty), so switching kind is lossless and forms stay simple.
 */
export const questionFields = {
  kind: QuestionKind.default("single"),
  question: RichText,
  image: Media.optional().describe("Optional image shown with the question"),
  choices: z
    .array(z.object({ id: Id, text: RichText, correct: z.boolean().default(false), feedback: RichText.optional() }))
    .max(8)
    .default([])
    .meta(only("single", "multiple"))
    .describe("Answer choices (2–8). Mark the correct one(s)"),
  answers: z.array(z.string().max(200)).max(20).default([]).meta(only("fill-in")).describe("Accepted answers"),
  caseSensitive: z.boolean().default(false).meta(only("fill-in")).describe("Answers must match upper/lower case"),
  pairs: z
    .array(z.object({ id: Id, prompt: PlainText, image: Media.optional(), match: PlainText }))
    .max(10)
    .default([])
    .meta(only("matching"))
    .describe("Prompt → matching answer (2–10 pairs). Learners see the answers shuffled"),
  sequence: z
    .array(z.object({ id: Id, text: PlainText }))
    .max(10)
    .default([])
    .meta(only("ordering"))
    .describe("Items in the CORRECT order (2–10). Learners see them shuffled"),
  feedback: z.object({ correct: RichText.optional(), incorrect: RichText.optional() }).default({}),
};

type QuestionLike = { kind: QuestionKind; choices: unknown[]; answers: unknown[]; pairs: unknown[]; sequence: unknown[] };

/** Structural rules per kind (correct-answer sanity is the validator's job, so drafts stay saveable). */
export function checkQuestion(q: QuestionLike, ctx: z.RefinementCtx) {
  const need = (field: keyof QuestionLike, min: number, what: string) => {
    if ((q[field] as unknown[]).length < min) ctx.addIssue({ code: "too_small", origin: "array", minimum: min, inclusive: true, path: [field], message: `A ${q.kind} question needs at least ${min} ${what}` });
  };
  if (q.kind === "single" || q.kind === "multiple") need("choices", 2, "choices");
  if (q.kind === "fill-in") need("answers", 1, "accepted answer");
  if (q.kind === "matching") need("pairs", 2, "pairs");
  if (q.kind === "ordering") need("sequence", 2, "items");
}

export const Question = z
  .object({ id: Id, ...questionFields, points: z.number().int().min(1).max(10).default(1).describe("Weight in a quiz score") })
  .superRefine(checkQuestion)
  .describe("A question: single/multiple choice, fill-in, matching or ordering");
export type Question = z.infer<typeof Question>;
export type QuestionInput = z.input<typeof Question>;

export const QuestionBank = z
  .object({ id: Id, title: PlainText, questions: z.array(Question).default([]) })
  .describe("A pool of questions that quizzes and knowledge checks can draw from at random");
export type QuestionBank = z.infer<typeof QuestionBank>;

export const QuizSettings = z
  .object({
    passingScore: z.number().int().min(0).max(100).default(80).describe("Percent needed to pass"),
    attempts: z.number().int().min(0).max(20).default(0).describe("Attempts allowed (0 = unlimited)"),
    shuffleQuestions: z.boolean().default(false),
    shuffleAnswers: z.boolean().default(true),
    timeLimit: z.number().int().min(0).max(240).default(0).describe("Minutes (0 = no limit)"),
    feedback: z.enum(["each", "end"]).default("each").describe("Show feedback after each question, or only on the results screen"),
    reveal: z.enum(["always", "after-pass", "never"]).default("always").describe("When the review shows correct answers"),
    retryMissedOnly: z.boolean().default(true).describe("A retry asks only the questions answered wrongly"),
    requirePass: z.boolean().default(false).describe("Learners must pass before moving on"),
    questions: z.array(Question).default([]).describe("Questions written for this quiz"),
    draws: z
      .array(z.object({ id: Id, bankId: z.string(), count: z.number().int().min(1).max(50).default(5) }))
      .default([])
      .describe("Random questions drawn from question banks on each attempt"),
  })
  .describe("Quiz lesson settings");
export type QuizSettings = z.infer<typeof QuizSettings>;
