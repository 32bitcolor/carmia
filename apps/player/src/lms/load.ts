import type { Course } from "@carmia/schema";
import { localAdapter, packageUpdate, Tracker, type AnswerEvent, type LiveInfo, type LmsAdapter } from "./tracker.ts";
import type { ProgressState, Summary } from "./state.ts";

/**
 * Live packages also tell the course server how far each launch got, with no learner identity:
 * a random id made here, a status, the share of lessons done and the best score. Best effort:
 * it never delays or breaks the LMS reporting, and it stays quiet in browse/review mode.
 */
function withProgressReports(adapter: LmsAdapter, url: string, recording: () => boolean, session = randomId()): LmsAdapter {
  let last = "";
  const answers = answerBatcher(url.replace(/\/events$/, "/answers"), () => ({ session }), "same-origin");
  const send = (s: Summary) => {
    if (!recording()) return;
    const body = JSON.stringify({ session, status: s.status, progress: s.progress, ...(s.score !== undefined ? { score: s.score } : {}) });
    if (body === last) return;
    last = body;
    // text/plain keeps it a "simple" cross-origin request: no preflight, and it survives page close.
    // same-origin: a share link's password cookie goes with it; LMS packages (other origins) send none.
    void fetch(url, { method: "POST", body, headers: { "content-type": "text/plain" }, keepalive: true, credentials: "same-origin", mode: "cors" }).catch(() => undefined);
  };
  return {
    get standard() {
      return adapter.standard;
    },
    init: (c) => adapter.init(c),
    save(state: ProgressState, summary: Summary) {
      adapter.save(state, summary);
      send(summary);
    },
    lessonCompleted: adapter.lessonCompleted?.bind(adapter),
    answer(e) {
      adapter.answer?.(e);
      // Anonymous right/wrong answers for the course's authors (the studio's Question results).
      if (recording()) answers.add(e);
    },
    quiz: adapter.quiz?.bind(adapter),
    survey(e) {
      adapter.survey?.(e);
      if (!recording()) return;
      // Anonymous survey answers for the course's authors (shown in the studio's Survey results).
      const body = JSON.stringify({ session, blockId: e.blockId, ...(e.lessonId && { lessonId: e.lessonId }), responses: e.responses.map((r) => ({ questionId: r.questionId, value: r.value })) });
      void fetch(url.replace(/\/events$/, "/survey"), { method: "POST", body, headers: { "content-type": "text/plain" }, credentials: "same-origin", mode: "cors" }).catch(() => undefined);
    },
    terminate(state: ProgressState, summary: Summary) {
      answers.flush();
      adapter.terminate(state, summary);
      send(summary);
    },
    exitTarget: adapter.exitTarget?.bind(adapter),
  };
}

/** One answer as the course server keeps it (question analytics): ids, right or wrong, and plain text. */
const answerReport = (e: AnswerEvent) => ({
  questionId: e.questionId,
  ...(e.blockId && { blockId: e.blockId }),
  ...(e.lessonId && { lessonId: e.lessonId }),
  source: e.source === "quiz" ? "quiz" : "kc",
  correct: e.correct,
  prompt: e.text.slice(0, 300),
  response: e.description.slice(0, 300),
  ...(e.confidence && { confidence: e.confidence }),
  latencyMs: e.latencyMs,
});

/**
 * Knowledge-check and quiz answers go to the course server in small batches, a moment after the
 * learner answers (and straight away when the page closes), so answering never waits on it.
 */
function answerBatcher(url: string, extra: () => object, credentials: RequestCredentials) {
  let queue: ReturnType<typeof answerReport>[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    while (queue.length) {
      const body = JSON.stringify({ ...extra(), answers: queue.splice(0, 50) });
      void fetch(url, { method: "POST", body, headers: { "content-type": "text/plain" }, keepalive: true, credentials, mode: "cors" }).catch(() => undefined);
    }
  };
  addEventListener("pagehide", flush);
  return {
    add(e: AnswerEvent) {
      queue.push(answerReport(e));
      if (queue.length >= 50) flush();
      else timer ??= setTimeout(flush, 1500);
    },
    flush,
  };
}

