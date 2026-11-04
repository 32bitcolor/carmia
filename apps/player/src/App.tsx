import { LabelsProvider, LessonBlocks, Rich, RuntimeProvider, useT } from "@courseforge/blocks";
import { textDirection } from "@courseforge/schema/labels";
import type { QuizAttempt } from "@courseforge/blocks/quiz";
import type { PreparedTheme, PreparedThemes } from "@courseforge/design";
import { MotionProvider, motion, useMotionTokens } from "@courseforge/motion";
import type { Course, Lesson } from "@courseforge/schema";
import { ArrowLeft, ArrowRight, BookOpen, Check, Clock, LogOut, Menu, Moon, PanelLeft, Sun, X } from "lucide-react";
import { useScroll, useSpring } from "motion/react";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, Fragment } from "react";
import type { Tracker } from "./lms/tracker.ts";
import { flushSync } from "react-dom";
// The review toolbar recomputes themes, so it (and the theme engine) loads only with ?review.
// Quizzes load with the first quiz lesson.
const QuizView = lazy(() => import("@courseforge/blocks/quiz").then((m) => ({ default: m.QuizView })));
const ReviewToolbar = lazy(() => import("./ReviewToolbar.tsx").then((m) => ({ default: m.ReviewToolbar })));

/* ------------------------------------------------------------- state hooks */

function usePersisted<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* storage unavailable */
    }
  }, [key, v]);
  return [v, setV] as const;
}

type Route = { view: "cover" } | { view: "lesson"; id: string } | { view: "glossary" };

/** Button blocks can jump to a lesson; the player follows the hash route. */
const goToLesson = (id: string) => {
  location.hash = `#/lesson/${id}`;
  window.scrollTo({ top: 0 });
};

function parseHash(course: Course): Route {
  const m = location.hash.match(/^#\/lesson\/(.+)$/);
  if (m && course.lessons.some((l) => l.id === m[1])) return { view: "lesson", id: m[1]! };
  if (location.hash === "#/glossary" && course.glossary.length) return { view: "glossary" };
  return { view: "cover" };
}

/** Navigate with a View Transition where supported (and motion allowed). */
function transition(update: () => void, reduced: boolean) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (!reduced && doc.startViewTransition) doc.startViewTransition(() => flushSync(update));
  else update();
}

/* --------------------------------------------------------------------- app */

export function App({ course, themes, tracker }: { course: Course; themes: PreparedThemes; tracker: Tracker }) {
  const review = new URLSearchParams(location.search).has("review");
  const [override, setOverride] = useState<PreparedTheme | null>(null);
  const [learnerDark, setLearnerDark] = usePersisted<boolean | null>(`cf:${course.id}:dark`, null);
  const [reduceMotion, setReduceMotion] = usePersisted(`cf:${course.id}:reduce`, false);

  const mode = learnerDark === null ? themes.initial : learnerDark ? "dark" : "light";
  const theme = override ?? themes[mode];
  const lessonIds = useMemo(() => course.lessons.map((l) => l.id), [course]);

  // The course's language: screen readers, hyphenation, and right-to-left layout for Arabic, Hebrew…
  useEffect(() => {
    document.documentElement.lang = course.locale || "en";
    document.documentElement.dir = textDirection(course.locale);
  }, [course.locale]);

  return (
    <LabelsProvider labels={course.labels} locale={course.locale}>
    <MotionProvider tokens={theme.motion} learnerReduce={reduceMotion}>
      <RuntimeProvider courseId={course.id} goToLesson={goToLesson} lessonIds={lessonIds} banks={course.banks} glossary={course.glossary} footnotes={course.footnotes} track={tracker.track}>
        <style>{theme.css}</style>
        <div className="cf-theme cf-app" data-mode={theme.mode} data-surface="page">
          <Player
            course={course}
            tracker={tracker}
            dark={theme.mode === "dark"}
            onToggleDark={() => setLearnerDark(theme.mode !== "dark")}
            reduceMotion={reduceMotion}
            onToggleReduce={() => setReduceMotion((v) => !v)}
          />
        </div>
        {review && (
          <Suspense fallback={null}>
            <ReviewToolbar base={course.theme} mode={mode} onTheme={setOverride} />
          </Suspense>
        )}
      </RuntimeProvider>
    </MotionProvider>
    </LabelsProvider>
  );
}

interface PlayerProps {
  course: Course;
  tracker: Tracker;
  dark: boolean;
  onToggleDark: () => void;
  reduceMotion: boolean;
  onToggleReduce: () => void;
}

