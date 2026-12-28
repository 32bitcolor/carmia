import { phraseLanguage } from "./labels.ts";
import { z } from "zod";
import { BlockDefaults } from "./block-defaults.ts";
import { Block } from "./blocks.ts";
import { HexColor, Id, Media, PlainText, RichText } from "./primitives.ts";
import { QuestionBank, QuizSettings } from "./questions.ts";

const SCHEMA_VERSION = 1;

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
        primary: z.string().optional().describe("Primary brand color (any CSS color)"),
        secondary: z.string().optional(),
        accent: z.string().optional(),
        neutral: z.string().optional().describe("A gray from the brand: its hue and tint color every neutral"),
        headingColor: z.string().optional().describe("Color of headings and titles (default: near-black, or near-white on dark backgrounds). Adjusted where it wouldn't be readable; bold words and labels keep the usual color"),
        headingFont: z.string().optional(),
        bodyFont: z.string().optional(),
        headingFallback: FontFallback.optional(),
        bodyFallback: FontFallback.optional(),
        headingWeight: z.number().int().min(100).max(900).optional(),
        shape: z.enum(["sharp", "soft", "round"]).optional(),
        uiFont: z.string().optional().describe("Font for buttons, menus and labels (default: the body font)"),
        uiFallback: FontFallback.optional(),
        contrast: z
          .enum(["auto", "light", "dark"])
          .optional()
          .describe("Text on the theme color (buttons, brand bands): auto picks whichever reads best; light or dark asks for white or near-black text, and the theme color is adjusted until it passes WCAG AA"),
      })
      .default({})
      .describe("Brand overrides on top of the preset"),
    fonts: z.array(FontFace).default([]).describe("Self-hosted font files for brand fonts"),
    textFonts: z.array(FontFace).max(60).optional().describe("Font files for fonts given to some words in the text (font-family by name). Kept when the theme or brand kit changes"),
    swatches: z
      .array(HexColor)
      .max(24)
      .optional()
      .describe("Brand colors offered in every color picker of this course (a brand kit's palette, plus colors the author adds)"),
    textSize: z
      .enum(["standard", "compact", "large"])
      .default("standard")
      .describe("Text sizes: standard (body 19px, headings 38/26), compact (body 17px, headings 32/24) or large (body 21px)"),
    kit: z
      .object({ id: z.string(), name: z.string(), version: z.number().int(), locks: z.array(KitLock).default([]) })
      .optional()
      .describe("The brand kit this theme was applied from (set by apply_brand_kit)"),
  })
  .describe("Look and feel");
export type ThemeSettings = z.infer<typeof ThemeSettings>;

export const Tracking = z
  .object({
    completeBy: z
      .enum(["lessons", "quiz", "storyline"])
      .default("lessons")
      .describe("What counts as finishing the course: viewing lessons, a quiz result, or the result an embedded Storyline block reports"),
    lessonThreshold: z.number().int().min(1).max(100).default(100).describe("Percent of lessons to complete (when completeBy is 'lessons')"),
    quizLessonId: z.string().optional().describe("The quiz that decides the result (default: the last quiz lesson)"),
    storylineBlockId: z
      .string()
      .optional()
      .describe("With completeBy 'storyline': the Storyline block whose completion, pass/fail and score decide the result (default: the first Storyline block). Its upload must be published for LMS (SCORM) with a completion trigger"),
    report: z
      .enum(["completed-incomplete", "passed-incomplete", "passed-failed", "completed-failed"])
      .default("completed-incomplete")
      .describe("Status pair sent to the LMS"),
    resetOnRelaunch: z.boolean().default(false).describe("Start fresh on every launch instead of resuming"),
    resetOnUpdate: z
      .boolean()
      .default(false)
      .describe("Standard LMS packages: when the LMS gets a newer upload of this course, learners with saved progress start again (and are told the course was updated). A completion the LMS already recorded is kept"),
    packageVersion: z.number().int().positive().optional().describe("Set by the exporter: when this LMS package was made. Don't set it yourself"),
    exitButton: z.boolean().default(true).describe("Show an 'Exit course' button when running in an LMS"),
    hideCover: z.boolean().default(false).describe("LMS packages skip the cover page and open on the first lesson"),
    scormEdition: z
      .enum(["4th", "3rd", "2nd"])
      .default("4th")
      .describe("SCORM 2004 packages: the edition the manifest declares. 4th is the default; some older LMSs need 3rd or 2nd (those keep resume data under 4,000 characters)"),
    lmsOnly: z.boolean().default(false).describe("LMS packages refuse to run outside an LMS: opening the files directly shows a message instead of the course"),
  })
  .describe("How progress and results are reported to an LMS");
