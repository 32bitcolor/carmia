import { Html, LabelsProvider, LessonBlocks, Rich, RuntimeProvider, Said, useT } from "@carmia/blocks";
import { textDirection } from "@carmia/schema/labels";
import type { QuizAttempt } from "@carmia/blocks/quiz";
import type { PreparedTheme, PreparedThemes } from "@carmia/design";
import { MotionProvider, motion, useMotionTokens } from "@carmia/motion";
import type { Course, Lesson } from "@carmia/schema";
import { mustAnswer } from "@carmia/schema/completion";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookOpen, Check, CheckCircle2, Circle, Clock, LogOut, Menu, Moon, PanelLeft, Search, Sun, X } from "lucide-react";
import { useScroll, useSpring } from "motion/react";
import { Suspense, lazy, type CSSProperties, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, Fragment } from "react";
import type { Tracker } from "./lms/tracker.ts";
import { lmsConfig, type ShareAnalytics } from "./lms/load.ts";
import { flushSync } from "react-dom";
import { LanguageButton, LanguageLayer } from "./Languages.tsx";
// The review toolbar recomputes themes, so it (and the theme engine) loads only with ?review.
// Quizzes load with the first quiz lesson.
import { counts, lessonNumber, progressOf } from "./counting.ts";
const QuizView = lazy(() => import("@carmia/blocks/quiz").then((m) => ({ default: m.QuizView })));
const ReviewToolbar = lazy(() => import("./ReviewToolbar.tsx").then((m) => ({ default: m.ReviewToolbar })));
// Course search loads when a learner opens it.
const SearchDialog = lazy(() => import("./Search.tsx").then((m) => ({ default: m.SearchDialog })));
// Training Decks load their own player.
const DeckPlayer = lazy(() => import("./Deck.tsx").then((m) => ({ default: m.DeckPlayer })));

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

type Route = { view: "cover" } | { view: "lesson"; id: string; block?: string } | { view: "glossary" };

/** Button blocks can jump to a lesson; the player follows the hash route. */
const goToLesson = (id: string) => {
  location.hash = `#/lesson/${id}`;
  window.scrollTo({ top: 0 });
};