// getRandomValues works on plain-http LMS pages too (randomUUID needs a secure context).
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Share links: one learner id per browser and link, so a learner coming back is the same learner (an LMS
 * launch makes a new one each time: the LMS itself tracks who's who).
 */
function browserId(url: string): string {
  const key = `cf-share:${url}`;
  try {
    const known = localStorage.getItem(key);
    if (known && /^[a-f0-9]{32}$/.test(known)) return known;
    const id = randomId();
    localStorage.setItem(key, id);
    return id;
  } catch {
    return randomId();
  }
}

/** Set by the studio's LMS packager: `<script id="cf-lms" type="application/json">`. */
export interface LmsConfig {
  /** web: a share link (/s/<token>): no LMS, progress kept in the browser and reported to the course server. */
  standard: "scorm12" | "scorm2004" | "xapi" | "cmi5" | "web" | "lti";
  /** The course's activity IRI (xAPI / cmi5). */
  activityId: string;
  /** Live packages: where to report anonymous progress (docs/SUITE.md, step 5). */
  events?: string;
  /** Share links with a guestbook: the learner's id from the server (who they said they are). */
  session?: string;
  /** LTI launches: the signed session token (sent with every report) and the learner's saved progress. */
  lti?: string;
  state?: ProgressState | null;
}

/**
 * LTI 1.3 launches: progress lives on the course server (there's no SCORM runtime), so it follows the learner
 * between devices; every save also carries the result, which the server sends to the LMS gradebook.
 */
function ltiAdapter(cfg: LmsConfig): LmsAdapter {
  const url = cfg.events!;
  let last = "";
  const post = (payload: object, beacon = false) => {
    const body = JSON.stringify({ t: cfg.lti, ...payload });
    if (beacon && navigator.sendBeacon?.(url, new Blob([body], { type: "text/plain" }))) return;
    void fetch(url, { method: "POST", body, headers: { "content-type": "text/plain" }, keepalive: body.length < 60_000 }).catch(() => undefined);
  };
  const report = (state: ProgressState, s: Summary, beacon = false) => {
    const payload = { status: s.status, progress: s.progress, ...(s.score !== undefined ? { score: s.score } : {}), state };
    const key = JSON.stringify(payload);
    if (key === last && !beacon) return;
    last = key;
    post(payload, beacon);
  };
  const answers = answerBatcher(url.replace(/\/events$/, "/answers"), () => ({ t: cfg.lti }), "omit");
  return {
    standard: "lti",
    init: async () => ({ state: cfg.state ?? null, mode: "normal" }),
    save: (state, summary) => report(state, summary),
    answer: (e) => answers.add(e),
    survey(e) {
      const body = JSON.stringify({ t: cfg.lti, blockId: e.blockId, ...(e.lessonId && { lessonId: e.lessonId }), responses: e.responses.map((r) => ({ questionId: r.questionId, value: r.value })) });
      void fetch(url.replace(/\/events$/, "/survey"), { method: "POST", body, headers: { "content-type": "text/plain" } }).catch(() => undefined);
    },
    terminate: (state, summary) => (answers.flush(), report(state, summary, true)),
  };
}

export function lmsConfig(): LmsConfig | null {
  const el = document.getElementById("cf-lms");
  try {
    return el?.textContent ? (JSON.parse(el.textContent) as LmsConfig) : null;
  } catch {
    return null;
  }
}

/**
 * Rise's "Only load in LMS": true when the course is an LMS package that requires an LMS
 * (tracking.lmsOnly) but was opened without one (no SCORM API, no xAPI/cmi5 launch parameters).
 */
export async function blockedOutsideLms(course: Course): Promise<boolean> {
  const cfg = lmsConfig();
  if (!cfg || cfg.standard === "web" || cfg.standard === "lti" || !course.tracking.lmsOnly) return false;
  if (cfg.standard === "scorm12" || cfg.standard === "scorm2004") {
    const { findApi } = await import("./scorm.ts");
    return !findApi(cfg.standard === "scorm12" ? "API" : "API_1484_11");
  }
  const p = new URLSearchParams(location.search);
  return !p.get("endpoint") || (cfg.standard === "cmi5" && !p.get("fetch"));
}

/**
 * Share links without a guestbook: learners may turn off the anonymous reports (Rise's analytics notice).
 * "ask" until they choose; a browser sending Global Privacy Control starts out of it. The choice is kept per
 * link in this browser. Guestbook links skip this: learners there sign in to be recorded.
 */
export interface ShareAnalytics {
  /** What the notice shows: ask, or confirm that this visit isn't recorded. null = no notice. */
  readonly notice: "ask" | "off" | null;
  recording(): boolean;
  choose(record: boolean): void;
}
function shareAnalytics(url: string): ShareAnalytics {
  const key = `cf-share-analytics:${url}`;
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(key);
  } catch {
    /* storage blocked: ask every visit */
  }
  const gpc = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
  let on = stored === "on" || (stored !== "off" && !gpc);
  return {
    notice: stored === "on" ? null : on ? "ask" : "off",
    recording: () => on,
    choose(record) {
      on = record;
      try {
        localStorage.setItem(key, record ? "on" : "off");
      } catch {
        /* the choice holds for this visit */
      }
    },
  };
}

/** Pick the adapter for this launch (LMS code loads only in packaged courses) and start the session. */
export async function startTracker(course: Course, live?: LiveInfo): Promise<Tracker> {
  const cfg = lmsConfig();
  let adapter: LmsAdapter = localAdapter(course.id);
  if (cfg?.standard === "scorm12" || cfg?.standard === "scorm2004") adapter = (await import("./scorm.ts")).scormAdapter(cfg.standard === "scorm12" ? "1.2" : "2004", course);
  else if (cfg?.standard === "xapi") adapter = (await import("./xapi.ts")).xapiAdapter(course, cfg);
  else if (cfg?.standard === "cmi5") adapter = (await import("./cmi5.ts")).cmi5Adapter(course);
  else if (cfg?.standard === "lti" && cfg.lti && cfg.events) adapter = ltiAdapter(cfg);
  let counts = true;
  let analytics: ShareAnalytics | undefined;
  if (cfg?.standard !== "lti" && cfg?.events && /^https?:\/\//.test(cfg.events)) {
    const guestbook = !!(cfg.session && /^[a-f0-9]{32}$/.test(cfg.session));
    const session = cfg.standard === "web" ? (guestbook ? cfg.session : browserId(cfg.events)) : undefined;
    // Share links keep progress per learner, so two guestbook entries on one browser don't share it.
    if (session) adapter = localAdapter(`${course.id}:${session}`);
    if (cfg.standard === "web" && !guestbook) analytics = shareAnalytics(cfg.events);
    const a = analytics;
    adapter = withProgressReports(adapter, cfg.events, () => counts && (!a || a.recording()), session);
  }
  const launch = await adapter.init(course).catch((e: unknown) => {
    console.error("Carmia: LMS launch failed", e);
    return { state: null, mode: "normal" as const };
  });
  counts = launch.mode === "normal" && !("ended" in launch && launch.ended);
  // Standard packages are stamped when exported: progress saved against an older upload resets if the author chose that.
  const tracker = new Tracker(course, adapter, launch, live ?? packageUpdate(course, cfg?.standard));
  tracker.analytics = analytics;
  return tracker;
}
