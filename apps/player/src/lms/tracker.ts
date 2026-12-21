import type { QuizAttempt } from "@carmia/blocks/quiz";
import type { TrackEvent } from "@carmia/blocks";
import type { Course } from "@carmia/schema";
import { emptyState, mergeStoryline, resultStoryline, summarize, type ProgressState, type Summary } from "./state.ts";

export type AnswerEvent = Extract<TrackEvent, { type: "answer" }>;
export type QuizEvent = Extract<TrackEvent, { type: "quiz" }>;
/** Live packages: the published version and the package's update options (from the studio at launch). */
export interface LiveInfo {
  version: number;
  notify: boolean;
  reset: boolean;
  /** Multi-language live packages and share links: the published translations. */
  languages?: import("../languages.ts").LanguageEdition[];
}
import type { SurveyEvent } from "./survey.ts";
import { setContentLanguage } from "./lang.ts";

/** What a launch gives the player: saved progress and how to behave. */
export interface LaunchInfo {
  state: ProgressState | null;
  learnerName?: string;
  /** "browse"/"review": learners can look, but nothing is recorded as a result. */
  mode: "normal" | "browse" | "review";
  /** cmi5 masteryScore (0..1) overrides the quiz's passing score. */
  masteryScore?: number;
  /** The LMS session already ended (a reload after Exit): look, but nothing is sent. */
  ended?: boolean;
}

/** One LMS standard (or local storage). The tracker calls these; adapters never decide status themselves. */
export interface LmsAdapter {
  readonly standard: "local" | "scorm12" | "scorm2004" | "xapi" | "cmi5" | "lti";
  init(course: Course): Promise<LaunchInfo>;
  /** Persist progress and report status (called after every meaningful change, debounced). */
  save(state: ProgressState, summary: Summary): void;
  lessonCompleted?(lessonId: string, title: string): void;
  answer?(e: AnswerEvent): void;
  quiz?(e: QuizEvent, summary: Summary): void;
  /** Survey answers (no right answer). */
  survey?(e: SurveyEvent): void;
  /** End the session (page closing or the Exit button). Must be safe to call twice. */
  terminate(state: ProgressState, summary: Summary): void;
  /** After terminate on the Exit button: where to go (cmi5 returnURL) or close. */
  exitTarget?(): string | undefined;
}

/**
 * The player's single source of truth for progress. Components read state via
 * subscribe/getState (useSyncExternalStore) and report through the methods
 * below; the adapter persists and reports to the LMS.
 */
export class Tracker {
  private state: ProgressState;
  private listeners = new Set<() => void>();
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private ended = false;
  readonly launch: LaunchInfo;

  /** Live packages: set when the course was republished since this learner's last visit. */
  readonly update: "notify" | "reset" | null = null;
  /** Share links: the learner's choice about anonymous reports (see load.ts). */
  analytics?: import("./load.ts").ShareAnalytics;

