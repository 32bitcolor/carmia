"use client";

import Link from "next/link";
import type { Course } from "@carmia/schema";
import { Download, ExternalLink, Languages, Upload, X } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { setLocaleAction, translationsAction } from "@/app/courses/translation-actions";
import { glossariesAction } from "@/app/brand/glossaries/actions";
import { openLocales, PublishLanguages, type Translations } from "./PublishLanguages";
import { useDialog } from "../use-dialog";

/** Common course languages (any BCP 47 tag works; "Other" takes one). */
const LANGS = ["en", "en-GB", "fr", "fr-CA", "de", "es", "es-MX", "pt-BR", "pt-PT", "it", "nl", "sv", "da", "nb", "fi", "pl", "cs", "hu", "ro", "el", "tr", "ru", "uk", "ar", "he", "fa", "ur", "hi", "bn", "th", "vi", "id", "ms", "fil", "zh-Hans", "zh-Hant", "ja", "ko", "sw"];

type Info = Translations;
type ImportResult = { courseId: string; title: string; locale: string; created: boolean; translated: number; untranslated: number; changed: number; unknown: number; glossary?: { mismatches: number; examples: { unit: string; term: string; expected: string }[] } };

/** The course's language, its translations, and XLIFF export / import for translators. */
export function TranslationsDialog({ course, readOnly, onClose }: { course: Course; readOnly: boolean; onClose: () => void }) {
  const names = useMemo(() => new Intl.DisplayNames(["en"], { type: "language" }), []);
  const name = useCallback((l: string) => {
    try {
      return `${names.of(l) ?? l} (${l})`;
    } catch {
      return l;
    }
  }, [names]);
  const [info, setInfo] = useState<Info | null>(null);
  const [locale, setLocale] = useState(course.locale || "en");
  const [target, setTarget] = useState(() => (course.locale === "fr" ? "es" : "fr"));
  const [note, setNote] = useState<{ text: string; error?: boolean; link?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  // Publish together: every translation, unless the author unticks some.
  const [together, setTogether] = useState<string[] | null>(null);
  const chosen = together ?? openLocales(info);
  // Translation glossary: its terms go into the XLIFF file, and imports are checked against it.
  const [glossaries, setGlossaries] = useState<{ id: string; name: string; terms: number }[]>([]);
  const [glossary, setGlossary] = useState("");
  useEffect(() => {
    void glossariesAction().then((r) => {
      if (!r.ok || !r.data) return;
      setGlossaries(r.data.map((g) => ({ id: g.id, name: g.name, terms: g.entries.length })));
      if (r.data.length === 1) setGlossary(r.data[0]!.id);
    });
  }, []);
  const gq = glossary ? `&glossary=${encodeURIComponent(glossary)}` : "";

  const reload = useCallback(async () => {
    const r = await translationsAction(course.id);
    if (r.ok) setInfo(r.data!);
  }, [course.id]);
  useEffect(() => void reload(), [reload]);
  const box = useDialog(onClose);

  async function changeLocale(l: string) {
    setLocale(l);
    const r = await setLocaleAction(course.id, l);
    setNote(r.ok ? { text: `Course language set to ${name(r.data!)}.` } : { text: r.error, error: true });
  }

  async function importFile(f: File) {
    setBusy(true);
    setNote(null);
    const res = await fetch(`/api/courses/${course.id}/xliff${gq.replace("&", "?")}`, { method: "POST", body: await f.text(), headers: { "content-type": "application/xliff+xml" } });
    const r = (await res.json()) as ImportResult & { error?: string };
    setBusy(false);
    if (file.current) file.current.value = "";
    if (!res.ok) return setNote({ text: r.error ?? "Import failed.", error: true });
    const parts = [`${r.created ? "Created" : "Updated"} the ${name(r.locale)} translation: ${r.translated} texts translated`];
    if (r.untranslated) parts.push(`${r.untranslated} still in the course's language`);
    if (r.changed) parts.push(`${r.changed} changed in the course since the file was exported (check them)`);
    if (r.glossary?.mismatches) {
      const ex = r.glossary.examples.slice(0, 3).map((m) => `"${m.term}" → "${m.expected}"`).join(", ");
      parts.push(`${r.glossary.mismatches} place${r.glossary.mismatches === 1 ? " doesn't" : "s don't"} use the glossary's terms (${ex}${r.glossary.mismatches > 3 ? ", …" : ""})`);
    } else if (r.glossary) parts.push("every glossary term is used");
    setNote({ text: parts.join("; ") + ".", link: `/courses/${r.courseId}` });
    await reload();
  }

  const label = "mb-1.5 block text-[13px] font-semibold text-ink-2";
  const isTranslation = info?.isTranslation;
  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tr-title"
        initial={{ y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="max-h-[90vh] w-[min(620px,100%)] overflow-y-auto rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 id="tr-title" className="flex items-center gap-2 text-[15px] font-semibold">
            <Languages size={17} aria-hidden /> Language and translations
          </h2>
          <button aria-label="Close" className="btn-ghost h-8 px-2" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <div className="space-y-6 p-5">
          <div>
            <label className={label} htmlFor="tr-locale">
              Course language
            </label>
            <select id="tr-locale" className="field h-9" value={LANGS.includes(locale) ? locale : "other"} disabled={readOnly} onChange={(e) => e.target.value !== "other" && changeLocale(e.target.value)}>
              {LANGS.map((l) => (
                <option key={l} value={l}>
                  {name(l)}
                </option>
              ))}
              {!LANGS.includes(locale) && <option value="other">{name(locale)}</option>}
            </select>
            <p className="mt-1 text-xs text-ink-3">Sets the language screen readers use, number formats, and right-to-left layout for Arabic, Hebrew, Persian and Urdu. The player's own buttons and messages are translated with the course.</p>
          </div>

          {isTranslation && info?.source && (
            <p className="rounded-xl border border-line bg-canvas p-3 text-[13px] text-ink-2">
              This course is the {name(locale)} translation of{" "}
              {info.source.hidden ? (
                "a course you can't open"
              ) : (
                <a className="font-semibold text-accent underline" href={`/courses/${info.source.id}`}>
                  {info.source.title}
                </a>
              )}
              . To update it, export from that course and import the translated file there. Edits made here are replaced by the next import.
            </p>
          )}

          {!isTranslation && (
            <>
              <section aria-labelledby="tr-list">
                <h3 id="tr-list" className={label}>
                  Translations
                </h3>
                {!info ? (
                  <p className="text-xs text-ink-3">Loading…</p>
                ) : info.translations.length === 0 ? (
                  <p className="text-xs text-ink-3">None yet. Export a file for your translators below, then import what they send back. Each translation becomes its own course, linked to this one.</p>
                ) : (
                  <ul className="divide-y divide-line rounded-xl border border-line">
                    {info.translations.map((t) => (
                      <li key={t.locale} className="flex items-center gap-3 px-3 py-2.5">
                        <div className="min-w-0 flex-1">
                          {t.hidden ? (
                            <p className="text-[13px] text-ink-2">You can't open this one. Ask its owner for access.</p>
                          ) : (
                            <p className="truncate text-[13px] font-semibold" lang={t.locale}>
                              {t.title}
                            </p>
                          )}
                          <p className="text-xs text-ink-3">
                            {name(t.locale)} · updated {new Date(t.updatedAt).toLocaleString()}
                          </p>
                        </div>
                        {!t.hidden && (
                          <a className="btn-ghost h-8 px-2 text-[12.5px]" href={`/courses/${t.id}`}>
                            <ExternalLink size={14} aria-hidden /> Open
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {info && info.translations.length > 0 && (
                <section aria-labelledby="tr-together" className="space-y-2 rounded-xl border border-line p-4">
                  <h3 id="tr-together" className="text-[14px] font-semibold">
                    Publish every language together
                  </h3>
                  <p className="text-xs text-ink-2">One website, LMS package, share link or LMS link can hold this course and its translations. The LMS sees one course.</p>
                  <PublishLanguages courseLocale={locale} value={chosen} onChange={setTogether} translations={info} />
                  <div className="flex flex-wrap items-center gap-2">
                    <a className="btn-ghost h-9 border border-line px-3" href={`/api/courses/${course.id}/export?format=web${chosen.length ? `&languages=${encodeURIComponent(chosen.join(","))}` : ""}`} download>
                      <Download size={15} aria-hidden /> Download website (.zip)
                    </a>
                    <span className="text-xs text-ink-3">For an LMS package, live package, share link or LMS link, choose the languages in that dialog (Export menu).</span>
                  </div>
                </section>
              )}

              <section aria-labelledby="tr-export" className="space-y-2">
                <h3 id="tr-export" className={label}>
                  Export for translation (XLIFF 2.0)
                </h3>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[220px] flex-1">
                    <label className="mb-1 block text-xs text-ink-2" htmlFor="tr-target">
                      Translate into
                    </label>
                    <select id="tr-target" className="field h-9" value={target} onChange={(e) => setTarget(e.target.value)}>
                      {LANGS.filter((l) => l !== locale).map((l) => (
                        <option key={l} value={l}>
                          {name(l)}
                        </option>
                      ))}
                    </select>
                  </div>
                  {glossaries.length > 0 && (
                    <div className="min-w-[180px]">
                      <label className="mb-1 block text-xs text-ink-2" htmlFor="tr-glossary">
                        Glossary
                      </label>
                      <select id="tr-glossary" className="field h-9" value={glossary} onChange={(e) => setGlossary(e.target.value)}>
                        <option value="">None</option>
                        {glossaries.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({g.terms} terms)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <a className="btn-ghost h-9 border border-line px-3" href={`/api/courses/${course.id}/xliff?lang=${encodeURIComponent(target)}${gq}`} download>
                    <Download size={15} aria-hidden /> Download XLIFF
                  </a>
                </div>
                <p className="text-xs text-ink-3">Works with Trados, memoQ, Phrase, Crowdin, Weblate and other translation tools. Formatting and links travel as protected tags. If a translation already exists, its text is filled in. With a glossary, each text carries the approved terms it uses, and the imported file is checked against them.{" "}
                  <Link href="/brand/glossaries" className="underline underline-offset-2">
                    Manage glossaries
                  </Link>
                </p>
              </section>

              <section aria-labelledby="tr-import" className="space-y-2">
                <h3 id="tr-import" className={label}>
                  Import a translation
                </h3>
                <input ref={file} id="tr-file" type="file" accept=".xlf,.xliff,.xml" className="sr-only" disabled={readOnly || busy} onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
                <label htmlFor="tr-file" className={`btn-primary inline-flex h-9 cursor-pointer ${readOnly || busy ? "pointer-events-none opacity-50" : ""}`}>
                  <Upload size={15} aria-hidden /> {busy ? "Importing…" : "Choose translated file…"}
                </label>
                <p className="text-xs text-ink-3">Creates the translation, or updates it from this course's current content. Text without a translation stays in the course's language.</p>
              </section>
            </>
          )}

          <p role="status" className={`min-h-4 text-[13px] ${note?.error ? "text-red-700" : "text-ink-2"}`}>
            {note?.text}{" "}
            {note?.link && (
              <a className="font-semibold text-accent underline" href={note.link}>
                Open the translation
              </a>
            )}
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}