function parseHash(course: Course): Route {
  // #/lesson/<id>, or #/lesson/<id>/<blockId> (a link to one block, from the editor's "Copy link to block").
  const m = location.hash.match(/^#\/lesson\/([^/]+)(?:\/([^/]+))?$/);
  if (m && course.lessons.some((l) => l.id === m[1])) return { view: "lesson", id: m[1]!, ...(m[2] && { block: decodeURIComponent(m[2]) }) };
  if (location.hash === "#/glossary" && course.glossary.length) return { view: "glossary" };
  return { view: "cover" };
}

/** Navigate with a View Transition where supported (and motion allowed). */
function transition(update: () => void, reduced: boolean) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready?: Promise<void> } };
  // A transition cut short (a phone's address bar slides away) still changes the page; only the animation is skipped.
  if (!reduced && doc.startViewTransition) doc.startViewTransition(() => flushSync(update)).ready?.catch(() => {});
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
  const presentation = useMemo(() => ({ entrance: course.animateBlocks !== false, videoSpeed: course.navigation.videoSpeed !== false }), [course]);

  const app = useRef<HTMLDivElement>(null);
  useEffect(() => {
    document.body.style.background = getComputedStyle(app.current!).getPropertyValue("--cf-bg");
  }, [theme]);

  // The course's language: screen readers, hyphenation, and right-to-left layout for Arabic, Hebrew…
  useEffect(() => {
    document.documentElement.lang = course.locale || "en";
    document.documentElement.dir = textDirection(course.locale);
  }, [course.locale]);

  return (
    <LabelsProvider labels={course.labels} locale={course.locale} phrases={course.phrases}>
    <MotionProvider tokens={theme.motion} learnerReduce={reduceMotion}>
      <RuntimeProvider courseId={course.id} goToLesson={goToLesson} lessonIds={lessonIds} banks={course.banks} glossary={course.glossary} footnotes={course.footnotes} track={tracker.track} presentation={presentation}>
        <style>{theme.css}</style>
        <div ref={app} className="cf-theme cf-app" data-mode={theme.mode} data-surface="page">
          {tracker.update && <UpdateBanner reset={tracker.update === "reset"} />}
          {tracker.analytics?.notice && <AnalyticsNotice analytics={tracker.analytics} />}
          <LanguageLayer />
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
  const [searching, setSearching] = useState(false);
  const { reduced } = useMotionTokens();
  // The learner went to another page of the course (it didn't just open there).
  const moved = useRef(false);

  useEffect(() => {
    const on = () => {
      moved.current = true;
      setRoute(parseHash(course));
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, [course]);

  const go = useCallback(
    (r: Route) => {
      transition(() => {
        moved.current = true;
        setRoute(r);
        setDrawer(false);
        history.pushState(null, "", r.view === "cover" ? "#/" : r.view === "glossary" ? "#/glossary" : `#/lesson/${r.id}`);
        window.scrollTo({ top: 0 });
      }, reduced);
    },
    [reduced],
  );

  const markDone = useCallback((id: string) => tracker.markDone(id), [tracker]);
  const resumeAt = course.lessons.find((l) => l.id === progress.location && !done.includes(l.id));
  const firstIncomplete = resumeAt ?? course.lessons.find((l) => !done.includes(l.id)) ?? course.lessons[0]!;
  // LMS packages can skip the cover.
  const coverOn = course.cover.enabled !== false && !(course.tracking.hideCover && lmsConfig());
  // Without a cover page, the course opens on the lesson to resume (or the first).
  const shown: Route = !coverOn && route.view === "cover" ? { view: "lesson", id: firstIncomplete.id } : route;
  const lessonIndex = shown.view === "lesson" ? course.lessons.findIndex((l) => l.id === shown.id) : -1;
  const lesson = course.lessons[lessonIndex];

  // The resume point follows the learner.
  const shownId = shown.view === "lesson" ? shown.id : null;
  useEffect(() => {
    if (shownId) tracker.setLocation(shownId);
  }, [shownId, tracker]);
  // A link to a block: scroll to it once it has rendered (blocks can load on demand), and move focus there.
  const target = route.view === "lesson" ? route.block : undefined;
  useEffect(() => {
    if (!target) return;
    let tries = 0;
    const find = () => {
      const el = document.getElementById(`block-${target}`);
      if (el) {
        el.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
        el.setAttribute("tabindex", "-1");
        el.focus({ preventScroll: true });
      } else if (tries++ < 40) setTimeout(find, 100);
    };
    const t = setTimeout(find, 150);
    return () => clearTimeout(t);
  }, [target, shownId, reduced]);

  // The page changed under a screen reader or the keyboard: the button pressed is gone, and nothing says what came in
  // its place. Its title takes the focus, so it's read out and Tab goes on from there. A link to a block goes there.
  const page = shownId ?? shown.view;
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    if (target) return;
    const title = document.querySelector<HTMLElement>("h1:is(.cf-lesson-header__title, .cf-cover__title)") ?? document.getElementById("main");
    title?.setAttribute("tabindex", "-1");
    title?.focus({ preventScroll: true });
  }, [page, target]);

  const glossary = shown.view === "glossary";
  const firstLocked = lockedFrom(course, done);
  const isLocked = (id: string) => course.lessons.findIndex((l) => l.id === id) >= firstLocked;
  if (course.format === "deck") {
    return (
      <Suspense fallback={null}>
        <DeckPlayer
          course={course}
          tracker={tracker}
          notice={tracker.launch.ended ? t("sessionEnded") : !tracker.recording ? t("reviewMode") : undefined}
          prefs={<MicroPrefs dark={dark} onToggleDark={onToggleDark} reduceMotion={reduceMotion} onToggleReduce={onToggleReduce} onExit={exitable ? () => tracker.exit() : undefined} />}
        />
      </Suspense>
    );
  }
  if (course.format === "microlearning") {
    const only = course.lessons[0]!;
    return (
      <div className="cf-shell cf-micro" data-nav="closed" data-navtype="none">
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
        <MicroPrefs dark={dark} onToggleDark={onToggleDark} reduceMotion={reduceMotion} onToggleReduce={onToggleReduce} onExit={exitable ? () => tracker.exit() : undefined} />
        <main className="cf-main" id="main" tabIndex={-1}>
          <LessonView
            course={course}
            lesson={only}
            index={0}
            micro
            onDone={() => markDone(only.id)}
            done={done.includes(only.id)}
            onMarkDone={course.navigation.learnerMarkComplete ? () => markDone(only.id) : undefined}
            notice={!tracker.recording ? t("reviewMode") : undefined}
            attempts={quizzes[only.id] ?? []}
            onAttempt={(a) => {
              tracker.addAttempt(only.id, a);
              if (a.passed || !only.quiz?.requirePass) markDone(only.id);
            }}
            onExit={exitable ? () => tracker.exit() : undefined}
          />
        </main>
      </div>
    );
  }

  if (shown.view === "cover" || (!lesson && !glossary)) {
    return <Cover course={course} done={done} locked={isLocked} onOpen={(id) => go({ view: "lesson", id })} onStart={() => go({ view: "lesson", id: firstIncomplete.id })} learnerName={tracker.launch.learnerName} onExit={exitable ? () => tracker.exit() : undefined} notice={tracker.launch.ended ? t("sessionEnded") : !tracker.recording ? t("reviewMode") : undefined} />;
  }

  const navType = course.navigation.type;
  const nav = navType !== "none";
  // Only the sidebar can stay open beside the lesson; every other type is a menu you open.
  const docked = navType === "sidebar";
  const openSearch = course.navigation.search !== false ? () => (setDrawer(false), setSearching(true)) : undefined;
  return (
    <div className="cf-shell" data-nav={nav && docked && navOpen ? "open" : "closed"} data-navtype={navType}>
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
            <span className="cf-topbar__title"><Said text={course.title} /></span>
            {openSearch && (
              <button className="cf-iconbtn cf-topbar__search" onClick={openSearch} aria-label={t("searchCourse")} title={t("searchCourse")}>
                <Search size="1.1em" />
              </button>
            )}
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
            onCover={coverOn ? () => go({ view: "cover" }) : undefined}
            onSearch={openSearch}
            onGlossary={course.glossary.length ? () => go({ view: "glossary" }) : undefined}
            dark={dark}
            onToggleDark={onToggleDark}
            reduceMotion={reduceMotion}
            onToggleReduce={onToggleReduce}
            onExit={exitable ? () => tracker.exit() : undefined}
          />
          {docked && !navOpen && (
            <button className="cf-iconbtn cf-navreopen" onClick={() => setNavOpen(true)} aria-label={t("showMenu")}>
              <PanelLeft size="1.15em" />
            </button>
          )}
          {navType === "compact" && (
            <button className="cf-compactnav" onClick={() => setDrawer(true)} data-surface="raised">
              <Menu size="1.1em" aria-hidden />
              {/* The visible text starts the accessible name (WCAG 2.5.3). */}
              <span>
                {glossary ? t("glossary") : lesson && lessonNumber(course, lesson.id) ? t("lessonOf", lessonNumber(course, lesson.id)!) : (lesson?.title ?? "")}
                <span className="cf-sr">, {t("openMenu")}</span>
              </span>
              <span className="cf-compactnav__bar" aria-hidden>
                <span style={{ transform: `scaleX(${progressOf(course, done)})` }} />
              </span>
            </button>
          )}
        </>
      )}
      {searching && (
        <Suspense fallback={null}>
          <SearchDialog
            course={course}
            locked={isLocked}
            onClose={() => setSearching(false)}
            onGo={(id, blockId) => {
              setSearching(false);
              go({ view: "lesson", id });
              if (blockId) setTimeout(() => document.getElementById(`block-${blockId}`)?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" }), 350);
            }}
          />
        </Suspense>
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
          done={done.includes(lesson.id)}
          onMarkDone={course.navigation.learnerMarkComplete ? () => markDone(lesson.id) : undefined}
          notice={!tracker.recording ? t("reviewMode") : undefined}
          attempts={quizzes[lesson.id] ?? []}
          onAttempt={(a) => {
            tracker.addAttempt(lesson.id, a);
            if (a.passed || !lesson.quiz?.requirePass) markDone(lesson.id);
            // A passed pre-test completes the lessons it covers.
            if (a.passed) for (const id of lesson.quiz?.skipLessons ?? []) if (course.lessons.some((l) => l.id === id)) markDone(id);
          }}
          onNext={
            course.lessons[lessonIndex + 1] || coverOn
              ? () => {
                  const next = course.lessons[lessonIndex + 1];
                  go(next ? { view: "lesson", id: next.id } : { view: "cover" });
                }
              : undefined
          }
          onPrev={lessonIndex > 0 ? () => go({ view: "lesson", id: course.lessons[lessonIndex - 1]!.id }) : undefined}
        />
        )}
      </main>
    </div>
  );
}