export type Tracking = z.infer<typeof Tracking>;

export const Lesson = z.object({
  id: Id,
  type: z.enum(["lesson", "quiz"]).default("lesson").describe("A quiz lesson is a scored assessment (see quiz)"),
  title: PlainText,
  section: PlainText.max(120)
    .optional()
    .describe("Starts a section here: this title appears as a heading above this lesson in the course menu and on the cover. Later lessons belong to it until the next lesson with a section"),
  description: RichText.optional(),
  authorId: z
    .string()
    .optional()
    .describe("This lesson's author, shown in its header instead of the course's authors: \"main\" for course.author, or the id of one of course.authors"),
  header: z
    .object({
      style: z.enum(["plain", "band", "image"]).default("plain").describe("'plain' uses the course's lesson header style (lessonHeader); 'band' and 'image' override it for this lesson"),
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
    format: z
      .enum(["course", "microlearning", "deck"])
      .default("course")
      .describe(
        "course: lessons with a cover page and a menu. microlearning: one focused page: the first lesson's blocks under the course title, with no cover, menu or lesson buttons, and a summary at the end. deck: a Training Deck, presented live or browsed: a title slide from the cover, then one slide per block (a block with style.joinNext shares a slide with the next), fitted to 16:9; lessons are the deck's sections and quiz lessons are one slide each; Continue blocks are ignored. Put the talk track in each block's notes (presenter view). Keep slides short: a heading and a few points, a statement, an image, stats, a process",
      ),
    locale: z.string().overwrite((s) => phraseLanguage(s) ?? "en").default("en").describe("BCP 47 language tag (en, fr-CA, ar…): the player's language, number formats and text direction (right to left for Arabic, Hebrew, Persian, Urdu…)"),
    labels: z
      .record(z.string(), PlainText)
      .default({})
      .describe("Overrides for the player's own text (buttons, messages, screen-reader labels), by key. The MCP tool get_translation_units lists every key with its English text"),
    translation: z
      .object({ sourceId: z.string(), sourceLocale: z.string() })
      .optional()
      .describe("Set on a translated copy: the course it was translated from"),
    author: z.object({ name: PlainText, avatar: Media.optional() }).optional().describe("The main author"),
    authors: z
      .array(z.object({ id: Id, name: PlainText, avatar: Media.optional() }))
      .max(12)
      .default([])
      .describe("More authors, shown with the main author wherever the author shows (cover, lesson headers). A lesson can name one of them with lesson.authorId"),
    cover: z
      .object({
        enabled: z.boolean().default(true).describe("Show a cover page before the first lesson"),
        layout: z
          .enum(["split", "two-thirds", "full-bleed", "minimal", "card"])
          .default("split")
          .describe("split: text and image side by side (half each); two-thirds: the image takes two thirds; full-bleed: text over the image; minimal: text on a colored band, no image; card: text in a card over the image"),
        imageSide: z.enum(["left", "right"]).default("left").describe("For split and two-thirds: which side the image is on"),
        align: z.enum(["center", "start"]).default("start").describe("For full-bleed and minimal: centered or left-aligned text"),
        overlay: z
          .object({ tone: z.enum(["dark", "light"]).default("dark"), opacity: z.number().min(0).max(1).default(0.55) })
          .optional()
          .describe("For full-bleed and card: the wash over the image (text color follows the tone). Default: a dark gradient"),
        image: Media.optional(),
        logo: Media.optional(),
        logoSize: z.enum(["S", "M", "L"]).default("M").describe("How big the logo is on the cover: S, M or L"),
        eyebrow: PlainText.optional().describe("Small label above the title, e.g. a program name"),
        showLessonCount: z.boolean().default(true),
        showStartButton: z.boolean().default(true).describe("A Start/Resume button (learners can always start from the lesson list)"),
        showAuthor: z.boolean().default(false).describe("Show the author's name and photo on the cover"),
        estimatedMinutes: z.number().int().positive().optional(),
      })
      .prefault({}),
    theme: ThemeSettings.default(ThemeSettings.parse({})),
    navigation: z
      .object({
        type: z
          .enum(["sidebar", "compact", "topbar", "overlay", "none"])
          .default("sidebar")
          .describe("sidebar: lesson list beside the content; compact: a small floating menu; topbar: a bar with a lesson menu; overlay: a full-screen menu; none: no menu (lesson buttons only)"),
        restricted: z.boolean().default(false).describe("Lessons unlock in order"),
        showLessonNumbers: z.boolean().default(true),
        blocks: z.enum(["scroll", "step"]).default("scroll").describe("scroll: one continuous page; step: one block per screen, snapping as learners scroll or use the arrows. Blocks with style.joinNext share a screen with the next block"),
        stepIndicator: z.enum(["dots", "numbers", "none"]).default("dots").describe("With step pacing: the progress indicator at the side"),
        overlayImage: Media.optional().describe("With the full-screen ('overlay') menu: a picture behind it, under a wash"),
        overlayWash: z
          .object({ tone: z.enum(["dark", "light"]).default("dark"), opacity: z.number().min(0.75).max(1).default(0.88) })
          .prefault({})
          .describe("The wash over the menu picture: dark (light text) or light (dark text), and how strongly it covers the picture (0.75–1, so the menu stays readable)"),
        search: z.boolean().default(true).describe("Learners can search the course's text"),
        learnerMarkComplete: z.boolean().default(false).describe("Learners can mark a lesson complete themselves"),
        progressStyle: z
          .enum(["ring", "check", "none"])
          .default("ring")
          .describe("Lesson progress in the menu: ring (fills as the lesson is completed), check (incomplete / complete only), or none"),
        videoSpeed: z.boolean().default(true).describe("Learners can change the playback speed of uploaded videos"),
        lessonButtons: z
          .object({
            show: z.boolean().default(true).describe("Previous / next lesson buttons at the end of each lesson"),
            style: z.enum(["card", "bar"]).default("card").describe("card: a large 'Up next' card; bar: full-width buttons"),
            surface: z.enum(["raised", "subtle", "inverse", "brand-tint", "brand"]).default("raised"),
          })
          .prefault({}),
      })
      .prefault({}),
    animateBlocks: z.boolean().default(true).describe("Blocks animate in as they scroll into view (each block's own entrance setting applies when on)"),
    blockDefaults: BlockDefaults.optional().describe("Per block type, the variant and style new blocks start with. Blocks already in the course keep theirs"),
    lessonHeader: z
      .object({
        show: z.boolean().default(true).describe("Show the lesson title header"),
        surface: z.enum(["page", "subtle", "brand-tint", "brand", "inverse", "black", "custom", "image"]).default("page"),
        color: HexColor.optional().describe("For surface 'custom'"),
        image: Media.optional().describe("For surface 'image'"),
        overlay: z
          .object({ tone: z.enum(["dark", "light"]).default("dark"), opacity: z.number().min(0).max(1).default(0.6) })
          .prefault({})
          .describe("For surface 'image': the wash over the picture"),
        size: z.enum(["S", "M", "L", "full"]).default("M").describe("full: a full-screen header with a scroll-down arrow (a microlearning's cover)"),
        showLessonCount: z.boolean().default(true).describe("'Lesson 2 of 6' above the title"),
        showAuthor: z.boolean().default(false).describe("The author's name and photo under the title"),
      })
      .prefault({})
      .describe("How lesson headers look across the course (a lesson can still use a band or image of its own)"),
    lessons: z.array(Lesson).min(1),
    tracking: Tracking.default(Tracking.parse({})),
    banks: z.array(QuestionBank).default([]).describe("Question banks quizzes and knowledge checks draw from"),
    glossary: z
      .array(z.object({ id: Id, term: PlainText, definition: RichText }))
      .max(500)
      .default([])
      .describe("Glossary terms. Link one from rich text with <a href=\"#term:ID\">word</a>: learners get a definition popover, and the course gets a glossary page"),
    phrases: z
      // Not translated: the words stay as they are in every language.
      .array(z.object({ id: Id, text: z.string().max(200).meta({ title: "Word or phrase" }).describe("Exactly as it's written, capitals too"), lang: z.string().max(35).meta({ title: "Language", widget: "language" }).describe("BCP 47 code, e.g. fr or zh-Hans") }))
      .max(200)
      .default([])
      .describe("Words in another language that appear in titles, headings, labels and other plain text (which can't hold <span lang>). Wherever one appears, screen readers say it in its language. Body text marks its own with <span lang>"),
    footnotes: z
      .array(z.object({ id: Id, text: RichText }))
      .max(500)
      .default([])
      .describe("Footnotes. Reference one from rich text with <a href=\"#fn:ID\">*</a>: numbered per lesson, listed at the end of the lesson"),
  })
  .describe("A Carmia course document");
export type Course = z.infer<typeof Course>;
export type CourseInput = z.input<typeof Course>;
