import "@carmia/schema/labels/deck";
import "./deck.css";
import { DividerContext, LessonBlocks, numberDividers, Said, sanitize, slideGroups, useT } from "@carmia/blocks";
import type { QuizAttempt } from "@carmia/blocks/quiz";
import { motion, useMotionTokens } from "@carmia/motion";
import type { Block, Course, Lesson } from "@carmia/schema";
import { ChevronLeft, ChevronRight, LayoutGrid, Maximize, Minimize, Minus, Pause, Play, Plus, Presentation, RadioTower, RotateCcw, X } from "lucide-react";
import { Suspense, lazy, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { LanguageContext } from "./Languages.tsx";
import type { Tracker } from "./lms/tracker.ts";

const Checkpoint = lazy(() => import("./Checkpoint.tsx"));

/** The knowledge check on a slide the room can answer live: its own single- or multiple-choice question. */
function checkpointBlock(slide: Slide): string | null {
  if (slide.kind !== "blocks") return null;
  for (const b of slide.blocks) {
    if (b.type !== "knowledge-check") continue;
    const c = b.content as { bankId?: string; kind?: string; choices?: unknown[] };
    if (!c.bankId && (c.kind === "single" || c.kind === "multiple") && (c.choices?.length ?? 0) >= 2) return b.id;
  }
  return null;
}

const QuizView = lazy(() => import("@carmia/blocks/quiz").then((m) => ({ default: m.QuizView })));

/**
 * Training Deck (course format "deck", Rise's Training Deck). A title slide from the cover, then one slide per
 * block (blocks with style.joinNext share a slide); lessons are sections; a quiz lesson is one slide. Slides are
 * laid out at 1280×720 and zoomed to fit the window; on a narrow or upright screen they reflow instead. The
 * presenter view (a second window) shows the speaker notes, the next slide and a timer, and follows along.
 */

export const SLIDE_W = 1280;
export const SLIDE_H = 720;

export type Slide =
  | { kind: "title"; key: string }
  | { kind: "section"; key: string; lesson: Lesson }
  | { kind: "blocks"; key: string; lesson: Lesson; blocks: Block[]; last: boolean }
  | { kind: "quiz"; key: string; lesson: Lesson };

export function deckSlides(course: Course): Slide[] {
  const out: Slide[] = [];
  if (course.cover.enabled !== false) out.push({ kind: "title", key: "title" });
  for (const l of course.lessons) {
    if (l.type === "quiz") {
      out.push({ kind: "quiz", key: `quiz-${l.id}`, lesson: l });
      continue;
    }
    const groups = slideGroups(l.blocks);
    if (!groups.length) out.push({ kind: "section", key: `section-${l.id}`, lesson: l });
    groups.forEach((g, i) => out.push({ kind: "blocks", key: g[0]!.id, lesson: l, blocks: g, last: i === groups.length - 1 }));
  }
  if (!out.length) out.push({ kind: "title", key: "title" });
  return out;
}

const strip = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const clip = (s: string, n = 70) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** A short name for a slide (the overview, announcements): its first heading or text, else the lesson's title. */
function slideTitle(course: Course, s: Slide): string {
  if (s.kind === "title") return course.title;
  if (s.kind !== "blocks") return s.lesson.title;
  for (const b of s.blocks) {
    const c = b.content as Record<string, unknown>;
    for (const k of ["heading", "title", "text", "body", "caption"]) {
      const v = c[k];
      if (typeof v === "string" && strip(v)) return clip(strip(v));
    }
  }
  return s.lesson.title;
}

const slideNotes = (s: Slide | undefined) => (s?.kind === "blocks" ? s.blocks.map((b) => b.notes?.trim()).filter(Boolean).join("\n\n") : "");

/* ------------------------------------------------------------------ layout */

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Measure now, so a new slide is laid out before it paints (and can take focus at once).
    const r = el.getBoundingClientRect();
    setSize({ w: r.width, h: r.height });
    const ro = new ResizeObserver(([e]) => setSize({ w: e!.contentRect.width, h: e!.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Wide, landscape windows show the slide at 16:9; narrow or upright ones (phones) reflow it. */
function useFitMode() {
  const get = () => typeof window === "undefined" || (innerWidth >= 900 && innerWidth / innerHeight >= 1.15);
  return useSyncExternalStore(
    (on) => (addEventListener("resize", on), () => removeEventListener("resize", on)),
    get,
    () => true,
  );
}

/**
 * Content taller than the slide shrinks to fit (down to 60%), then scrolls. A transform shrinks it, so the
 * layout height stays measurable; the sizer gives the shrunk content its real height.
 */
function FitContent({ active, children }: { active: boolean; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ k: 1, h: 0 });
  useLayoutEffect(() => {
    if (!active) return setFit({ k: 1, h: 0 });
    const o = outer.current!;
    const i = inner.current!;
    const measure = () => {
      const avail = o.clientHeight;
      const h = i.offsetHeight;
      if (!avail || !h) return;
      setFit((prev) => {
        const k = Math.round(Math.max(0.6, Math.min(1, avail / h)) * 100) / 100;
        return Math.abs(k - prev.k) < 0.02 && Math.abs(h - prev.h) < 2 ? prev : { k, h };
      });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    measure();
    return () => ro.disconnect();
  }, [active]);
  const shrunk = active && fit.k < 1;
  return (
    <div className="cf-slide__fit" ref={outer}>
      <div className="cf-slide__sizer" style={shrunk ? { height: fit.h * fit.k } : undefined}>
        <div className="cf-slide__inner" ref={inner} style={shrunk ? { width: `${100 / fit.k}%`, transform: `scale(${fit.k})` } : undefined}>
          {children}
        </div>
      </div>
    </div>
  );
}

/** A slide in a box: 1280×720 zoomed to the box (fit), or full width and reflowed. */
export function SlideBox({ fit, children, label, className = "", inert, number }: { fit: boolean; children: ReactNode; label?: string; className?: string; inert?: boolean; number?: number }) {
  const [box, size] = useSize<HTMLDivElement>();
  const zoom = fit && size.w ? Math.min(size.w / SLIDE_W, size.h / SLIDE_H) : 1;
  return (
    <div className={`cf-slidebox ${className}`} ref={box} data-fit={fit || undefined}>
      <div
        className="cf-slide"
        data-fit={fit || undefined}
        data-surface="page"
        role={label ? "group" : undefined}
        aria-roledescription={label ? "slide" : undefined}
        aria-label={label}
        aria-hidden={inert || undefined}
        inert={inert || undefined}
        style={fit ? { zoom, visibility: size.w ? undefined : "hidden" } : undefined}
        tabIndex={label ? -1 : undefined}
      >
        <FitContent active={fit}>{children}</FitContent>
        {number !== undefined && (
          <span className="cf-slide__num" aria-hidden>
            {number}
          </span>
        )}
      </div>
    </div>
  );
}

/** What's on a slide. The one renderer: blocks are the course's own blocks. */
export function SlideContent({ course, slide, attempts = [], onAttempt, onNext, print }: { course: Course; slide: Slide; attempts?: QuizAttempt[]; onAttempt?: (a: QuizAttempt) => void; onNext?: () => void; print?: ReactNode }) {
  if (slide.kind === "title") {
    const c = course.cover;
    return (
      <div className="cf-slide-title" data-image={c.image ? "" : undefined}>
        {c.image && (
          <div className="cf-slide-title__media">
            <img src={c.image.src} alt={c.image.decorative ? "" : c.image.alt} />
          </div>
        )}
        <div className="cf-slide-title__text">
          {c.logo && <img className="cf-slide-title__logo" src={c.logo.src} alt={c.logo.alt} />}
          {c.eyebrow && <p className="cf-cover__eyebrow"><Said text={c.eyebrow} /></p>}
          <h1 className="cf-cover__title"><Said text={course.title} /></h1>
          {course.description && <div className="cf-cover__desc" dangerouslySetInnerHTML={{ __html: sanitize(course.description) }} />}
          {c.showAuthor && course.author && <p className="cf-slide-title__author">{[course.author, ...course.authors].map((a) => a.name).join(", ")}</p>}
        </div>
      </div>
    );
  }
  if (slide.kind === "section") {
    return (
      <div className="cf-slide-section">
        <h2 className="cf-cover__title"><Said text={slide.lesson.title} /></h2>
        {slide.lesson.description && <div className="cf-cover__desc" dangerouslySetInnerHTML={{ __html: sanitize(slide.lesson.description) }} />}
      </div>
    );
  }
  if (slide.kind === "quiz") {
    return (
      <div className="cf-slide-blocks">
        {slide.lesson.blocks.length > 0 && <LessonBlocks blocks={slide.lesson.blocks.filter((b) => b.type !== "continue")} lessonId={slide.lesson.id} />}
        {print ?? (
          <Suspense fallback={null}>
            <QuizView lesson={slide.lesson} attempts={attempts} onAttempt={onAttempt ?? (() => {})} onContinue={onNext ?? (() => {})} />
          </Suspense>
        )}
      </div>
    );
  }
  return (
    <div className="cf-slide-blocks">
      {/* Numbered dividers count through the lesson, not each slide. */}
      <DividerContext.Provider value={numberDividers([slide.lesson])}>
        <LessonBlocks blocks={slide.blocks} lessonId={slide.lesson.id} />
      </DividerContext.Provider>
    </div>
  );
}

/* ---------------------------------------------------------------- keyboard */

/** Keys that belong to what has focus (a field, slider, tabs, a canvas…) aren't slide changes. */
const OWN_KEYS = 'input, textarea, select, video, audio, [contenteditable=""], [contenteditable="true"], [role=slider], [role=tab], [role=tablist], [role=radio], [role=radiogroup], [role=listbox], [role=option], [role=menu], [role=menuitem], [role=grid], [role=dialog], [role=application]';

function useDeckKeys(go: (to: "next" | "prev" | "first" | "last") => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const on = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest?.(OWN_KEYS)) return;
      const button = !!el?.closest?.("button, a, summary");
      const map: Record<string, "next" | "prev" | "first" | "last"> = { ArrowRight: "next", ArrowDown: "next", PageDown: "next", ArrowLeft: "prev", ArrowUp: "prev", PageUp: "prev", Home: "first", End: "last" };
      let to = map[e.key];
      if (document.documentElement.dir === "rtl" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) to = e.key === "ArrowRight" ? "prev" : "next";
      // Space activates a focused button; elsewhere it's "next", as in other slide players.
      if (!to && e.key === " " && !button) to = e.shiftKey ? "prev" : "next";
      if (!to) return;
      // A scrolling slide (reflowed, or too long to fit) keeps its up/down keys until it reaches the end.
      if ((e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === " ") && scrollsFurther(e.key === "ArrowUp" || e.shiftKey ? -1 : 1)) return;
      e.preventDefault();
      go(to);
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, [go, enabled]);
}

function scrollsFurther(dir: 1 | -1) {
  const fit = document.querySelector<HTMLElement>(".cf-deck__stage .cf-slide__fit");
  const boxes = [fit, document.scrollingElement as HTMLElement | null].filter(Boolean) as HTMLElement[];
  return boxes.some((b) => (dir > 0 ? b.scrollTop + b.clientHeight < b.scrollHeight - 2 : b.scrollTop > 2));
}

function useClampedGo(count: number, setI: (f: (i: number) => number) => void) {
  return useCallback(
    (to: "next" | "prev" | "first" | "last" | number) =>
      setI((i) => {
        const n = to === "next" ? i + 1 : to === "prev" ? i - 1 : to === "first" ? 0 : to === "last" ? count - 1 : to;
        return Math.max(0, Math.min(count - 1, n));
      }),
    [count, setI],
  );
}

/* ------------------------------------------------------------------- deck */

const slideHash = (n: number) => `#/slide/${n + 1}`;
const isDeckMessage = (d: unknown, id: string): d is { type: "cf-deck"; course: string; n?: number; hello?: boolean; lang?: string } => !!d && typeof d === "object" && (d as { type?: unknown }).type === "cf-deck" && (d as { course?: unknown }).course === id;

/**
 * Each deck's open presenter window. Kept outside the component: switching language re-renders the deck from
 * scratch, and the presenter window must keep following it (and switch language with it).
 */
const presenterWindows = new Map<string, Window>();

function indexFromHash(slides: Slide[]): number | null {
  const m = location.hash.match(/^#\/(?:slide|presenter)\/(\d+)$/);
  if (m) return Math.max(0, Math.min(slides.length - 1, Number(m[1]) - 1));
  const l = location.hash.match(/^#\/lesson\/([^/]+)(?:\/([^/]+))?$/);
  if (l) {
    const block = l[2] && decodeURIComponent(l[2]);
    const at = slides.findIndex((s) => (block && s.kind === "blocks" ? s.blocks.some((b) => b.id === block) : "lesson" in s && s.lesson.id === l[1]));
    if (at >= 0) return at;
  }
  return null;
}

function focusSlide(stage: HTMLElement | null, tries = 0) {
  const el = stage?.querySelector<HTMLElement>(".cf-slide");
  el?.focus();
  if (document.activeElement !== el && tries < 10) setTimeout(() => focusSlide(stage, tries + 1), 30);
}

export function DeckPlayer({ course, tracker, prefs, notice }: { course: Course; tracker: Tracker; prefs: ReactNode; notice?: string }) {
  const presenter = location.hash.startsWith("#/presenter");
  return presenter ? <PresenterView course={course} /> : <Deck course={course} tracker={tracker} prefs={prefs} notice={notice} />;
}

function Deck({ course, tracker, prefs, notice }: { course: Course; tracker: Tracker; prefs: ReactNode; notice?: string }) {
  const t = useT();
  const slides = useMemo(() => deckSlides(course), [course]);
  const progress = useSyncExternalStore(tracker.subscribe, tracker.getState);
  const [i, setI] = useState(() => {
    const fromHash = indexFromHash(slides);
    if (fromHash !== null) return fromHash;
    // Resume at the lesson the learner was in (unless they've finished the deck, then from the start).
    const finished = course.lessons.every((l) => progress.done.includes(l.id));
    const at = progress.location && !finished ? slides.findIndex((s) => "lesson" in s && s.lesson.id === progress.location) : -1;
    return Math.max(0, at);
  });
  const go = useClampedGo(slides.length, setI);
  const index = Math.min(i, slides.length - 1);
  const slide = slides[index]!;
  const fit = useFitMode();
  const { reduced, tokens } = useMotionTokens();
  const [overview, setOverview] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [live, setLive] = useState("");
  const presenterWin = useRef<Window | null>(presenterWindows.get(course.id) ?? null);
  // Multi-language packages: the presenter window shows the language the deck is presented in.
  const multilingual = !!useContext(LanguageContext);
  const lang = multilingual ? course.locale || "en" : undefined;
  const first = useRef(true);
  const stage = useRef<HTMLDivElement>(null);

  // The address follows the slide (replace, so Back leaves the deck rather than stepping through it).
  useEffect(() => {
    if (location.hash !== slideHash(index)) history.replaceState(null, "", slideHash(index));
  }, [index]);
  // Links to a lesson or block (button blocks, lesson links) go to its slide.
  useEffect(() => {
    const on = () => {
      const n = indexFromHash(slides);
      if (n !== null) setI(n);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, [course, slides]);

  // Progress: a lesson is done once its last slide has been shown.
  useEffect(() => {
    if (slide.kind === "title") return;
    tracker.setLocation(slide.lesson.id);
    if (slide.kind === "section" || (slide.kind === "blocks" && slide.last)) tracker.markDone(slide.lesson.id);
  }, [slide, tracker]);

  // Screen readers hear which slide this is; the page starts at the top of a reflowed slide.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setLive(`${t("deckSlideOf", { n: index + 1, total: slides.length })}: ${slideTitle(course, slide)}`);
    if (!fit) window.scrollTo({ top: 0 });
    stage.current?.querySelector<HTMLElement>(".cf-slide__fit")?.scrollTo({ top: 0 });
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  // The presenter window follows the deck, and can drive it.
  useEffect(() => {
    const w = presenterWin.current;
    if (w && !w.closed) w.postMessage({ type: "cf-deck", course: course.id, n: index, lang }, "*");
  }, [index, course.id, lang]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      const w = presenterWin.current;
      if (!w || e.source !== w) return;
      // The studio preview's presenter window gets the course from here (it has no studio to ask).
      if (e.data?.type === "cf:ready" && e.origin === location.origin) w.postMessage({ type: "cf:course", course }, location.origin);
      if (!isDeckMessage(e.data, course.id)) return;
      if (e.data.hello) w.postMessage({ type: "cf-deck", course: course.id, n: index, lang }, "*");
      else if (typeof e.data.n === "number") go(e.data.n);
    };
    addEventListener("message", on);
    return () => removeEventListener("message", on);
  }, [course, index, go, lang]);

  useDeckKeys(go, !overview);
  const presentationId = usePresentationReport(course.id, index, slides.length, presenterWin);
  // Live checkpoints (Present mode): the knowledge check on this slide, opened to the room.
  const pollable = presentationId ? checkpointBlock(slide) : null;
  const [polling, setPolling] = useState<string | null>(null);
  useEffect(() => setPolling(null), [slide.key]);

  // Swipe between slides on touch screens.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") touch.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = touch.current;
    touch.current = null;
    if (!s || e.pointerType !== "touch") return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(e.clientY - s.y)) go((dx < 0) !== (document.documentElement.dir === "rtl") ? "next" : "prev");
  };

  const [full, setFull] = useState(false);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const canFull = typeof document !== "undefined" && document.fullscreenEnabled;

  const openPresenter = () => {
    const url = new URL(location.href);
    url.hash = `#/presenter/${index + 1}`;
    // In the deck's current language (it opens without asking; it follows later changes by message).
    if (lang) url.searchParams.set("lang", lang);
    const w = window.open(url.href, `cf-presenter-${course.id}`, "popup,width=1280,height=800");
    if (!w) return setMessage(t("deckPresenterBlocked"));
    presenterWin.current = w;
    presenterWindows.set(course.id, w);
    setMessage(null);
  };

  const label = `${t("deckSlideOf", { n: index + 1, total: slides.length })}`;
  const dir = useRef(0);
  const last = useRef(index);
  if (last.current !== index) {
    dir.current = index > last.current ? 1 : -1;
    last.current = index;
  }
  return (
    <div className="cf-deck" data-fit={fit || undefined}>
      {slide.kind !== "title" && <h1 className="cf-sr"><Said text={course.title} /></h1>}
      <div className="cf-deck__progress" aria-hidden>
        <span style={{ transform: `scaleX(${(index + 1) / slides.length})` }} />
      </div>
      {(notice || message) && (
        <p className="cf-deck__notice" role={message ? "alert" : "status"}>
          {message ?? notice}
        </p>
      )}
      <main className="cf-deck__stage" id="main" ref={stage} onPointerDown={onPointerDown} onPointerUp={onPointerUp} data-surface="subtle">
        <motion.div
          key={slide.key}
          className="cf-deck__motion"
          initial={reduced ? { opacity: 0 } : { opacity: 0, x: 24 * dir.current }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: tokens.durationBase, ease: tokens.ease }}
        >
          <SlideBox fit={fit} label={label}>
            <SlideContent
              course={course}
              slide={slide}
              attempts={slide.kind === "quiz" ? (progress.quizzes[slide.lesson.id] ?? []) : []}
              onAttempt={(a) => {
                if (slide.kind !== "quiz") return;
                tracker.addAttempt(slide.lesson.id, a);
                if (a.passed || !slide.lesson.quiz?.requirePass) tracker.markDone(slide.lesson.id);
              }}
              onNext={() => go("next")}
            />
          </SlideBox>
        </motion.div>
        {polling && polling === pollable && presentationId && (
          <Suspense fallback={null}>
            <Checkpoint courseId={course.id} presentationId={presentationId} blockId={polling} onClose={() => (setPolling(null), focusSlide(stage.current))} />
          </Suspense>
        )}
      </main>
      <p className="cf-sr" aria-live="polite">
        {live}
      </p>
      <footer className="cf-deck__bar" data-surface="raised">
        <div className="cf-deck__group">
          <button className="cf-iconbtn" onClick={() => setOverview(true)} aria-label={t("deckAllSlides")} title={t("deckAllSlides")} aria-haspopup="dialog">
            <LayoutGrid size="1.1em" />
          </button>
          <span className="cf-deck__where"><Said text={slide.kind === "title" ? course.title : slide.lesson.title} /></span>
        </div>
        <div className="cf-deck__group cf-deck__pager">
          <button className="cf-iconbtn" onClick={() => go("prev")} disabled={index === 0} aria-label={t("deckPrevious")} title={t("deckPrevious")}>
            <ChevronLeft size="1.2em" className="cf-flip" />
          </button>
          <span className="cf-deck__count" aria-hidden>
            {index + 1} / {slides.length}
          </span>
          <button className="cf-iconbtn" onClick={() => go("next")} disabled={index === slides.length - 1} aria-label={t("deckNext")} title={t("deckNext")}>
            <ChevronRight size="1.2em" className="cf-flip" />
          </button>
        </div>
        <div className="cf-deck__group cf-deck__tools">
          {pollable && (
            <button className="cf-iconbtn" onClick={() => setPolling((p) => (p ? null : pollable))} aria-pressed={!!polling} aria-label={t("deckPoll")} title={t("deckPoll")}>
              <RadioTower size="1.1em" />
            </button>
          )}
          {fit && (
            <button className="cf-iconbtn" onClick={openPresenter} aria-label={t("deckPresenter")} title={t("deckPresenter")}>
              <Presentation size="1.1em" />
            </button>
          )}
          {canFull && (
            <button className="cf-iconbtn" onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})} aria-label={full ? t("deckExitFullscreen") : t("deckFullscreen")} title={full ? t("deckExitFullscreen") : t("deckFullscreen")} aria-pressed={full}>
              {full ? <Minimize size="1.05em" /> : <Maximize size="1.05em" />}
            </button>
          )}
          {prefs}
        </div>
      </footer>
      {overview && (
        <Overview
          course={course}
          slides={slides}
          current={index}
          onPick={(n) => {
            setOverview(false);
            go(n);
            // Focus moves to the chosen slide (after the new slide has rendered).
            setTimeout(() => focusSlide(stage.current), 0);
          }}
          onClose={() => setOverview(false)}
        />
      )}
    </div>
  );
}