/**
 * The first lesson that's closed: after the first unfinished one when lessons go in order, or after an unfinished one
 * with a question learners must answer correctly.
 */
function lockedFrom(course: Course, done: string[]): number {
  const at = course.lessons.findIndex((l) => !done.includes(l.id) && (course.navigation.restricted || mustAnswer(l.blocks, course.banks).length > 0));
  return at < 0 ? Infinity : at + 1;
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
              <dt><Said text={term.term} /></dt>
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

function Cover({ course, done, locked, onOpen, onStart, learnerName, onExit, notice }: { course: Course; done: string[]; locked: (id: string) => boolean; onOpen: (id: string) => void; onStart: () => void; learnerName?: string; onExit?: () => void; notice?: string }) {
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const c = course.cover;
  const started = done.length > 0;
  const complete = progressOf(course, done) === 1;
  const enter = (i: number) => ({
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: tokens.distance },
    animate: { opacity: 1, y: 0 },
    transition: { duration: tokens.durationBase * 1.2, ease: tokens.ease, delay: 0.1 + i * tokens.stagger * 1.6 },
  });
  return (
    <div
      className="cf-cover"
      data-layout={c.layout}
      data-side={c.imageSide ?? "left"}
      data-align={c.align ?? "start"}
      data-tone={c.overlay?.tone}
      style={c.overlay ? ({ "--cf-cover-wash": c.overlay.opacity } as CSSProperties) : undefined}
      data-surface={c.layout === "minimal" ? "brand" : undefined}
    >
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
          {c.logo && (
            <motion.img className="cf-cover__logo" data-size={c.logoSize ?? "M"} src={c.logo.src} alt={c.logo.alt} {...enter(0)} />
          )}
          {c.eyebrow && (
            <motion.p className="cf-cover__eyebrow" {...enter(0)}>
              <Said text={c.eyebrow} />
            </motion.p>
          )}
          <motion.h1 className="cf-cover__title" {...enter(1)}>
            <Said text={course.title} />
          </motion.h1>
          {c.showAuthor && bylineOf(course).length > 0 && <Authors course={course} />}
          {course.description && (
            <Html as={motion.div} className="cf-cover__desc" {...enter(2)} html={course.description} />
          )}
          <motion.div className="cf-cover__meta" {...enter(3)}>
            {c.showLessonCount && <span>{t("lessonCount", { n: course.lessons.filter(counts).length })}</span>}
            {c.estimatedMinutes && (
              <span>
                <Clock size="1em" aria-hidden /> {t("minutes", { n: c.estimatedMinutes })}
              </span>
            )}
            {started && (
              <span>
                <Check size="1em" aria-hidden /> {t("percentComplete", { n: Math.round(progressOf(course, done) * 100) })}
              </span>
            )}
          </motion.div>
          <motion.div {...enter(4)} className="cf-cover__actions">
            {learnerName && started && <p className="cf-cover__welcome">{t("welcomeBack", { name: learnerName.split(" ")[0]! })}</p>}
            {c.showStartButton !== false && (
              <button className="cf-btn cf-btn--start" onClick={onStart}>
                {complete ? t("reviewCourse") : started ? t("resumeCourse") : t("startCourse")}
                <ArrowRight size="1.1em" aria-hidden className="cf-btn__arrow" />
              </button>
            )}
            {onExit && (
              <button className="cf-btn cf-btn--ghost cf-exit" onClick={onExit}>
                <LogOut size="1em" aria-hidden /> {t("exitCourse")}
              </button>
            )}
            <LanguageButton className="cf-pref cf-cover__lang" />
            {notice && <p className="cf-cover__notice">{notice}</p>}
          </motion.div>
          {/* The outline doubles as navigation: every unlocked lesson opens from here. */}
          <motion.ol className="cf-cover__outline" aria-label={t("lessonsList")} {...enter(5)}>
            {course.lessons.map((l, i) => (
              <Fragment key={l.id}>
                {l.section && <li className="cf-cover__section">{l.section}</li>}
                <li data-done={done.includes(l.id) || undefined}>
                  <button className="cf-cover__lesson" disabled={locked(l.id)} onClick={() => onOpen(l.id)}>
                    <span className="cf-cover__num">{done.includes(l.id) ? <Check size="0.9em" strokeWidth={3} /> : i + 1}</span>
                    <Said text={l.title} />
                    {done.includes(l.id) && <span className="cf-sr">, {t("completed")}</span>}
                  </button>
                </li>
              </Fragment>
            ))}
          </motion.ol>
        </div>
      </div>
    </div>
  );
}

