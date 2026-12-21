import type { Course } from "@carmia/schema";

/*
 * Multi-language packages: one package (LMS, website or share link) holds the course in several languages.
 * Every language is built from the original course's structure, so lesson and question ids are the same in
 * all of them and progress carries over when a learner switches. These helpers are plain functions (no React)
 * so they can be tested and so the single-language player pays for nothing but this module.
 */

/** One language in a package, as the published course data carries it. */
export interface LanguageEdition {
  locale: string;
  course: Course;
}

/** Choose the package language that best matches the learner's preferences, in their order: the exact tag, else the same base language. */
export function pickLanguage(available: readonly string[], preferred: readonly (string | null | undefined)[]): string | undefined {
  const lower = available.map((a) => a.toLowerCase());
  for (const raw of preferred) {
    if (!raw) continue;
    const p = raw.toLowerCase();
    const base = p.split("-")[0];
    // fr-FR: French exactly as asked, else plain French, else any French (fr-CA).
    const j = [lower.indexOf(p), lower.indexOf(base!), lower.findIndex((a) => a.split("-")[0] === base)].find((x) => x >= 0) ?? -1;
    if (j >= 0) return available[j];
  }
  return undefined;
}

/** A language's own name for itself ("Français", "日本語", "العربية"), falling back to the tag. */
export function nativeName(locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: "language" }).of(locale);
    if (name && name.toLowerCase() !== locale.toLowerCase()) return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  } catch {
    /* an unusual tag: show it as written */
  }
  return locale;
}

/**
 * The language a launch opens in, and whether to ask the learner first. A `?lang=` link wins, then the
 * language saved with the learner's progress; otherwise the learner is asked, with the browser's language
 * (or the original's) preselected.
 */
export function launchLanguage(locales: readonly string[], opts: { query?: string | null; saved?: string; browser: readonly string[] }): { locale: string; ask: boolean } {
  const exact = (l?: string | null) => (l ? locales.find((x) => x.toLowerCase() === l.toLowerCase()) : undefined);
  if (locales.length < 2) return { locale: locales[0] ?? "en", ask: false };
  const chosen = exact(opts.query) ?? (opts.query ? pickLanguage(locales, [opts.query]) : undefined) ?? exact(opts.saved);
  if (chosen) return { locale: chosen, ask: false };
  return { locale: pickLanguage(locales, opts.browser) ?? locales[0]!, ask: true };
}

/** Lessons the learner finished that the other language doesn't have (empty when, as built, both share one structure). */
export function progressNotIn(course: Course, done: readonly string[]): string[] {
  const ids = new Set(course.lessons.map((l) => l.id));
  return done.filter((id) => !ids.has(id));
}