  constructor(
    /** The course as the learner sees it: in a multi-language package, the chosen language's edition (same structure in every language). */
    public course: Course,
    readonly adapter: LmsAdapter,
    launch: LaunchInfo,
    live?: LiveInfo,
  ) {
    this.launch = launch;
    setContentLanguage(course.locale);
    const r = startState(course, launch.state, live);
    this.state = r.state;
    this.update = r.update;
    // Pages can be killed at any time; save what we have when they're hidden or closed.
    addEventListener("pagehide", () => this.end());
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && this.flush());
  }

  get standard() {
    return this.adapter.standard;
  }
  get inLms() {
    return this.adapter.standard !== "local";
  }
  /** The learner's actions don't count (cmi5 browse/review mode). */
  get recording() {
    return this.launch.mode === "normal";
  }

  getState = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  summary(): Summary {
    return summarize(this.course, this.state, this.launch.masteryScore);
  }

  private set(next: ProgressState, immediate = false) {
    this.state = next;
    this.listeners.forEach((l) => l());
    clearTimeout(this.saveTimer);
    if (immediate) this.flush();
    else this.saveTimer = setTimeout(() => this.flush(), 400);
  }

  flush() {
    clearTimeout(this.saveTimer);
    if (!this.ended) this.adapter.save(this.state, this.summary());
  }

  markDone(lessonId: string) {
    if (this.state.done.includes(lessonId)) return;
    this.set({ ...this.state, done: [...this.state.done, lessonId] }, true);
    const l = this.course.lessons.find((x) => x.id === lessonId);
    if (l && this.recording) this.adapter.lessonCompleted?.(lessonId, l.title);
  }

  /** Multi-language packages: show `course` (the edition in `lang`) and remember the choice with the progress. */
  setLanguage(lang: string, course?: Course) {
    if (course) this.course = course;
    setContentLanguage(course?.locale ?? lang);
    if (this.state.lang !== lang) this.set({ ...this.state, lang }, true);
  }

  setLocation(lessonId: string | undefined) {
    if (this.state.location !== lessonId) this.set({ ...this.state, location: lessonId });
  }

  addAttempt(lessonId: string, a: QuizAttempt) {
    this.set({ ...this.state, quizzes: { ...this.state.quizzes, [lessonId]: [...(this.state.quizzes[lessonId] ?? []), a] } }, true);
  }

  /** Events from blocks and quizzes (answers, quiz results). */
  track = (e: TrackEvent) => {
    if (!this.recording) return;
    if (e.type === "answer") this.adapter.answer?.(e);
    else if (e.type === "survey") this.adapter.survey?.(e);
    else if (e.type === "storyline") this.storyline(e);
    else this.adapter.quiz?.(e, this.summary());
  };

  /** A Storyline block reported its result. Only the deciding block counts, and only when it decides the course. */
  private storyline(e: Extract<TrackEvent, { type: "storyline" }>) {
    if (this.course.tracking.completeBy !== "storyline" || resultStoryline(this.course)?.id !== e.blockId) return;
    const next = mergeStoryline(this.state.storyline, {
      blockId: e.blockId,
      completed: e.completed,
      ...(e.success !== "unknown" && { passed: e.success === "passed" }),
      ...(typeof e.score === "number" && { score: Math.round(Math.min(100, Math.max(0, e.score))) }),
    });
    if (JSON.stringify(next) !== JSON.stringify(this.state.storyline)) this.set({ ...this.state, storyline: next }, true);
  }

  end() {
    if (this.ended) return;
    this.flush();
    this.ended = true;
    this.adapter.terminate(this.state, this.summary());
  }

  /** The Exit button: end the session, then leave (cmi5 returnURL) or close the window. */
  exit() {
    this.end();
    const target = this.adapter.exitTarget?.();
    if (target) location.href = target;
    else {
      window.close();
      // If the LMS opened us in a frame, closing does nothing; say so instead of looking broken.
      setTimeout(() => (document.body.dataset.exited = "true"), 300);
    }
  }
}

/**
 * The progress a launch starts from. Live packages: progress saved against an earlier published version
 * is kept (lessons are followed by key) unless the package resets progress after updates; either way the
 * learner can be told the course changed.
 */
export function startState(course: Course, saved: ProgressState | null | undefined, live?: LiveInfo): { state: ProgressState; update: "notify" | "reset" | null } {
  const updated = !!live && saved?.version !== undefined && saved.version < live.version;
  // "Reset progress after updates": the LMS keeps any completion it already recorded.
  const reset = updated && live!.reset;
  // Starting again keeps the learner's language (multi-language packages): it's a preference, not progress.
  let state = course.tracking.resetOnRelaunch || !saved || reset ? { ...emptyState(), ...(saved?.lang && { lang: saved.lang }) } : saved;
  if (live) state = { ...state, version: live.version };
  return { state, update: updated && (live!.notify || reset) ? (reset ? "reset" : "notify") : null };
}

/**
 * Standard LMS packages (SCORM, xAPI, cmi5) are stamped when exported. With "reset progress after
 * updates", progress saved against an older upload starts again, exactly as a live package does.
 */
export function packageUpdate(course: Course, standard: string | undefined): LiveInfo | undefined {
  const t = course.tracking;
  if (!standard || standard === "web" || standard === "lti" || !t.packageVersion) return undefined;
  return { version: t.packageVersion, reset: t.resetOnUpdate, notify: t.resetOnUpdate };
}

/** Outside an LMS: progress lives in this browser. */
export const localAdapter = (courseId: string): LmsAdapter => {
  const key = `cf:${courseId}:progress`;
  return {
    standard: "local",
    async init() {
      try {
        const raw = localStorage.getItem(key);
        if (raw) return { state: JSON.parse(raw) as ProgressState, mode: "normal" };
        // Phase 1–3 players kept these separately.
        const done = JSON.parse(localStorage.getItem(`cf:${courseId}:done`) ?? "null") as string[] | null;
        const quizzes = JSON.parse(localStorage.getItem(`cf:${courseId}:quiz`) ?? "null") as ProgressState["quizzes"] | null;
        return { state: done || quizzes ? { done: done ?? [], quizzes: quizzes ?? {} } : null, mode: "normal" };
      } catch {
        return { state: null, mode: "normal" };
      }
    },
    save(state) {
      try {
        localStorage.setItem(key, JSON.stringify(state));
      } catch {
        /* storage unavailable (private mode, quota) */
      }
    },
    terminate() {},
  };
};
