import { z } from "zod";
import { HexColor, Id, Media, PlainText, RichText } from "./primitives.ts";

export const QuestionKind = z
  .enum(["single", "multiple", "fill-in", "matching", "ordering", "hotspot", "numeric", "likert", "reflection"])
  .describe("single / multiple choice, fill in the blank, matching pairs, put in order, click the right part of an image (hotspot), a number (numeric), a rating scale (likert, not scored) or a free-text reflection (not scored)");
export type QuestionKind = z.infer<typeof QuestionKind>;

/** Editor hint: show a field only for some kinds (read by the studio's generated forms). */
const only = (...kinds: QuestionKind[]) => ({ showWhen: { kind: kinds } });

/** Kinds with no right answer: they collect a response and never count towards a score. */
const UNSCORED_KINDS: readonly QuestionKind[] = ["likert", "reflection"];
export const isScoredKind = (k: QuestionKind) => !UNSCORED_KINDS.includes(k);

/**
 * The fields every question has, shared by knowledge-check blocks, quiz
 * lessons and question banks. One flat object (fields unused by a kind stay
 * empty), so switching kind is lossless and forms stay simple.
 */
/** A video inside something else (a question, an accordion item, a step…): an upload or a YouTube/Vimeo link. */
export const InlineVideo = z.object({
  source: z.enum(["file", "embed"]).default("embed").describe("'file' for an uploaded video, 'embed' for YouTube or Vimeo"),
  src: z.string().default("").describe("Uploaded video path, or a YouTube/Vimeo URL"),
  title: PlainText.default("").describe("Describes the video for screen readers"),
  captions: z.array(z.object({ id: Id, src: z.string().default(""), label: PlainText.default("English"), lang: z.string().default("en") })).default([]).describe("WebVTT caption files (uploaded videos)"),
  transcript: RichText.optional(),
});
export type InlineVideo = z.infer<typeof InlineVideo>;

/** What learners see of the answers once they've submitted (Rise's "Reveal answers"). */
export const AnswerReveal = z.enum(["all", "selected", "none"]);
export const AnswerColors = z.object({ correct: HexColor.optional().meta({ title: "Correct answer color" }), incorrect: HexColor.optional().meta({ title: "Incorrect answer color" }) });