function Player({ course, tracker, dark, onToggleDark, reduceMotion, onToggleReduce }: PlayerProps) {
  const t = useT();
  const [route, setRoute] = useState<Route>(() => parseHash(course));
  const progress = useSyncExternalStore(tracker.subscribe, tracker.getState);
  const { done, quizzes } = progress;
  const exitable = tracker.inLms && course.tracking.exitButton;
  const [navOpen, setNavOpen] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const { reduced } = useMotionTokens();

  useEffect(() => {
    const on = () => setRoute(parseHash(course));
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, [course]);

  const go = useCallback(
    (r: Route) => {
      transition(() => {
        setRoute(r);
        setDrawer(false);
        history.pushState(null, "", r.view === "cover" ? "#/" : r.view === "glossary" ? "#/glossary" : `#/lesson/${r.id}`);
        window.scrollTo({ top: 0 });
      }, reduced);
    },
    [reduced],
  );

  const markDone = useCallback((id: string) => tracker.markDone(id), [tracker]);
  // The resume point follows the learner.
  useEffect(() => {
    if (route.view === "lesson") tracker.setLocation(route.id);
  }, [route, tracker]);
  const lessonIndex = route.view === "lesson" ? course.lessons.findIndex((l) => l.id === route.id) : -1;
  const lesson = course.lessons[lessonIndex];
  const resumeAt = course.lessons.find((l) => l.id === progress.location && !done.includes(l.id));
  const firstIncomplete = resumeAt ?? course.lessons.find((l) => !done.includes(l.id)) ?? course.lessons[0]!;

  const glossary = route.view === "glossary";
  if (route.view === "cover" || (!lesson && !glossary)) {
    return <Cover course={course} done={done} onStart={() => go({ view: "lesson", id: firstIncomplete.id })} learnerName={tracker.launch.learnerName} onExit={exitable ? () => tracker.exit() : undefined} notice={tracker.launch.ended ? t("sessionEnded") : !tracker.recording ? t("reviewMode") : undefined} />;
  }

  const nav = course.navigation.type !== "none";
  return (
    <div className="cf-shell" data-nav={nav && navOpen ? "open" : "closed"}>
      {/* Skip link (by script: the player routes on the URL hash). */}
      <a
        href="#main"
        className="cf-skip"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        {t("skipToLesson")}
      </a>
      {nav && (
        <>
          <header className="cf-topbar" data-surface="page">
            <button className="cf-iconbtn" onClick={() => setDrawer(true)} aria-label={t("openMenu")}>
              <Menu size="1.2em" />
            </button>
            <span className="cf-topbar__title">{course.title}</span>
            {exitable && (
              <button className="cf-iconbtn cf-topbar__exit" onClick={() => tracker.exit()} aria-label={t("exitCourse")} title={t("exitCourse")}>
                <LogOut size="1.1em" />
              </button>
            )}
          </header>
          <Sidebar
            course={course}
            activeId={glossary ? "glossary" : lesson!.id}
            done={done}
            open={drawer}
            onClose={() => setDrawer(false)}
            onCollapse={() => setNavOpen(false)}
            onSelect={(id) => go({ view: "lesson", id })}
            onCover={() => go({ view: "cover" })}
            onGlossary={course.glossary.length ? () => go({ view: "glossary" }) : undefined}
            dark={dark}
            onToggleDark={onToggleDark}
            reduceMotion={reduceMotion}
            onToggleReduce={onToggleReduce}
            onExit={exitable ? () => tracker.exit() : undefined}
          />
          {!navOpen && (
            <button className="cf-iconbtn cf-navreopen" onClick={() => setNavOpen(true)} aria-label={t("showMenu")}>
              <PanelLeft size="1.15em" />
            </button>
          )}
        </>
      )}
      <main className="cf-main" id="main" tabIndex={-1}>
        {glossary || !lesson ? (
          <GlossaryView course={course} />
        ) : (
        <LessonView
          key={lesson.id}
          course={course}
          lesson={lesson}
          index={lessonIndex}
          onDone={() => markDone(lesson.id)}
          notice={!tracker.recording ? t("reviewMode") : undefined}
          attempts={quizzes[lesson.id] ?? []}
          onAttempt={(a) => {
            tracker.addAttempt(lesson.id, a);
            if (a.passed || !lesson.quiz?.requirePass) markDone(lesson.id);
            // A passed pre-test completes the lessons it covers.
            if (a.passed) for (const id of lesson.quiz?.skipLessons ?? []) if (course.lessons.some((l) => l.id === id)) markDone(id);
          }}
          onNext={() => {
            const next = course.lessons[lessonIndex + 1];
            go(next ? { view: "lesson", id: next.id } : { view: "cover" });
          }}
          onPrev={lessonIndex > 0 ? () => go({ view: "lesson", id: course.lessons[lessonIndex - 1]!.id }) : undefined}
        />
        )}
      </main>
    </div>
  );
}

/* ---------------------------------------------------------------- glossary */

function GlossaryView({ course }: { course: Course }) {
  const t = useT();
  const terms = [...course.glossary].sort((a, b) => a.term.localeCompare(b.term, course.locale));
  return (
    <article className="cf-lesson cf-glossary">
      <header className="cf-lesson-header" data-surface="page">
        <div className="cf-lesson-header__inner">
          <h1 className="cf-lesson-header__title">{t("glossary")}</h1>
        </div>
      </header>
      <section className="cf-block" data-surface="page" style={{ "--cf-pt": "var(--cf-pad-S)", "--cf-pb": "var(--cf-pad-XL)" } as React.CSSProperties}>
        <dl className="cf-block__inner cf-glossary__list">
          {terms.map((term) => (
            <div key={term.id} className="cf-glossary__entry" id={`cf-term-${term.id}`}>
              <dt>{term.term}</dt>
              <dd>
                <Rich html={term.definition} className="cf-prose" />
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </article>
  );
}

/* ------------------------------------------------------------------- cover */

function Cover({ course, done, onStart, learnerName, onExit, notice }: { course: Course; done: string[]; onStart: () => void; learnerName?: string; onExit?: () => void; notice?: string }) {
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const c = course.cover;
  const started = done.length > 0;
  const complete = done.length === course.lessons.length;
  const enter = (i: number) => ({
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: tokens.distance },
    animate: { opacity: 1, y: 0 },
    transition: { duration: tokens.durationBase * 1.2, ease: tokens.ease, delay: 0.1 + i * tokens.stagger * 1.6 },
  });
  return (
    <div className="cf-cover" data-layout={c.layout} data-surface={c.layout === "minimal" ? "brand" : undefined}>
      {c.image && (
        <motion.div
          className="cf-cover__media"
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.08 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: tokens.durationBase * 2.4, ease: [0.16, 1, 0.3, 1] }}
        >
          <img src={c.image.src} alt={c.image.alt} style={{ objectPosition: `${c.image.focal.x * 100}% ${c.image.focal.y * 100}%` }} />
          {c.image.credit && <span className="cf-credit">{c.image.credit}</span>}
        </motion.div>
      )}
      <div className="cf-cover__panel">
        <div className="cf-cover__content">
          {c.eyebrow && (
            <motion.p className="cf-cover__eyebrow" {...enter(0)}>
              {c.eyebrow}
            </motion.p>
          )}
          <motion.h1 className="cf-cover__title" {...enter(1)}>
            {course.title}
          </motion.h1>
          {course.description && (
            <motion.div className="cf-cover__desc" {...enter(2)} dangerouslySetInnerHTML={{ __html: course.description }} />
          )}
          <motion.div className="cf-cover__meta" {...enter(3)}>
            {c.showLessonCount && <span>{t("lessonCount", { n: course.lessons.length })}</span>}
            {c.estimatedMinutes && (
              <span>
                <Clock size="1em" aria-hidden /> {t("minutes", { n: c.estimatedMinutes })}
              </span>
            )}
            {started && (
              <span>
                <Check size="1em" aria-hidden /> {t("percentComplete", { n: Math.round((done.length / course.lessons.length) * 100) })}
              </span>
            )}
          </motion.div>
          <motion.div {...enter(4)} className="cf-cover__actions">
            {learnerName && started && <p className="cf-cover__welcome">{t("welcomeBack", { name: learnerName.split(" ")[0]! })}</p>}
            <button className="cf-btn cf-btn--start" onClick={onStart}>
              {complete ? t("reviewCourse") : started ? t("resumeCourse") : t("startCourse")}
              <ArrowRight size="1.1em" aria-hidden className="cf-btn__arrow" />
            </button>
            {onExit && (
              <button className="cf-btn cf-btn--ghost cf-exit" onClick={onExit}>
                <LogOut size="1em" aria-hidden /> {t("exitCourse")}
              </button>
            )}
            {notice && <p className="cf-cover__notice">{notice}</p>}
          </motion.div>
          <motion.ol className="cf-cover__outline" {...enter(5)}>
            {course.lessons.map((l, i) => (
              <Fragment key={l.id}>
                {l.section && <li className="cf-cover__section">{l.section}</li>}
                <li data-done={done.includes(l.id) || undefined}>
                  <span className="cf-cover__num">{done.includes(l.id) ? <Check size="0.9em" strokeWidth={3} /> : i + 1}</span>
                  {l.title}
                </li>
              </Fragment>
            ))}
          </motion.ol>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- sidebar */

function Ring({ value }: { value: number }) {
  const r = 9;
  const c = 2 * Math.PI * r;
  return (
    <svg className="cf-ring" viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r={r} className="cf-ring__track" />
      <motion.circle
        cx="12"
        cy="12"
        r={r}
        className="cf-ring__fill"
        strokeDasharray={c}
        initial={false}
        animate={{ strokeDashoffset: c * (1 - value) }}
        transition={{ type: "spring", stiffness: 120, damping: 20 }}
      />
    </svg>
  );
}

interface SidebarProps {
  course: Course;
  activeId: string;
  done: string[];
  open: boolean;
  onClose: () => void;
  onCollapse: () => void;
  onSelect: (id: string) => void;
  onCover: () => void;
  onGlossary?: () => void;
  dark: boolean;
  onToggleDark: () => void;
  reduceMotion: boolean;
  onToggleReduce: () => void;
  onExit?: () => void;
}

function Sidebar(p: SidebarProps) {
  const t = useT();
  const { course, activeId, done } = p;
  const pct = done.length / course.lessons.length;
  const firstLocked = course.navigation.restricted ? course.lessons.findIndex((l) => !done.includes(l.id)) + 1 : Infinity;
  return (
    <>
      <div className="cf-scrim" data-open={p.open || undefined} onClick={p.onClose} aria-hidden />
      <nav className="cf-sidebar" data-open={p.open || undefined} aria-label={t("courseMenu")} data-surface="subtle">
        <div className="cf-sidebar__head">
          <button className="cf-sidebar__course" onClick={p.onCover}>
            <ArrowLeft size="0.95em" aria-hidden />
            <span>{course.title}</span>
          </button>
          <button className="cf-iconbtn cf-sidebar__collapse" onClick={p.onCollapse} aria-label={t("hideMenu")}>
            <PanelLeft size="1.1em" />
          </button>
          <button className="cf-iconbtn cf-sidebar__close" onClick={p.onClose} aria-label={t("closeMenu")}>
            <X size="1.1em" />
          </button>
        </div>
        <div className="cf-progress" aria-label={t("percentComplete", { n: Math.round(pct * 100) })}>
          <div className="cf-progress__bar">
            <motion.span initial={false} animate={{ scaleX: pct }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
          </div>
          <span>{t("percentComplete", { n: Math.round(pct * 100) })}</span>
        </div>
        <ol className="cf-lessons">
          {course.lessons.map((l, i) => {
            const locked = i >= firstLocked;
            const active = l.id === activeId;
            return (
              <Fragment key={l.id}>
              {l.section && (
                <li className="cf-lessons__section">
                  <span>{l.section}</span>
                </li>
              )}
              <li data-done={done.includes(l.id) || undefined}>
                <button
                  className="cf-lesson-link"
                  aria-current={active ? "page" : undefined}
                  disabled={locked}
                  onClick={() => p.onSelect(l.id)}
                >
                  {active && <motion.span layoutId="cf-active-lesson" className="cf-lesson-link__bg" transition={{ type: "spring", stiffness: 400, damping: 34 }} />}
                  <span className="cf-lesson-link__ring">
                    <Ring value={done.includes(l.id) ? 1 : active ? 0.5 : 0} />
                    {done.includes(l.id) ? <Check size="0.7em" strokeWidth={3.4} className="cf-ring__check" /> : null}
                  </span>
                  <span className="cf-lesson-link__text">
                    {course.navigation.showLessonNumbers && <span className="cf-lesson-link__num">{l.type === "quiz" ? t("quiz") : t("lessonNumber", { n: i + 1 })}</span>}
                    <span className="cf-lesson-link__title">{l.title}</span>
                    {done.includes(l.id) && <span className="cf-sr">, {t("completed")}</span>}
                  </span>
                </button>
              </li>
              </Fragment>
            );
          })}
        </ol>
        {p.onGlossary && (
          <button className="cf-lesson-link cf-glossary-link" aria-current={activeId === "glossary" ? "page" : undefined} onClick={p.onGlossary}>
            <span className="cf-lesson-link__ring" aria-hidden>
              <BookOpen size="0.95em" />
            </span>
            <span className="cf-lesson-link__text">
              <span className="cf-lesson-link__title">{t("glossary")}</span>
            </span>
          </button>
        )}
        <div className="cf-prefs">
          <button className="cf-pref" onClick={p.onToggleDark} aria-pressed={p.dark}>
            {p.dark ? <Sun size="1em" aria-hidden /> : <Moon size="1em" aria-hidden />}
            {p.dark ? t("lightMode") : t("darkMode")}
          </button>
          <button className="cf-pref" onClick={p.onToggleReduce} aria-pressed={p.reduceMotion}>
            <span className="cf-switch" data-on={p.reduceMotion || undefined} aria-hidden />
            {t("reduceMotion")}
          </button>
          {p.onExit && (
            <button className="cf-pref" onClick={p.onExit}>
              <LogOut size="1em" aria-hidden /> {t("exitCourse")}
            </button>
          )}
        </div>
      </nav>
    </>
  );
}

/* ------------------------------------------------------------------ lesson */

function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 200, damping: 40, restDelta: 0.001 });
  return <motion.div className="cf-scrollbar" style={{ scaleX }} aria-hidden />;
}

function LessonHeader({ course, lesson, index }: { course: Course; lesson: Lesson; index: number }) {
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const h = lesson.header;
  const surface = h.style === "band" ? "brand-tint" : "page";
  const anim = (i: number) => ({
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: tokens.distance * 0.75 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: tokens.durationBase, ease: tokens.ease, delay: 0.05 + i * tokens.stagger * 1.4 },
  });
  return (
    <header className="cf-lesson-header" data-style={h.style} data-surface={surface}>
      {h.style === "image" && h.image && (
        <div className="cf-lesson-header__media" aria-hidden>
          <img src={h.image.src} alt="" style={{ objectPosition: `${h.image.focal.x * 100}% ${h.image.focal.y * 100}%` }} />
        </div>
      )}
      <div className="cf-lesson-header__inner">
        {course.navigation.showLessonNumbers && (
          <motion.p className="cf-lesson-header__eyebrow" {...anim(0)}>
            {t("lessonOf", { n: index + 1, total: course.lessons.length })}
          </motion.p>
        )}
        <motion.h1 className="cf-lesson-header__title" {...anim(1)}>
          {lesson.title}
        </motion.h1>
        {lesson.description && <motion.div className="cf-lesson-header__lead" {...anim(2)} dangerouslySetInnerHTML={{ __html: lesson.description }} />}
      </div>
    </header>
  );
}