/** Live packages: the course was republished since the learner's last visit. */
function UpdateBanner({ reset }: { reset: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className="cf-update" data-surface="raised" role="status">
      <p>{t(reset ? "courseUpdatedReset" : "courseUpdated")}</p>
      <button type="button" className="cf-update__close" aria-label={t("dismiss")} onClick={() => setOpen(false)}>
        <X size="1em" aria-hidden />
      </button>
    </div>
  );
}

/** Share links: what's recorded, and a way out of it. */
function AnalyticsNotice({ analytics }: { analytics: ShareAnalytics }) {
  const t = useT();
  const [shown, setShown] = useState<"ask" | "off" | null>(analytics.notice);
  if (!shown) return null;
  const choose = (record: boolean) => {
    analytics.choose(record);
    setShown(record ? null : "off");
  };
  return (
    <div className="cf-update cf-analytics" data-surface="raised" role="status">
      <p>{t(shown === "ask" ? "analyticsNotice" : "analyticsOff")}</p>
      {shown === "ask" ? (
        <>
          <button type="button" className="cf-btn cf-btn--ghost cf-analytics__btn" onClick={() => choose(false)}>
            {t("analyticsDecline")}
          </button>
          <button type="button" className="cf-btn cf-analytics__btn" onClick={() => choose(true)}>
            {t("analyticsAccept")}
          </button>
        </>
      ) : (
        <button type="button" className="cf-update__close" aria-label={t("dismiss")} onClick={() => setShown(null)}>
          <X size="1em" aria-hidden />
        </button>
      )}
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

/** Microlearning has no menu: its display settings sit in a small button at the top. */
function MicroPrefs({ dark, onToggleDark, reduceMotion, onToggleReduce, onExit }: { dark: boolean; onToggleDark: () => void; reduceMotion: boolean; onToggleReduce: () => void; onExit?: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && (setOpen(false), box.current?.querySelector<HTMLElement>("button")?.focus());
    addEventListener("pointerdown", away);
    addEventListener("keydown", key);
    return () => (removeEventListener("pointerdown", away), removeEventListener("keydown", key));
  }, [open]);
  return (
    <div className="cf-microprefs" ref={box}>
      <button className="cf-iconbtn" aria-expanded={open} aria-label={t("displaySettings")} title={t("displaySettings")} onClick={() => setOpen((o) => !o)} data-surface="raised">
        {dark ? <Moon size="1.05em" /> : <Sun size="1.05em" />}
      </button>
      {open && (
        <div className="cf-microprefs__menu cf-prefs" data-surface="raised">
          <button className="cf-pref" onClick={onToggleDark} aria-pressed={dark}>
            {dark ? <Sun size="1em" aria-hidden /> : <Moon size="1em" aria-hidden />}
            {dark ? t("lightMode") : t("darkMode")}
          </button>
          <button className="cf-pref" onClick={onToggleReduce} aria-pressed={reduceMotion}>
            <span className="cf-switch" data-on={reduceMotion || undefined} aria-hidden />
            {t("reduceMotion")}
          </button>
          <LanguageButton />
          {onExit && (
            <button className="cf-pref" onClick={onExit}>
              <LogOut size="1em" aria-hidden /> {t("exitCourse")}
            </button>
          )}
        </div>
      )}
    </div>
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
  onCover?: () => void;
  onSearch?: () => void;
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
  const pct = progressOf(course, done);
  const firstLocked = lockedFrom(course, done);
  const menuImage = course.navigation.type === "overlay" ? course.navigation.overlayImage : undefined;
  // Opened as a menu: the keyboard goes into it (it can sit far from its button in Tab order), Escape closes it, and
  // the keyboard comes back to the button. Choosing a lesson moves on instead: focus isn't dragged back.
  const nav = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { open, onClose } = p;
  useEffect(() => {
    if (!open) {
      const back = opener.current;
      opener.current = null;
      if (back?.isConnected && (nav.current?.contains(document.activeElement) || document.activeElement === document.body)) back.focus();
      return;
    }
    opener.current = document.activeElement as HTMLElement | null;
    // Once it's on screen: a hidden button can't take the keyboard, and browsers differ on when it stops being one.
    let tries = 0;
    let raf = 0;
    const enter = () => {
      const close = nav.current?.querySelector<HTMLElement>(".cf-sidebar__close");
      close?.focus({ preventScroll: true });
      if (close && document.activeElement !== close && tries++ < 60) raf = requestAnimationFrame(enter);
    };
    enter();
    // (The language list in the menu closes first, on its own Escape.)
    const key = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && !nav.current?.querySelector('[aria-expanded="true"]') && onClose();
    addEventListener("keydown", key);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("keydown", key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <>
      <div className="cf-scrim" data-open={p.open || undefined} onClick={p.onClose} aria-hidden />
      <nav
        ref={nav}
        className="cf-sidebar"
        data-open={p.open || undefined}
        aria-label={t("courseMenu")}
        // The full-screen menu can sit on a picture under a dark or light wash; the surface's own colors keep it readable.
        data-surface={menuImage ? ((course.navigation.overlayWash.tone === "dark") !== p.dark ? "inverse" : "page") : "subtle"}
        data-image={menuImage ? "" : undefined}
        style={menuImage ? ({ "--cf-menu-wash": course.navigation.overlayWash.opacity } as CSSProperties) : undefined}
      >
        {menuImage && (
          <div className="cf-sidebar__bg" aria-hidden>
            <img src={menuImage.src} alt="" style={{ objectPosition: `${menuImage.focal.x * 100}% ${menuImage.focal.y * 100}%` }} />
          </div>
        )}
        <div className="cf-sidebar__head">
          {p.onCover ? (
            <button className="cf-sidebar__course" onClick={p.onCover}>
              <ArrowLeft size="0.95em" aria-hidden />
              <span><Said text={course.title} /></span>
            </button>
          ) : (
            <p className="cf-sidebar__course">
              <span><Said text={course.title} /></span>
            </p>
          )}
          {p.onSearch && (
            <button className="cf-iconbtn cf-sidebar__search" onClick={p.onSearch} aria-label={t("searchCourse")} title={t("searchCourse")}>
              <Search size="1.05em" />
            </button>
          )}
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
                  {course.navigation.progressStyle !== "none" && (
                    <span className="cf-lesson-link__ring">
                      {/* ring: fills as the lesson goes; check: just incomplete / complete. */}
                      <Ring value={done.includes(l.id) ? 1 : active && course.navigation.progressStyle !== "check" ? 0.5 : 0} />
                      {done.includes(l.id) ? <Check size="0.7em" strokeWidth={3.4} className="cf-ring__check" /> : null}
                    </span>
                  )}
                  <span className="cf-lesson-link__text">
                    {course.navigation.showLessonNumbers && <span className="cf-lesson-link__num">{l.type === "quiz" ? t("quiz") : t("lessonNumber", { n: lessonNumber(course, l.id)?.n ?? i + 1 })}</span>}
                    <span className="cf-lesson-link__title"><Said text={l.title} /></span>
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
          <LanguageButton />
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

type Person = { name: string; avatar?: { src: string } };

/** Who wrote it: a lesson's own author when it names one, otherwise the main author and any more authors. */
function bylineOf(course: Course, lesson?: Lesson): Person[] {
  const own = lesson?.authorId === "main" ? course.author : lesson?.authorId ? course.authors.find((a) => a.id === lesson.authorId) : undefined;
  if (own) return [own];
  return [...(course.author ? [course.author] : []), ...course.authors].filter((a) => a.name.trim());
}

/** The author line: photos (or initials) and the names, joined the way the course's language joins a list. */
function Authors({ course, lesson }: { course: Course; lesson?: Lesson }) {
  const people = bylineOf(course, lesson);
  let names: string;
  try {
    names = new Intl.ListFormat(course.locale, { type: "conjunction" }).format(people.map((p) => p.name));
  } catch {
    names = people.map((p) => p.name).join(", ");
  }
  return (
    <p className="cf-author" data-count={people.length > 1 ? people.length : undefined}>
      <span className="cf-author__faces" aria-hidden>
        {people.slice(0, 4).map((p, i) => (p.avatar ? <img key={i} src={p.avatar.src} alt="" /> : <span key={i} className="cf-author__initial">{p.name.trim().charAt(0).toUpperCase()}</span>))}
      </span>
      <span>{names}</span>
    </p>
  );
}

/** The course's lesson header style (course.lessonHeader), unless the lesson has a band or image of its own. */
function LessonHeader({ course, lesson, micro = false }: { course: Course; lesson: Lesson; micro?: boolean }) {
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const own = lesson.header;
  const d = course.lessonHeader;
  const style = own.style !== "plain" ? own.style : d.surface === "image" && d.image ? "image" : "plain";
  const image = own.style === "image" ? own.image : d.image;
  const surface = own.style === "band" ? "brand-tint" : own.style === "image" ? undefined : d.surface === "custom" || d.surface === "black" || d.surface === "image" ? undefined : d.surface;
  const bg = own.style === "plain" ? (d.surface === "black" ? "#000000" : d.surface === "custom" ? d.color?.toLowerCase() : undefined) : undefined;
  const anim = (i: number) => ({
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: tokens.distance * 0.75 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: tokens.durationBase, ease: tokens.ease, delay: 0.05 + i * tokens.stagger * 1.4 },
  });
  // Hidden headers keep the title for screen readers (it's the page's h1).
  // Microlearning: the page is the course, so its header shows the course's title.
  const title = micro ? course.title : lesson.title;
  const lead = micro ? (course.description ?? lesson.description) : lesson.description;
  const num = lessonNumber(course, lesson.id);
  const eyebrow = micro ? course.cover.eyebrow : d.showLessonCount && num ? t("lessonOf", num) : undefined;
  if (!d.show && own.style === "plain") return <h1 className="cf-sr"><Said text={title} /></h1>;
  return (
    <header
      className="cf-lesson-header"
      data-style={style}
      data-size={d.size}
      data-surface={surface ?? (bg ? "page" : style === "image" ? undefined : "page")}
      data-bg={bg}
      data-tone={style === "image" && own.style === "plain" ? d.overlay.tone : undefined}
      style={style === "image" && own.style === "plain" ? ({ "--cf-header-wash": d.overlay.opacity } as CSSProperties) : undefined}
    >
      {style === "image" && image && (
        <div className="cf-lesson-header__media" aria-hidden>
          <img src={image.src} alt="" style={{ objectPosition: `${image.focal.x * 100}% ${image.focal.y * 100}%` }} />
        </div>
      )}
      <div className="cf-lesson-header__inner">
        {eyebrow && (
          <motion.p className="cf-lesson-header__eyebrow" {...anim(0)}>
            <Said text={eyebrow} />
          </motion.p>
        )}
        <motion.h1 className="cf-lesson-header__title" {...anim(1)}>
          <Said text={title} />
        </motion.h1>
        {lead && <Html as={motion.div} className="cf-lesson-header__lead" {...anim(2)} html={lead} />}
        {(d.showAuthor || (micro && course.cover.showAuthor)) && bylineOf(course, micro ? undefined : lesson).length > 0 && (
          <motion.div {...anim(3)}>
            <Authors course={course} lesson={micro ? undefined : lesson} />
          </motion.div>
        )}
      </div>
      {d.size === "full" && own.style === "plain" && (
        <button
          className="cf-lesson-header__down"
          aria-label={t("begin")}
          onClick={() => document.querySelector<HTMLElement>(".cf-step, .cf-segment")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" })}
        >
          <ArrowDown size="1.4em" aria-hidden />
        </button>
      )}
    </header>
  );
}

function LessonView({ course, lesson, index, onDone, done, onMarkDone, onNext, onPrev, attempts, onAttempt, notice, micro = false, onExit }: { course: Course; lesson: Lesson; index: number; onDone: () => void; done: boolean; onMarkDone?: () => void; onNext?: () => void; onPrev?: () => void; attempts: QuizAttempt[]; onAttempt: (a: QuizAttempt) => void; notice?: string; micro?: boolean; onExit?: () => void }) {
  const t = useT();
  const isQuiz = lesson.type === "quiz" && !!lesson.quiz;
  const manual = !!onMarkDone;
  const footer = useRef<HTMLElement>(null);
  // The footer (and lesson completion) only appear once every Continue gate is open.
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    const el = footer.current;
    // A quiz is completed by taking it (or passing it), not by scrolling past; with
    // learner-marked completion (navigation.learnerMarkComplete), by the learner's button.
    if (!el || !revealed || isQuiz || manual) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && onDone(), { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [onDone, revealed, isQuiz, manual]);
  // The quiz's continue button style: the standard next-lesson footer after an attempt, or only the quiz's own Continue button.
  const quizOpen = isQuiz && (attempts.length === 0 || (lesson.quiz!.requirePass && !attempts.some((a) => a.passed)) || lesson.quiz!.continueStyle === "button");
  const next = course.lessons[index + 1];
  const buttons = micro ? { ...course.navigation.lessonButtons, show: false } : course.navigation.lessonButtons;
  return (
    <article className="cf-lesson" style={{ viewTransitionName: "lesson" }}>
      <ScrollProgress />
      <LessonHeader course={course} lesson={lesson} micro={micro} />
      <LessonBlocks blocks={lesson.blocks} lessonId={lesson.id} onFullyRevealed={setRevealed} finished={done} onEnd={!isQuiz && !manual && !micro && onNext ? () => (onDone(), onNext()) : undefined} stepped={course.navigation.blocks === "step"} indicator={course.navigation.stepIndicator} />
      {/* In an LMS's review mode a quiz result isn't recorded: say so where it matters. */}
      {isQuiz && revealed && notice && (
        <p className="cf-lesson-notice" role="note">
          {notice}
        </p>
      )}
      {isQuiz && revealed && (
        <Suspense fallback={<div className="cf-block-loading" aria-hidden />}>
          <QuizView lesson={lesson} attempts={attempts} onAttempt={onAttempt} onContinue={onNext ?? (() => {})} />
        </Suspense>
      )}
      <footer className="cf-lesson-footer" ref={footer} data-surface="page" data-style={buttons.style} hidden={!revealed || quizOpen}>
        {onMarkDone && !isQuiz && (
          <button className="cf-markdone" onClick={onMarkDone} aria-pressed={done} disabled={done}>
            {done ? <CheckCircle2 size="1.15em" aria-hidden /> : <Circle size="1.15em" aria-hidden />}
            {done ? t("lessonComplete") : t("markLessonComplete")}
          </button>
        )}
        {micro && (
          <div className="cf-microdone" data-surface="raised" role="status" data-done={done || undefined}>
            <span className="cf-microdone__icon" aria-hidden>
              {done ? <CheckCircle2 size="1.6em" /> : <Circle size="1.6em" />}
            </span>
            <span className="cf-microdone__text">
              <span className="cf-microdone__title">{done ? t("microDone") : t("endReached")}</span>
              <span className="cf-microdone__course"><Said text={course.title} /></span>
            </span>
            <span className="cf-microdone__actions">
              <button className="cf-btn cf-btn--ghost" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
                <ArrowUp size="1em" aria-hidden /> {t("backToTop")}
              </button>
              {onExit && (
                <button className="cf-btn cf-btn--ghost" onClick={onExit}>
                  <LogOut size="1em" aria-hidden /> {t("exitCourse")}
                </button>
              )}
            </span>
          </div>
        )}
        {buttons.show && buttons.style === "card" && onNext && (
          <button className="cf-next" onClick={onNext} data-surface={buttons.surface}>
            <span className="cf-next__label">{next ? t("upNext") : t("endReached")}</span>
            <span className="cf-next__title"><Said text={next ? next.title : t("backToOverview")} /></span>
            <span className="cf-next__arrow" aria-hidden>
              <ArrowRight size="1.3em" />
            </span>
          </button>
        )}
        {buttons.show && buttons.style === "card" && onPrev && (
          <button className="cf-prev" onClick={onPrev}>
            <ArrowLeft size="1em" aria-hidden /> {t("previousLesson")}
          </button>
        )}
        {buttons.show && buttons.style === "bar" && (onPrev || onNext) && (
          <div className="cf-lessonbar">
            {onPrev ? (
              <button className="cf-lessonbar__btn" data-surface={buttons.surface} onClick={onPrev}>
                <ArrowLeft size="1.1em" aria-hidden />
                <span>
                  <span className="cf-lessonbar__label">{t("previousLesson")}</span>
                  <span className="cf-lessonbar__title"><Said text={course.lessons[index - 1]?.title} /></span>
                </span>
              </button>
            ) : (
              <span />
            )}
            {onNext && (
              <button className="cf-lessonbar__btn cf-lessonbar__btn--next" data-surface={buttons.surface} onClick={onNext}>
                <span>
                  <span className="cf-lessonbar__label">{next ? t("nextLesson") : t("endReached")}</span>
                  <span className="cf-lessonbar__title"><Said text={next ? next.title : t("backToOverview")} /></span>
                </span>
                <ArrowRight size="1.1em" aria-hidden />
              </button>
            )}
          </div>
        )}
      </footer>
    </article>
  );
}