/** Every slide by section: jump to any of them. */
function Overview({ course, slides, current, onPick, onClose }: { course: Course; slides: Slide[]; current: number; onPick: (n: number) => void; onClose: () => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const picked = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    opener.current = document.activeElement;
    box.current?.querySelector<HTMLElement>("[aria-current=true]")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
      }
      // Keep focus inside the dialog.
      if (e.key === "Tab" && box.current) {
        const all = [...box.current.querySelectorAll<HTMLElement>("button")];
        const [a, z] = [all[0], all.at(-1)];
        if (e.shiftKey && document.activeElement === a) (e.preventDefault(), z?.focus());
        else if (!e.shiftKey && document.activeElement === z) (e.preventDefault(), a?.focus());
      }
    };
    addEventListener("keydown", key);
    return () => {
      removeEventListener("keydown", key);
      if (!picked.current) (opener.current as HTMLElement | null)?.focus?.();
    };
  }, []);
  // Group slides under their section (lesson).
  const groups: { title: string; items: { n: number; s: Slide }[] }[] = [];
  slides.forEach((s, n) => {
    const title = s.kind === "title" ? course.title : s.lesson.title;
    const g = groups.at(-1);
    if (g && g.title === title && (s.kind !== "title" || n === 0)) g.items.push({ n, s });
    else groups.push({ title, items: [{ n, s }] });
  });
  return (
    <div className="cf-deck-overview" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cf-deck-overview__panel" role="dialog" aria-modal="true" aria-labelledby="cf-deck-overview-title" ref={box} data-surface="raised">
        <div className="cf-deck-overview__head">
          <h2 id="cf-deck-overview-title">{t("deckAllSlides")}</h2>
          <button className="cf-iconbtn" onClick={onClose} aria-label={t("deckCloseSlides")}>
            <X size="1.1em" />
          </button>
        </div>
        <div className="cf-deck-overview__list">
          {groups.map((g, gi) => (
            <section key={gi} aria-label={g.title}>
              <h3><Said text={g.title} /></h3>
              <ol>
                {g.items.map(({ n, s }) => (
                  <li key={s.key}>
                    <button className="cf-deck-overview__item" aria-current={n === current} onClick={() => ((picked.current = true), onPick(n))}>
                      <span className="cf-deck-overview__n">{n + 1}</span>
                      <span><Said text={slideTitle(course, s)} /></span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------ presented live */

/**
 * The studio's Present button opens the deck with ?present=<course id>: the deck then reports to the studio
 * (same origin, the presenter's session) which slides were shown, for how long, and whether the presenter view
 * was open (Analytics → Presented live). Exports and share links never have the parameter, so they never report.
 */
function usePresentationReport(courseId: string, index: number, total: number, presenterWin: React.RefObject<Window | null>): string | null {
  const [presentationId, setPresentationId] = useState<string | null>(null);
  const report = useMemo(() => {
    const id = new URLSearchParams(location.search).get("present");
    return id && id === courseId ? `/api/courses/${encodeURIComponent(id)}/presentations` : null;
  }, [courseId]);
  const pid = useRef<Promise<string | null> | null>(null);
  const knownId = useRef<string | null>(null);
  const now = useRef({ index, total });
  now.current = { index, total };
  const body = (end = false) => JSON.stringify({ slide: now.current.index + 1, slides: now.current.total, presenter: !!presenterWin.current && !presenterWin.current.closed, ...(end && { end: true }) });
  const send = useCallback(
    (beacon = false) => {
      if (!report) return;
      pid.current ??= fetch(report, { method: "POST", credentials: "same-origin" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { id?: string } | null) => j?.id ?? null)
        .catch(() => null);
      void pid.current.then((id) => id && ((knownId.current = id), setPresentationId(id)));
      // The last report (the tab closing) also ends the session, so its join code stops working.
      const data = body(beacon); // the slide on screen now, not when the session id arrives
      const post = (id: string | null) => {
        if (!id) return;
        const url = `${report}/${id}`;
        if (beacon && navigator.sendBeacon) navigator.sendBeacon(url, new Blob([data], { type: "application/json" }));
        else void fetch(url, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: data, keepalive: true }).catch(() => {});
      };
      // As the tab closes there's no "later": Safari may not get to a promise's next step.
      if (knownId.current) post(knownId.current);
      else void pid.current.then(post);
    },
    [report], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => send(), [index, send]);
  // A heartbeat keeps the length right while a slide stays up; the last one goes when the tab closes.
  useEffect(() => {
    if (!report) return;
    const t = setInterval(() => document.visibilityState === "visible" && send(), 30_000);
    const bye = () => send(true);
    addEventListener("pagehide", bye);
    return () => (clearInterval(t), removeEventListener("pagehide", bye));
  }, [report, send]);
  return presentationId;
}

/* --------------------------------------------------------------- presenter */

const pad = (n: number) => String(n).padStart(2, "0");
const elapsed = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`);

function PresenterView({ course }: { course: Course }) {
  const t = useT();
  const slides = useMemo(() => deckSlides(course), [course]);
  const [i, setI] = useState(() => indexFromHash(slides) ?? 0);
  const go = useClampedGo(slides.length, setI);
  const index = Math.min(i, slides.length - 1);
  const slide = slides[index]!;
  const next = slides[index + 1];
  const fromAudience = useRef(false);
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const [size, setSize] = useState(() => Number(localStorage.getItem("cf:deck:notes-size")) || 22);
  const [live, setLive] = useState("");
  const languages = useContext(LanguageContext);

  useEffect(() => {
    document.title = `${t("deckPresenter")}: ${course.title}`;
  }, [course.title, t]);
  useEffect(() => {
    const id = setInterval(() => {
      setNow(new Date());
      if (running) setSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => {
    try {
      localStorage.setItem("cf:deck:notes-size", String(size));
    } catch {
      /* storage unavailable */
    }
  }, [size]);
  useEffect(() => {
    history.replaceState(null, "", `#/presenter/${index + 1}`);
    setLive(t("deckSlideOf", { n: index + 1, total: slides.length }));
    // Tell the audience window, unless it was the one that moved.
    if (fromAudience.current) fromAudience.current = false;
    else window.opener?.postMessage({ type: "cf-deck", course: course.id, n: index }, "*");
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== window.opener || !isDeckMessage(e.data, course.id) || typeof e.data.n !== "number") return;
      fromAudience.current = true;
      setI(e.data.n);
      // The presenter switched the deck's language: the notes and next slide follow (a fresh render, which says hello again).
      if (languages && e.data.lang && e.data.lang !== languages.current) languages.choose(e.data.lang);
    };
    addEventListener("message", on);
    window.opener?.postMessage({ type: "cf-deck", course: course.id, hello: true }, "*");
    return () => removeEventListener("message", on);
  }, [course.id, languages]);
  useDeckKeys(go);

  const notes = slideNotes(slide);
  return (
    <div className="cf-presenter" data-surface="page">
      <h1 className="cf-sr">
        {t("deckPresenter")}: <Said text={course.title} />
      </h1>
      <header className="cf-presenter__head" data-surface="raised">
        <span className="cf-presenter__title"><Said text={course.title} /></span>
        <div className="cf-presenter__time">
          <span className="cf-presenter__clock" aria-label={t("deckElapsed")} role="timer">
            {elapsed(seconds)}
          </span>
          <button className="cf-iconbtn" onClick={() => setRunning((r) => !r)} aria-label={running ? t("deckPauseTimer") : t("deckStartTimer")} title={running ? t("deckPauseTimer") : t("deckStartTimer")}>
            {running ? <Pause size="1em" /> : <Play size="1em" />}
          </button>
          <button className="cf-iconbtn" onClick={() => setSeconds(0)} aria-label={t("deckResetTimer")} title={t("deckResetTimer")}>
            <RotateCcw size="1em" />
          </button>
          <span className="cf-presenter__now" title={t("deckClock")}>
            {now.toLocaleTimeString(course.locale || undefined, { hour: "numeric", minute: "2-digit" })}
          </span>
        </div>
      </header>
      <main className="cf-presenter__main">
        <section className="cf-presenter__current" aria-label={t("deckSlideOf", { n: index + 1, total: slides.length })}>
          <SlideBox fit inert number={index + 1}>
            <SlideContent course={course} slide={slide} />
          </SlideBox>
        </section>
        <aside className="cf-presenter__side">
          <section className="cf-presenter__next" aria-labelledby="cf-next-h">
            <h2 id="cf-next-h">{t("deckNextUp")}</h2>
            {next ? (
              <SlideBox fit inert number={index + 2}>
                <SlideContent course={course} slide={next} />
              </SlideBox>
            ) : (
              <p className="cf-presenter__end">{t("deckEnd")}</p>
            )}
          </section>
          <section className="cf-presenter__notes" aria-labelledby="cf-notes-h">
            <div className="cf-presenter__noteshead">
              <h2 id="cf-notes-h">{t("deckNotes")}</h2>
              <button className="cf-iconbtn" onClick={() => setSize((s) => Math.max(14, s - 2))} aria-label={t("deckSmallerNotes")} title={t("deckSmallerNotes")}>
                <Minus size="1em" />
              </button>
              <button className="cf-iconbtn" onClick={() => setSize((s) => Math.min(44, s + 2))} aria-label={t("deckLargerNotes")} title={t("deckLargerNotes")}>
                <Plus size="1em" />
              </button>
            </div>
            <div className="cf-presenter__notestext" style={{ fontSize: `${size / 16}rem` }} tabIndex={0}>
              {notes ? notes.split(/\n{2,}/).map((p, k) => <p key={k}>{p}</p>) : <p className="cf-presenter__none">{t("deckNoNotes")}</p>}
            </div>
          </section>
        </aside>
      </main>
      <footer className="cf-presenter__bar" data-surface="raised">
        <button className="cf-btn" onClick={() => go("prev")} disabled={index === 0}>
          <ChevronLeft size="1.1em" className="cf-flip" aria-hidden /> {t("deckPrevious")}
        </button>
        <span className="cf-deck__count">
          {index + 1} / {slides.length}
        </span>
        <button className="cf-btn" onClick={() => go("next")} disabled={index === slides.length - 1}>
          {t("deckNext")} <ChevronRight size="1.1em" className="cf-flip" aria-hidden />
        </button>
      </footer>
      <p className="cf-sr" aria-live="polite">
        {live}
      </p>
    </div>
  );
}