export const questionFields = {
  kind: QuestionKind.default("single"),
  question: RichText,
  image: Media.optional().describe("Optional image shown with the question"),
  video: InlineVideo
    .optional()
    .meta({ title: "Video", collapsed: true })
    .describe("Optional video shown with the question (like Rise's question media: an upload or a web embed)"),
  narration: z
    .object({
      src: z.string().default("").describe("Audio file (MP3, M4A, OGG, WAV, WebM)"),
      transcript: RichText.optional().describe("What the audio says. Strongly recommended: learners who can't hear it read it instead (WCAG 1.2.1)"),
    })
    .optional()
    .meta({ title: "Audio", collapsed: true })
    .describe("Audio for the question, like Rise's question audio (the player skips it until there's a file)"),
  choices: z
    .array(z.object({ id: Id, text: RichText, correct: z.boolean().default(false), feedback: RichText.optional() }))
    .max(8)
    .default([])
    .meta(only("single", "multiple"))
    .describe("Answer choices (2–8). Mark the correct one(s)"),
  answers: z.array(PlainText.max(200)).max(20).default([]).meta(only("fill-in")).describe("Accepted answers"),
  caseSensitive: z.boolean().default(false).meta(only("fill-in")).describe("Answers must match upper/lower case"),
  pairs: z
    .array(z.object({ id: Id, prompt: PlainText, image: Media.optional(), match: PlainText }))
    .max(10)
    .default([])
    .meta(only("matching"))
    .describe("Prompt → matching answer (2–10 pairs). Learners see the answers shuffled"),
  fixedColumn: z
    .enum(["prompts", "matches"])
    .default("prompts")
    .meta({ ...only("matching"), title: "Shuffle", enumLabels: { prompts: "The matches", matches: "The prompts" } })
    .describe("Matching: which side keeps your order. The other side is shuffled"),
  sequence: z
    .array(z.object({ id: Id, text: PlainText }))
    .max(10)
    .default([])
    .meta(only("ordering"))
    .describe("Items in the CORRECT order (2–10). Learners see them shuffled"),
  regions: z
    .array(
      z.object({
        id: Id,
        label: PlainText.describe("What this part of the image is (read to screen-reader and keyboard users)"),
        x: z.number().min(0).max(1).describe("Left edge, 0–1 of the image width"),
        y: z.number().min(0).max(1).describe("Top edge, 0–1 of the image height"),
        w: z.number().min(0.02).max(1).describe("Width, 0–1 of the image width"),
        h: z.number().min(0.02).max(1).describe("Height, 0–1 of the image height"),
        correct: z.boolean().default(false),
      }),
    )
    .max(12)
    .default([])
    .meta({ ...only("hotspot"), widget: "regions" })
    .describe("Clickable regions on the image (2–12). Mark the correct one(s). Needs an image"),
  numeric: z
    .object({
      answer: z.number().default(0).describe("The correct number"),
      tolerance: z.number().min(0).default(0).describe("Answers within ± this much are correct"),
      input: z.enum(["field", "slider"]).default("field").describe("A number field, or a slider from min to max"),
      min: z.number().default(0),
      max: z.number().default(100),
      step: z.number().positive().default(1),
      unit: PlainText.default("").describe("Shown after the number, e.g. %, kg, minutes"),
    })
    .default({ answer: 0, tolerance: 0, input: "field", min: 0, max: 100, step: 1, unit: "" })
    .meta(only("numeric")),
  scale: z
    .object({
      points: z.number().int().min(3).max(7).default(5),
      low: PlainText.default("Strongly disagree"),
      high: PlainText.default("Strongly agree"),
    })
    .default({ points: 5, low: "Strongly disagree", high: "Strongly agree" })
    .meta(only("likert"))
    .describe("The rating scale. There's no right answer"),
  sampleAnswer: RichText.optional().meta(only("reflection")).describe("A model answer or points to consider, shown after the learner submits"),
  minWords: z.number().int().min(0).max(500).default(0).meta(only("reflection")).describe("Words required before submitting (0 = any)"),
  confidence: z
    .boolean()
    .default(false)
    .meta(only("single", "multiple", "fill-in", "matching", "ordering", "hotspot", "numeric"))
    .describe("Ask learners how sure they are before they submit (reported to the LMS; quiz reviews flag sure-but-wrong answers)"),
  feedbackMode: z
    .enum(["correctness", "any", "choice"])
    .default("correctness")
    .meta({ title: "Feedback", enumLabels: { correctness: "Correct / incorrect", any: "Any response", choice: "By choice" } })
    .describe("Correct / incorrect: one message for each outcome (and any choice's own feedback). Any response: one message whatever the answer (feedback.any). By choice: the feedback written on each answer the learner picked (single / multiple choice)."),
  feedback: z.object({ correct: RichText.optional(), incorrect: RichText.optional(), any: RichText.optional() }).default({}),
};

type QuestionLike = { kind: QuestionKind; choices: unknown[]; answers: unknown[]; pairs: unknown[]; sequence: unknown[]; regions: unknown[]; image?: unknown; numeric: { min: number; max: number } };

/** Structural rules per kind (correct-answer sanity is the validator's job, so drafts stay saveable). */
export function checkQuestion(q: QuestionLike, ctx: z.RefinementCtx) {
  const need = (field: keyof QuestionLike, min: number, what: string) => {
    if ((q[field] as unknown[]).length < min) ctx.addIssue({ code: "too_small", origin: "array", minimum: min, inclusive: true, path: [field], message: `A ${q.kind} question needs at least ${min} ${what}` });
  };
  if (q.kind === "single" || q.kind === "multiple") need("choices", 2, "choices");
  if (q.kind === "fill-in") need("answers", 1, "accepted answer");
  if (q.kind === "matching") need("pairs", 2, "pairs");
  if (q.kind === "ordering") need("sequence", 2, "items");
  if (q.kind === "hotspot") {
    need("regions", 1, "region");
    if (!q.image) ctx.addIssue({ code: "custom", path: ["image"], message: "A hotspot question needs an image" });
  }
  if (q.kind === "numeric" && q.numeric.min >= q.numeric.max) ctx.addIssue({ code: "custom", path: ["numeric", "max"], message: "max must be greater than min" });
}

