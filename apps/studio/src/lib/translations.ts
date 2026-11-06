import "server-only";
import { atLeast, folderAccess } from "./access";
import { initDoc } from "@courseforge/collab";
import { applyText, buildXliff, Course, extractText, parseXliff, type CourseInput, type TextUnit } from "@courseforge/schema";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { createCourse } from "./courses";
import { prisma } from "./db";
import { readLiveCourse, withLiveDoc } from "./live-docs";

/*
 * Translations are courses of their own, linked to the course they were
 * translated from (Course.sourceId) and marked in the document
 * (course.translation). A translation is always rebuilt from the source's
 * current content plus the translated text, so new blocks in the source come
 * along; text that has no translation yet stays in the source language.
 */

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "course";
const tag = (l: string) => {
  try {
    return Intl.getCanonicalLocales(l.trim())[0] ?? "";
  } catch {
    return "";
  }
};

/** A course's translations (and, for a translation, its source). */
export async function listTranslations(courseId: string) {
  const row = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, sourceId: true, locale: true } });
  if (!row) return null;
  const sourceId = row.sourceId ?? row.id;
  const [source, copies] = await Promise.all([
    prisma.course.findUnique({ where: { id: sourceId }, select: { id: true, title: true, locale: true } }),
    prisma.course.findMany({ where: { sourceId, deletedAt: null }, orderBy: { locale: "asc" }, select: { id: true, title: true, locale: true, updatedAt: true } }),
  ]);
  return { isTranslation: !!row.sourceId, source, translations: copies };
}

/** Units to translate, with the existing translation's text for each (if there is one). */
export async function translationUnits(user: SessionUser, courseId: string, targetLocale: string) {
  const course = await readLiveCourse(courseId, user);
  if (!course) throw new Error("That course doesn't exist.");
  const trg = tag(targetLocale);
  if (!trg) throw new Error(`"${targetLocale}" isn't a language tag (try fr, de, es-MX, ar…).`);
  const units = extractText(course);
  const existing = await prisma.course.findFirst({ where: { sourceId: courseId, locale: trg, deletedAt: null }, select: { id: true } });
  let targets = new Map<string, string>();
  if (existing) {
    const copy = await readLiveCourse(existing.id, user);
    if (copy) {
      // Only text that was actually translated (a copy keeps source text where none was given).
      const src = new Map(units.map((u) => [u.id, u.text]));
      targets = new Map(extractText(copy).filter((u) => src.get(u.id) !== undefined && src.get(u.id) !== u.text).map((u) => [u.id, u.text]));
    }
  }
  return { course, units, targets, trg, existingId: existing?.id };
}

/** The XLIFF 2.0 file for translating a course into `targetLocale`. */
export async function exportXliff(user: SessionUser, courseId: string, targetLocale: string) {
  const { course, units, targets, trg } = await translationUnits(user, courseId, targetLocale);
  const xml = buildXliff(units, { srcLang: course.locale || "en", trgLang: trg, original: course.id, targets, title: course.title });
  return { xml, filename: `${slug(course.title)}.${course.locale || "en"}-${trg}.xlf`, units: units.length };
}

export interface ImportResult {
  courseId: string;
  title: string;
  locale: string;
  created: boolean;
  translated: number;
  untranslated: number;
  /** Units whose source text changed since the file was exported (their translation may be out of date). */
  changed: number;
  /** Units in the file that no longer exist in the course. */
  unknown: number;
}

/** Create or update the translation of `sourceId` from translated text by unit id. */
export async function applyTranslation(user: SessionUser, sourceId: string, targetLocale: string, texts: Map<string, string>, fileSources?: Map<string, string>): Promise<ImportResult> {
  if (user.role === "VIEWER") throw new Error("Viewers can't import translations.");
  const src = await prisma.course.findUnique({ where: { id: sourceId }, select: { sourceId: true } });
  if (!src) throw new Error("That course doesn't exist.");
  if (src.sourceId) throw new Error("This course is itself a translation. Import into the course it was translated from.");
  const { course, units, targets: before, trg, existingId } = await translationUnits(user, sourceId, targetLocale);
  if (trg.toLowerCase() === (course.locale || "en").toLowerCase()) throw new Error(`The course is already in ${trg}. Choose another target language.`);
  const known = new Map<string, TextUnit>(units.map((u) => [u.id, u]));
  // Keep earlier translations for units this import doesn't cover.
  const merged = new Map(before);
  let unknown = 0;
  for (const [id, text] of texts) {
    if (!known.has(id)) unknown++;
    else if (text.trim()) merged.set(id, text);
  }
  const translated = units.filter((u) => merged.has(u.id)).length;
  let changed = 0;
  if (fileSources) for (const [id, s] of fileSources) if (known.has(id) && known.get(id)!.text !== s) changed++;

  const copy = applyText(course, merged);
  const doc: CourseInput = { ...copy, locale: trg, translation: { sourceId, sourceLocale: course.locale || "en" } };
  Course.parse({ ...doc, id: "check" });

  let id = existingId;
  if (id) {
    await withLiveDoc(id, user, "system:translation", (d) => initDoc(d, { ...doc, id: id! }), { write: true });
    await prisma.course.update({ where: { id }, data: { title: copy.title } });
  } else {
    const { id: _drop, ...rest } = doc;
    // The copy starts where the original lives, with the same visibility, if the translator may put it there.
    const src = await prisma.course.findUnique({ where: { id: sourceId }, select: { folderId: true, visibility: true } });
    const folderId = src?.folderId && atLeast(await folderAccess(user, src.folderId), "edit") ? src.folderId : null;
    id = await createCourse(user.id, rest, { folderId, visibility: src?.visibility });
    await prisma.course.update({ where: { id }, data: { sourceId, locale: trg } });
  }
  await audit(user, "course.translated", { type: "course", id: sourceId, label: course.title }, { locale: trg, translated, untranslated: units.length - translated });
  return { courseId: id, title: copy.title, locale: trg, created: !existingId, translated, untranslated: units.length - translated, changed, unknown };
}

/** Import a translated XLIFF 2.0 file for `sourceId`. */
export async function importXliff(user: SessionUser, sourceId: string, xml: string): Promise<ImportResult> {
  const course = await readLiveCourse(sourceId, user);
  if (!course) throw new Error("That course doesn't exist.");
  const kinds = new Map(extractText(course).map((u) => [u.id, u.kind]));
  const parsed = parseXliff(xml, (id) => kinds.get(id));
  if (parsed.original && parsed.original !== sourceId) throw new Error("This file was exported from a different course. Import it into that course.");
  if (!parsed.trgLang) throw new Error("The file doesn't say which language it's in (trgLang).");
  return applyTranslation(user, sourceId, parsed.trgLang, parsed.targets, parsed.sources);
}

/** Set a course's language (document and listing). */
export async function setCourseLocale(user: SessionUser, courseId: string, locale: string) {
  const l = tag(locale);
  if (!l) throw new Error(`"${locale}" isn't a language tag.`);
  const { setCourseFields } = await import("@courseforge/collab");
  await withLiveDoc(courseId, user, "system:locale", (d) => setCourseFields(d, { locale: l }), { write: true });
  await prisma.course.update({ where: { id: courseId }, data: { locale: l } });
  return l;
}
