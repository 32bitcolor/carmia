import "@carmia/schema/labels/print";
import { LabelsProvider, LessonBlocks, PrintContext, RuntimeProvider, Said, sanitize } from "@carmia/blocks";
import { makeT } from "@carmia/schema/labels";
import type { PreparedThemes } from "@carmia/design";
import { MotionProvider } from "@carmia/motion";
import type { Course } from "@carmia/schema";
import { useEffect, useState, type ComponentProps, Fragment } from "react";
import { lessonNumber } from "./counting.ts";
import { SlideBox, SlideContent, deckSlides } from "./Deck.tsx";

type PrintModule = typeof import("@carmia/blocks/print");

/**
 * The whole course on paper (PDF export): a cover page, then every lesson with
 * interactions expanded and quizzes listed. Always light mode; nothing animates.
 * Sets body[data-print-ready] once fonts and images have loaded.
 */
export function PrintCourse({ course, themes }: { course: Course; themes: PreparedThemes }) {
  const t = makeT(course.labels, course.locale);
  const [mod, setMod] = useState<PrintModule | null>(null);
  useEffect(() => {
    void import("@carmia/blocks/print").then(setMod);
  }, []);
  useEffect(() => {
    if (!mod) return;
    let live = true;
    void (async () => {
      await new Promise((r) => setTimeout(r, 300)); // lazy block chunks render
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => ((img.onload = r), (img.onerror = r))))));
      if (live) document.body.dataset.printReady = "true";
    })();
    return () => {
      live = false;
    };
  }, [mod, course]);
  const theme = themes.light;
  const c = course.cover;
  if (!mod) return null;
  return (
    <LabelsProvider labels={course.labels} locale={course.locale} phrases={course.phrases}>
    <MotionProvider tokens={theme.motion} still>
      <RuntimeProvider courseId={course.id} banks={course.banks} glossary={course.glossary} footnotes={course.footnotes}>
        <PrintContext.Provider value={mod.PRINT_COMPONENTS as ComponentProps<typeof PrintContext.Provider>["value"]}>
          <style>{theme.css}</style>
          {course.format === "deck" ? (
            // A Training Deck prints one slide per page, at the slide's own size (16:9).
            <div className="cf-theme cf-print cf-deck-print" data-mode="light" data-surface="page">
              <style>{"@page { size: 1280px 720px; margin: 0; } html, body { background: none; }"}</style>
              {deckSlides(course).map((s, n) => (
                <SlideBox key={s.key} fit number={n + 1}>
                  <SlideContent course={course} slide={s} print={s.kind === "quiz" ? <mod.PrintQuiz lesson={s.lesson} /> : undefined} />
                </SlideBox>
              ))}
            </div>
          ) : (
          <div className="cf-theme cf-print" data-mode="light" data-surface="page">
            <section className="cf-print__cover">
              {c.logo && <img className="cf-print__logo" src={c.logo.src} alt={c.logo.alt} />}
              {c.eyebrow && <p className="cf-cover__eyebrow"><Said text={c.eyebrow} /></p>}
              <h1 className="cf-print__title"><Said text={course.title} /></h1>
              {course.description && <div className="cf-cover__desc" dangerouslySetInnerHTML={{ __html: sanitize(course.description) }} />}
              {c.image && <img className="cf-print__hero" src={c.image.src} alt={c.image.alt} />}
              <ol className="cf-print__toc">
                {course.lessons.map((l, i) => (
                  <Fragment key={l.id}>
                    {l.section && <li className="cf-print__toc-section">{l.section}</li>}
                    <li>
                      <span>{l.type === "quiz" ? t("quiz") : t("lessonNumber", { n: lessonNumber(course, l.id)?.n ?? i + 1 })}</span> <Said text={l.title} />
                    </li>
                  </Fragment>
                ))}
              </ol>
            </section>
            {course.lessons.map((l) => (
              <article key={l.id} className="cf-print__lesson" data-section-start={l.section ? "" : undefined}>
                {l.section && <p className="cf-print__section">{l.section}</p>}
                <header className="cf-lesson-header" data-surface="page">
                  <div className="cf-lesson-header__inner">
                    <p className="cf-lesson-header__eyebrow">
                      {(() => {
                        const num = lessonNumber(course, l.id);
                        return l.type === "quiz" ? (num ? `${t("quiz")} · ${t("of", num)}` : t("quiz")) : num ? t("lessonOf", num) : "";
                      })()}
                    </p>
                    <h2 className="cf-lesson-header__title"><Said text={l.title} /></h2>
                    {l.description && <div className="cf-lesson-header__lead" dangerouslySetInnerHTML={{ __html: sanitize(l.description) }} />}
                  </div>
                </header>
                <LessonBlocks blocks={l.blocks} lessonId={l.id} />
                {l.type === "quiz" && <mod.PrintQuiz lesson={l} />}
              </article>
            ))}
          </div>
          )}
        </PrintContext.Provider>
      </RuntimeProvider>
    </MotionProvider>
    </LabelsProvider>
  );
}
