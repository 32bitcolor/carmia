import { z } from "zod";
import { Block } from "./blocks.ts";
import { Id, Media, PlainText, RichText } from "./primitives.ts";
import { QuestionBank, QuizSettings } from "./questions.ts";

export const SCHEMA_VERSION = 1;

export const MotionPersonality = z.enum(["calm", "crisp", "playful", "cinematic"]);
export type MotionPersonality = z.infer<typeof MotionPersonality>;

export const FontFallback = z.enum(["sans", "serif", "mono"]);
export type FontFallback = z.infer<typeof FontFallback>;

export const FontFace = z
  .object({
    family: z.string().min(1),
    src: z.string().min(1).describe("Asset path of a woff2/woff/ttf/otf file"),
    weight: z.string().default("400").describe('A weight ("400") or a variable range ("100 900")'),
    style: z.enum(["normal", "italic"]).default("normal"),
    unicodeRange: z.string().optional().describe("Subset this file covers, e.g. U+0000-00FF"),
  })
  .describe("A self-hosted font file");
export type FontFace = z.infer<typeof FontFace>;

export const KitLock = z.enum(["colors", "typography", "shape", "mode", "motion", "logo"]);
export type KitLock = z.infer<typeof KitLock>;

export const ThemeSettings = z
  .object({
    preset: z.string().default("meridian").describe("Starter theme id: meridian | atelier | nocturne | grove"),
    mode: z.enum(["light", "dark"]).optional().describe("Defaults to the preset's mode"),
    motion: MotionPersonality.optional().describe("Overrides the preset's motion personality"),
    brand: z
      .object({
        primary: z.string().optional().describe("Primary brand colour (any CSS colour)"),
        secondary: z.string().optional(),
        accent: z.string().optional(),
        neutral: z.string().optional().describe("A grey from the brand: its hue and tint colour every neutral"),
        headingFont: z.string().optional(),
        bodyFont: z.string().optional(),
        headingFallback: FontFallback.optional(),
        bodyFallback: FontFallback.optional(),
        headingWeight: z.number().int().min(100).max(900).optional(),
        shape: z.enum(["sharp", "soft", "round"]).optional(),
      })
      .default({})
      .describe("Brand overrides on top of the preset"),
    fonts: z.array(FontFace).default([]).describe("Self-hosted font files for brand fonts"),
    kit: z
      .object({ id: z.string(), name: z.string(), version: z.number().int(), locks: z.array(KitLock).default([]) })
      .optional()
      .describe("The brand kit this theme was applied from (set by apply_brand_kit)"),
  })
  .describe("Look and feel");
export type ThemeSettings = z.infer<typeof ThemeSettings>;

export const Tracking = z
  .object({
    completeBy: z.enum(["lessons", "quiz"]).default("lessons").describe("What counts as finishing the course: viewing lessons, or a quiz result"),
    lessonThreshold: z.number().int().min(1).max(100).default(100).describe("Percent of lessons to complete (when completeBy is 'lessons')"),
    quizLessonId: z.string().optional().describe("The quiz that decides the result (default: the last quiz lesson)"),
    report: z
      .enum(["completed-incomplete", "passed-incomplete", "passed-failed", "completed-failed"])
      .default("completed-incomplete")
      .describe("Status pair sent to the LMS"),
    resetOnRelaunch: z.boolean().default(false).describe("Start fresh on every launch instead of resuming"),
    exitButton: z.boolean().default(true).describe("Show an 'Exit course' button when running in an LMS"),
  })
  .describe("How progress and results are reported to an LMS");
export type Tracking = z.infer<typeof Tracking>;

export const Lesson = z.object({
  id: Id,
  type: z.enum(["lesson", "quiz"]).default("lesson").describe("A quiz lesson is a scored assessment (see quiz)"),
  title: PlainText,
  section: PlainText.max(120)
    .optional()
    .describe("Starts a section here: this title appears as a heading above this lesson in the course menu and on the cover (like Rise's sections). Later lessons belong to it until the next lesson with a section"),
  description: RichText.optional(),
  header: z
    .object({
      style: z.enum(["plain", "band", "image"]).default("plain"),
      image: Media.optional(),
    })
    .default({ style: "plain" }),
  blocks: z.array(Block).default([]).describe("For quizzes: optional content shown before the quiz starts"),
  quiz: QuizSettings.optional().describe("Settings and questions when type is 'quiz'"),
});
export type Lesson = z.infer<typeof Lesson>;

export const Course = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
    id: Id,
    title: PlainText,
    description: RichText.optional(),
    locale: z.string().default("en").describe("BCP 47 language tag (en, fr-CA, ar…): the player's language, number formats and text direction (right to left for Arabic, Hebrew, Persian, Urdu…)"),
    labels: z
      .record(z.string(), PlainText)
      .default({})
      .describe("Overrides for the player's own text (buttons, messages, screen-reader labels), by key. See get_course_labels for the keys and English defaults"),
    translation: z
      .object({ sourceId: z.string(), sourceLocale: z.string() })
      .optional()
      .describe("Set on a translated copy: the course it was translated from"),
    author: z.object({ name: PlainText, avatar: Media.optional() }).optional(),
    cover: z
      .object({
        layout: z.enum(["split", "full-bleed", "minimal", "card"]).default("split"),
        image: Media.optional(),
        logo: Media.optional(),
        eyebrow: PlainText.optional().describe("Small label above the title, e.g. a programme name"),
        showLessonCount: z.boolean().default(true),
        estimatedMinutes: z.number().int().positive().optional(),
      })
      .default({ layout: "split", showLessonCount: true }),
    theme: ThemeSettings.default(ThemeSettings.parse({})),
    navigation: z
      .object({
        type: z.enum(["sidebar", "topbar", "overlay", "none"]).default("sidebar"),
        restricted: z.boolean().default(false).describe("Lessons unlock in order"),
        showLessonNumbers: z.boolean().default(true),
      })
      .default({ type: "sidebar", restricted: false, showLessonNumbers: true }),
    lessons: z.array(Lesson).min(1),
    tracking: Tracking.default(Tracking.parse({})),
    banks: z.array(QuestionBank).default([]).describe("Question banks quizzes and knowledge checks draw from"),
    glossary: z
      .array(z.object({ id: Id, term: PlainText, definition: RichText }))
      .max(500)
      .default([])
      .describe("Glossary terms. Link one from rich text with <a href=\"#term:ID\">word</a>: learners get a definition popover, and the course gets a glossary page"),
    footnotes: z
      .array(z.object({ id: Id, text: RichText }))
      .max(500)
      .default([])
      .describe("Footnotes. Reference one from rich text with <a href=\"#fn:ID\">*</a>: numbered per lesson, listed at the end of the lesson"),
  })
  .describe("A CourseForge course document");
export type Course = z.infer<typeof Course>;
export type CourseInput = z.input<typeof Course>;
