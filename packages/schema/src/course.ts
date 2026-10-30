import { z } from "zod";
import { Block } from "./blocks.ts";
import { Id, Media, PlainText, RichText } from "./primitives.ts";

export const SCHEMA_VERSION = 1;

export const MotionPersonality = z.enum(["calm", "crisp", "playful", "cinematic"]);
export type MotionPersonality = z.infer<typeof MotionPersonality>;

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
        headingFont: z.string().optional(),
        bodyFont: z.string().optional(),
        shape: z.enum(["sharp", "soft", "round"]).optional(),
      })
      .default({})
      .describe("Brand overrides on top of the preset"),
  })
  .describe("Look and feel");
export type ThemeSettings = z.infer<typeof ThemeSettings>;

export const Lesson = z.object({
  id: Id,
  title: PlainText,
  description: RichText.optional(),
  header: z
    .object({
      style: z.enum(["plain", "band", "image"]).default("plain"),
      image: Media.optional(),
    })
    .default({ style: "plain" }),
  blocks: z.array(Block).default([]),
});
export type Lesson = z.infer<typeof Lesson>;

export const Course = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION).default(SCHEMA_VERSION),
    id: Id,
    title: PlainText,
    description: RichText.optional(),
    locale: z.string().default("en"),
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
  })
  .describe("A CourseForge course document");
export type Course = z.infer<typeof Course>;
export type CourseInput = z.input<typeof Course>;
