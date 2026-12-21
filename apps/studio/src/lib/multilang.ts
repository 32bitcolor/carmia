import "server-only";
import { applyText, extractText, type Course } from "@carmia/schema";
import type { SessionUser } from "./auth";
import { prisma } from "./db";
import { AccessError } from "./access";
import { readLiveCourse } from "./live-docs";

/*
 * Multi-language publishing (Rise's multi-language course): one LMS package, website, share link or
 * live package holds the original course and some of its translations; learners choose a language at
 * launch and can switch from the menu. Every language is built here from the original's current
 * content plus that translation's text (as a translation import does), so all languages share one
 * structure: the same lessons, blocks and question ids. That is what lets the player keep a learner's
 * progress when they switch, and report every language to the LMS as one course (one id, one result).
 */

/** One language of a multi-language package: the course as learners in that language see it. */
export interface LanguageEdition {
  locale: string;
  course: Course;
}

/** What the author asked for: none (undefined or []), every translation ("all"), or these language tags. */
export type LanguageSelection = "all" | readonly string[] | undefined;

const canonical = (l: string) => {
  try {
    return Intl.getCanonicalLocales(l.trim())[0]?.toLowerCase() ?? l.trim().toLowerCase();
  } catch {
    return l.trim().toLowerCase();
  }
};

/** Parse a selection from a query string or tool argument: "all", or tags separated by commas. */
export function parseLanguages(raw: string | readonly string[] | null | undefined): LanguageSelection {
  if (raw === null || raw === undefined) return undefined;
  const list = (typeof raw === "string" ? raw.split(",") : raw).map((s) => s.trim()).filter(Boolean);
  if (list.some((s) => s.toLowerCase() === "all")) return "all";
  return [...new Set(list)];
}

/** The translated text of `copy` against `source`: only what was actually translated (a copy keeps source text where none was given). */
export function translatedTexts(source: Course, copy: Course): Map<string, string> {
  const src = new Map(extractText(source).map((u) => [u.id, u.text]));
  return new Map(extractText(copy).filter((u) => src.has(u.id) && src.get(u.id) !== u.text).map((u) => [u.id, u.text]));
}

/** One language edition: the source's structure with the translation's text, under the source's id (one course for the LMS). */
export function buildEdition(source: Course, copy: Course, locale: string): LanguageEdition & { translated: number; total: number } {
  const units = extractText(source);
  const texts = translatedTexts(source, copy);
  const course: Course = { ...applyText(source, texts), id: source.id, locale, translation: { sourceId: source.id, sourceLocale: source.locale || "en" } };
  return { locale, course, translated: units.filter((u) => texts.has(u.id)).length, total: units.length };
}

/** Pick the translations a selection names, from the course's list. Throws a message for the author on unknown languages. */
export function resolveSelection(available: readonly { id: string; locale: string | null }[], select: LanguageSelection, sourceLocale: string): { id: string; locale: string }[] {
  const list = available.filter((t): t is { id: string; locale: string } => !!t.locale);
  if (!select || (select !== "all" && !select.length)) return [];
  if (select === "all") return list;
  const out: { id: string; locale: string }[] = [];
  for (const want of select) {
    const w = canonical(want);
    if (w === canonical(sourceLocale)) continue; // the original is always in the package
    const hit = list.find((t) => canonical(t.locale) === w) ?? list.find((t) => canonical(t.locale).split("-")[0] === w);
    if (!hit) throw new Error(list.length ? `This course has no ${want} translation. Its translations: ${list.map((t) => t.locale).join(", ")}.` : "This course has no translations yet. Translate it first (Export → Language and translations).");
    if (!out.some((o) => o.id === hit.id)) out.push(hit);
  }
  return out;
}

/** The course's translations, for the publish dialogs and MCP: language tag and title. Empty for a translation itself. */
export async function publishableLanguages(courseId: string) {
  return prisma.course.findMany({ where: { sourceId: courseId, deletedAt: null }, orderBy: { locale: "asc" }, select: { id: true, locale: true, title: true } });
}

/**
 * The language editions to publish with `source` (already read by the caller, as the snapshot it publishes).
 * `user` reads each translation with their access (undefined: a signed export link, already checked).
 */
export async function languageEditions(user: SessionUser | undefined, source: Course, select: LanguageSelection): Promise<LanguageEdition[]> {
  if (!select || (select !== "all" && !select.length)) return [];
  const row = await prisma.course.findUnique({ where: { id: source.id }, select: { sourceId: true } });
  if (row?.sourceId) throw new Error("This course is a translation. To publish languages together, publish from the original course.");
  const picked = resolveSelection(await publishableLanguages(source.id), select, source.locale || "en");
  const out: LanguageEdition[] = [];
  for (const t of picked) {
    let copy: Course | null;
    try {
      copy = await readLiveCourse(t.id, user);
    } catch (e) {
      if (e instanceof AccessError) throw new Error(`You can't open the ${t.locale} translation, so it can't be published. Ask its owner for access.`);
      throw e;
    }
    if (copy) out.push(buildEdition(source, copy, t.locale));
  }
  return out.map(({ locale, course }) => ({ locale, course }));
}

/**
 * Check a selection up front (MCP tools): the course must be an original, each language one of its
 * translations, and `canView` (the caller's access check) must pass for each. Returns the language tags.
 */
export async function checkLanguages(courseId: string, raw: string | readonly string[] | undefined, canView: (id: string) => Promise<unknown>): Promise<string[]> {
  const select = parseLanguages(raw);
  if (!select || (select !== "all" && !select.length)) return [];
  const row = await prisma.course.findUnique({ where: { id: courseId }, select: { sourceId: true, locale: true } });
  if (row?.sourceId) throw new Error("This course is a translation. Publish languages together from the original course (list_translations shows it).");
  const picked = resolveSelection(await publishableLanguages(courseId), select, row?.locale || "en");
  for (const t of picked) await canView(t.id);
  return picked.map((t) => t.locale);
}

/** The languages a package holds, for lists: the original's first. */
export const packageLocales = (course: Pick<Course, "locale">, languages: readonly string[] | null | undefined) => [course.locale || "en", ...(languages ?? [])];