export const Question = z
  .object({ id: Id, ...questionFields, points: z.number().int().min(1).max(10).default(1).describe("Weight in a quiz score") })
  .superRefine(checkQuestion)
  .describe("A question: single/multiple choice, fill-in, matching, ordering, hotspot, numeric, likert (rating) or reflection");
export type Question = z.infer<typeof Question>;
export type QuestionInput = z.input<typeof Question>;

export const QuestionBank = z
  .object({
    id: Id,
    title: PlainText,
    questions: z.array(Question).default([]),
    libraryId: z.string().max(64).optional().describe("Set when this bank is a linked copy of one in the organization's question library. Its questions are edited in the library, and a course can update its copy from there"),
    libraryVersion: z.number().int().min(1).optional().describe("The library version this copy was last updated to"),
  })
  .describe("A pool of questions that quizzes and knowledge checks can draw from at random");
export type QuestionBank = z.infer<typeof QuestionBank>;

export const QuizSettings = z
  .object({
    passingScore: z.number().int().min(0).max(100).default(80).describe("Percent needed to pass"),
    attempts: z.number().int().min(0).max(20).default(0).meta({ title: "Attempts (including the first)" }).describe("Attempts allowed, counting the first (0 = unlimited). Rise's 'Quiz retries: N' is N + 1 attempts; 'None' is 1"),
    countInLessons: z.boolean().default(true).meta({ title: "Include in lesson count" }).describe("Include in lesson count: the quiz is numbered with the lessons (\"Lesson 3 of 5\") and counts towards progress"),
    continueStyle: z.enum(["next-lesson", "button"]).default("next-lesson").meta({ title: "Continue button style", enumLabels: { "next-lesson": "Standard next lesson", button: "Continue button" } }).describe("After the quiz: the standard next-lesson bar, or a Continue button"),
    timerDisplay: z.enum(["remaining", "elapsed", "elapsed-total", "hidden"]).default("remaining").meta({ title: "Timer display", enumLabels: { remaining: "Remaining", elapsed: "Elapsed", "elapsed-total": "Elapsed / total", hidden: "Hide timer" } }).describe("With a time limit: show time remaining, time elapsed, elapsed / total, or hide the timer (learners can also hide it)"),
    answerReveal: AnswerReveal.default("all")
      .meta({ title: "Reveal answers", enumLabels: { all: "Reveal all answers", selected: "Show selected", none: "Hide all answers" } })
      .describe("After each question is submitted (when feedback is shown per question): reveal all answers (mark the right ones), show only whether the learner's own choices were right, or hide answers"),
    colors: AnswerColors
      .default({})
      .meta({ title: "Answer colors" })
      .describe("Colors for correct and incorrect answer marks (contrast-checked; the theme's are used when empty)"),
    shuffleQuestions: z.boolean().default(false),
    shuffleAnswers: z.boolean().default(true),
    timeLimit: z.number().int().min(0).max(240).default(0).meta({ title: "Timer (minutes)" }).describe("Minutes (0 = no limit)"),
    moreTime: z
      .boolean()
      .default(true)
      .meta({ title: "Learners can have more time" })
      .describe("With a timer, learners can choose extra time or no limit before they start, and add minutes near the end. Turn off only if the limit is part of what's being tested"),
    feedback: z.enum(["each", "end"]).default("each").meta({ title: "Show feedback", enumLabels: { each: "After each question", end: "Only on the results" } }).describe("Show feedback after each question, or only on the results screen"),
    reveal: z.enum(["always", "after-pass", "never"]).default("always").meta({ title: "Answer review after the quiz", enumLabels: { always: "Always", "after-pass": "After passing", never: "Never" } }).describe("When the review shows correct answers"),
    retryMissedOnly: z.boolean().default(true).describe("A retry asks only the questions answered wrongly"),
    requirePass: z.boolean().default(false).describe("Learners must pass before moving on"),
    skipLessons: z.array(z.string()).max(50).default([]).describe("Lesson ids completed automatically when a learner passes this quiz. Put the quiz before those lessons"),
    questions: z.array(Question).default([]).describe("Questions written for this quiz"),
    draws: z
      .array(z.object({ id: Id, bankId: z.string(), count: z.number().int().min(1).max(50).default(5) }))
      .default([])
      .describe("Random questions drawn from question banks on each attempt"),
  })
  .describe("Quiz lesson settings");
export type QuizSettings = z.infer<typeof QuizSettings>;
