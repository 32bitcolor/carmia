import { z } from "zod";
import { BlockDefaults } from "./block-defaults.ts";
import { Course, ThemeSettings } from "./course.ts";

/** An object schema whose fields are all optional with no defaults: only what was set comes through. */
function setOnly<T extends z.ZodRawShape>(schema: z.ZodObject<T>) {
  const shape: Record<string, z.ZodType> = {};
  for (const [k, v] of Object.entries(schema.shape)) {
    let t = v as z.ZodType;
    while (t instanceof z.ZodDefault || t instanceof z.ZodPrefault || t instanceof z.ZodOptional) t = (t as unknown as { unwrap(): z.ZodType }).unwrap();
    shape[k] = t.optional();
  }
  return z.object(shape);
}
const inner = (s: unknown) => {
  let t = s as z.ZodType;
  while (!(t instanceof z.ZodObject)) t = (t as unknown as { unwrap(): z.ZodType }).unwrap();
  return t as z.ZodObject;
};

export const FORMATS = ["course", "microlearning", "deck"] as const;
export type Format = (typeof FORMATS)[number];

/**
 * A format preset (Rise's format presets): the settings a new course, microlearning or deck starts with.
 * Only the fields set here apply; the course's brand kit still supplies colours, fonts and logo.
 */
export const FormatPreset = z
  .object({
    theme: setOnly(ThemeSettings).pick({ preset: true, mode: true, motion: true, textSize: true }).strict().optional(),
    cover: setOnly(inner(Course.shape.cover)).strict().optional(),
    navigation: setOnly(inner(Course.shape.navigation)).strict().optional(),
    lessonHeader: setOnly(inner(Course.shape.lessonHeader)).strict().optional(),
    animateBlocks: z.boolean().optional(),
    blockDefaults: BlockDefaults.optional(),
  })
  .strict();
export type FormatPreset = z.infer<typeof FormatPreset>;

export const FormatPresets = z.object({ course: FormatPreset.optional(), microlearning: FormatPreset.optional(), deck: FormatPreset.optional() }).strict();
export type FormatPresets = z.infer<typeof FormatPresets>;

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v) && !("src" in (v as object));

/** Deep merge: `over` wins; plain objects merge key by key; arrays and media (anything with a src) are replaced whole. */
export function mergeSettings<T>(base: T, over: unknown): T {
  if (over === undefined) return base;
  if (!plain(base) || !plain(over)) return over as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) if (v !== undefined) out[k] = mergeSettings(out[k], v);
  return out as T;
}
