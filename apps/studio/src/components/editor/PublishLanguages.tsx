"use client";

import { Globe, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { translationsAction } from "@/app/courses/translation-actions";

/*
 * Multi-language publishing in the publish dialogs (LMS package, live package, share link, LMS link, website):
 * which of the course's translations go into the same package. Learners choose their language at launch.
 */

export type Translations = NonNullable<Extract<Awaited<ReturnType<typeof translationsAction>>, { ok: true }>["data"]>;

/** The languages this person can publish: publishing reads each translation as them. */
export const openLocales = (t: Translations | null) => t?.translations.filter((x) => !x.hidden).map((x) => x.locale) ?? [];

/** "French (fr)": the language's English name, with its tag. */
export function languageName(locale: string) {
  try {
    const name = new Intl.DisplayNames(["en"], { type: "language" }).of(locale);
    if (name && name !== locale) return `${name} (${locale})`;
  } catch {
    /* an unusual tag */
  }
  return locale;
}

/** The languages a published package holds, for its list row: "English, French and German". */
function languagesSummary(sourceLocale: string, languages: readonly string[]) {
  const names = [sourceLocale, ...languages].map((l) => languageName(l).replace(/ \(.*\)$/, ""));
  return new Intl.ListFormat("en", { type: "conjunction" }).format(names);
}

/** The course's translations (loaded once per dialog); null while loading. */
export function useTranslations(courseId: string) {
  const [data, setData] = useState<Translations | null>(null);
  useEffect(() => {
    let live = true;
    void translationsAction(courseId).then((r) => live && setData(r.ok && r.data ? r.data : { isTranslation: false, source: null, translations: [] }));
    return () => {
      live = false;
    };
  }, [courseId]);
  return data;
}

/**
 * Checkboxes for the translations to publish with the course. Renders nothing when the course has none; on a
 * translation, a pointer to the original (languages are published together from there).
 */
export function PublishLanguages({ courseLocale, value, onChange, disabled, translations }: { courseLocale: string; value: string[]; onChange: (v: string[]) => void; disabled?: boolean; translations: Translations | null }) {
  const id = useId();
  if (!translations) return null;
  if (translations.isTranslation)
    return (
      <p className="rounded-lg bg-canvas px-3 py-2 text-[12.5px] text-ink-2">
        <Globe size={13} className="me-1 inline align-[-2px]" aria-hidden />
        This is a translation. To publish every language in one package, publish from the original
        {translations.source && !translations.source.hidden && (
          <>
            {" "}
            <Link className="font-semibold text-accent hover:underline" href={`/courses/${translations.source.id}`}>
              {translations.source.title}
            </Link>
          </>
        )}
        .
      </p>
    );
  if (!translations.translations.length) return null;
  const all = translations.translations.map((t) => t.locale);
  const toggle = (l: string, on: boolean) => onChange(on ? all.filter((x) => x === l || value.includes(x)) : value.filter((x) => x !== l));
  return (
    <fieldset disabled={disabled} aria-describedby={`${id}-help`}>
      <legend className="mb-1.5 block text-[13px] font-semibold text-ink-2">Languages</legend>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        <label className="flex items-start gap-2 text-[13px] text-ink-2">
          <input type="checkbox" className="mt-0.5" checked disabled aria-describedby={`${id}-orig`} />
          <span>
            {languageName(courseLocale)}
            <span id={`${id}-orig`} className="block text-xs text-ink-3">
              This course (always included)
            </span>
          </span>
        </label>
        {translations.translations.map((t) => (
          <label key={t.locale} className="flex items-start gap-2 text-[13px] text-ink-2">
            <input type="checkbox" className="mt-0.5" disabled={t.hidden && !value.includes(t.locale)} checked={value.includes(t.locale)} onChange={(e) => toggle(t.locale, e.target.checked)} />
            <span className="min-w-0">
              {languageName(t.locale)}
              {t.hidden ? (
                <span className="block text-xs text-ink-3">You can't open this translation, so you can't publish it</span>
              ) : (
                <span className="block truncate text-xs text-ink-3" lang={t.locale} dir="auto">
                  {t.title}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
      <p id={`${id}-help`} className="mt-1.5 text-xs text-ink-3">
        {value.length
          ? "One package for every language chosen: learners pick theirs when they open the course and can switch from the menu, keeping their progress. Each translation is published from its current text on this course's structure."
          : "Add translations to publish them in the same package. Learners then pick their language when they open the course."}
      </p>
    </fieldset>
  );
}

/** A published package's languages, with a way to change them and publish (live packages, share links, LMS links). */
export function PackageLanguages({ courseLocale, languages, translations, busy, onPublish }: { courseLocale: string; languages: string[]; translations: Translations | null; busy: boolean; onPublish: (languages: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(languages);
  const has = !!translations && !translations.isTranslation && translations.translations.length > 0;
  if (!has && !languages.length) return null;
  return (
    <div className="text-[12.5px] text-ink-2">
      <span>
        <Globe size={12} className="me-1 inline align-[-1px]" aria-hidden />
        {languagesSummary(courseLocale, languages)}
      </span>
      {has && (
        <button type="button" className="ms-2 font-semibold text-accent hover:underline" aria-expanded={open} onClick={() => (setValue(languages), setOpen((o) => !o))}>
          Change languages
        </button>
      )}
      {open && translations && (
        <div className="mt-2 space-y-2 rounded-lg border border-line p-3">
          <PublishLanguages courseLocale={courseLocale} value={value} onChange={setValue} translations={translations} />
          <button type="button" className="btn-primary h-8 px-3 text-[12.5px]" disabled={busy} onClick={() => (onPublish(value), setOpen(false))}>
            <Upload size={13} /> Publish with these languages
          </button>
        </div>
      )}
    </div>
  );
}