function LessonView({ course, lesson, index, onDone, onNext, onPrev, attempts, onAttempt, notice }: { course: Course; lesson: Lesson; index: number; onDone: () => void; onNext: () => void; onPrev?: () => void; attempts: QuizAttempt[]; onAttempt: (a: QuizAttempt) => void; notice?: string }) {
  const t = useT();
  const isQuiz = lesson.type === "quiz" && !!lesson.quiz;
  const footer = useRef<HTMLElement>(null);
  // The footer (and lesson completion) only appear once every Continue gate is open.
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    const el = footer.current;
    // A quiz is completed by taking it (or passing it), not by scrolling past.
    if (!el || !revealed || isQuiz) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && onDone(), { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [onDone, revealed, isQuiz]);
  const quizOpen = isQuiz && (attempts.length === 0 || (lesson.quiz!.requirePass && !attempts.some((a) => a.passed)));
  const next = course.lessons[index + 1];
  return (
    <article className="cf-lesson" style={{ viewTransitionName: "lesson" }}>
      <ScrollProgress />
      <LessonHeader course={course} lesson={lesson} index={index} />
      <LessonBlocks blocks={lesson.blocks} lessonId={lesson.id} onFullyRevealed={setRevealed} />
      {/* In an LMS's review mode a quiz result isn't recorded: say so where it matters. */}
      {isQuiz && revealed && notice && (
        <p className="cf-lesson-notice" role="note">
          {notice}
        </p>
      )}
      {isQuiz && revealed && (
        <Suspense fallback={<div className="cf-block-loading" aria-hidden />}>
          <QuizView lesson={lesson} attempts={attempts} onAttempt={onAttempt} onContinue={onNext} />
        </Suspense>
      )}
      <footer className="cf-lesson-footer" ref={footer} data-surface="page" hidden={!revealed || quizOpen}>
        <button className="cf-next" onClick={onNext} data-surface="raised">
          <span className="cf-next__label">{next ? t("upNext") : t("endReached")}</span>
          <span className="cf-next__title">{next ? next.title : t("backToOverview")}</span>
          <span className="cf-next__arrow" aria-hidden>
            <ArrowRight size="1.3em" />
          </span>
        </button>
        {onPrev && (
          <button className="cf-prev" onClick={onPrev}>
            <ArrowLeft size="1em" aria-hidden /> {t("previousLesson")}
          </button>
        )}
      </footer>
    </article>
  );
}
