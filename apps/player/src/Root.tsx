import type { PreparedThemes } from "@carmia/design";
import type { Course } from "@carmia/schema";
import { useEffect, useMemo, useRef, useState } from "react";
import { App } from "./App.tsx";
import { launchLanguage, nativeName } from "./languages.ts";
import { LanguageContext, type LanguageState } from "./Languages.tsx";
import type { Tracker } from "./lms/tracker.ts";

/**
 * The player's root. A single-language course renders the App as before; a multi-language package
 * also tracks the learner's language, shows the picker at first launch, and swaps the course edition
 * (labels, text direction and all) when the learner changes language. Progress lives in the tracker,
 * so it carries over: every edition has the same lessons and questions.
 */
export function PlayerRoot({ editions, themes, tracker }: { editions: Course[]; themes: PreparedThemes; tracker: Tracker }) {
  const options = useMemo(() => editions.map((c) => ({ locale: c.locale || "en", name: nativeName(c.locale || "en"), course: c })), [editions]);
  const [{ locale: first, ask }] = useState(() =>
    launchLanguage(
      options.map((o) => o.locale),
      { query: new URLSearchParams(location.search).get("lang"), saved: tracker.getState().lang, browser: navigator.languages?.length ? navigator.languages : [navigator.language] },
    ),
  );
  const [locale, setLocale] = useState(first);
  // A deck's presenter view (a second window) opens in the deck's language and follows it: it never asks.
  const presenting = editions[0]?.format === "deck" && location.hash.startsWith("#/presenter");
  const [picking, setPicking] = useState<LanguageState["picking"]>(ask && !presenting ? "launch" : null);
  const edition = options.find((o) => o.locale === locale) ?? options[0]!;
  // The tracker reports lesson titles in the learner's language.
  if (tracker.course !== edition.course) tracker.course = edition.course;
  const switched = useRef(false);

  useEffect(() => {
    document.title = edition.course.title;
    // A ?lang= link is a choice too: remember it with the progress.
    if (options.length > 1 && !ask && tracker.getState().lang !== edition.locale) tracker.setLanguage(edition.locale, edition.course);
    if (!switched.current) return;
    switched.current = false;
    // The course re-renders in the new language: put focus back on the language button (or the lesson).
    requestAnimationFrame(() => {
      const visible = (el: HTMLElement | null) => (el && el.offsetParent !== null ? el : null);
      const target = [...document.querySelectorAll<HTMLElement>("[data-cf-language]")].find((el) => visible(el)) ?? document.getElementById("main");
      target?.focus();
    });
  }, [edition, options.length, ask, tracker]);

  const state = useMemo<LanguageState | null>(
    () =>
      options.length < 2
        ? null
        : {
            options,
            current: edition.locale,
            picking,
            open: () => setPicking("menu"),
            done: () => tracker.getState().done,
            close() {
              // Closing the first-launch picker keeps the preselected language.
              if (picking === "launch") tracker.setLanguage(edition.locale, edition.course);
              setPicking(null);
            },
            choose(l: string) {
              const next = options.find((o) => o.locale === l);
              if (!next) return;
              tracker.setLanguage(next.locale, next.course);
              setPicking(null);
              if (next.locale !== edition.locale) {
                switched.current = true;
                setLocale(next.locale);
              }
            },
          },
    [options, edition, picking, tracker],
  );

  return (
    <LanguageContext.Provider value={state}>
      {/* A new language is a fresh render of the course (its own labels, direction and text); the route stays in the URL. */}
      <App key={edition.locale} course={edition.course} themes={themes} tracker={tracker} />
    </LanguageContext.Provider>
  );
}

