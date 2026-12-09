import type { Course } from "@courseforge/schema";
import { formatResponse, interactionId, interactionType, isoDuration, isUnscored, numericPattern, time12, timespan12, timestamp2004, type Flavor } from "./interactions.ts";
import { scormSurveyInteraction } from "./survey.ts";
import { decodeState, encodeState } from "./state.ts";
import type { LmsAdapter } from "./tracker.ts";
import type { Summary } from "./state.ts";

/** The SCORM runtime API objects the LMS provides. */
interface Api12 {
  LMSInitialize(s: ""): string;
  LMSGetValue(k: string): string;
  LMSSetValue(k: string, v: string): string;
  LMSCommit(s: ""): string;
  LMSFinish(s: ""): string;
  LMSGetLastError(): string;
}
interface Api2004 {
  Initialize(s: ""): string;
  GetValue(k: string): string;
  SetValue(k: string, v: string): string;
  Commit(s: ""): string;
  Terminate(s: ""): string;
  GetLastError(): string;
}

/** The standard API discovery: walk up the frame parents, then the opener's (ADL algorithm). */
export function findApi<T>(name: "API" | "API_1484_11"): T | null {
  const search = (start: Window | null): T | null => {
    let w = start;
    for (let i = 0; w && i < 12; i++) {
      try {
        const api = (w as unknown as Record<string, unknown>)[name];
        if (api) return api as T;
      } catch {
        /* cross-origin frame: keep walking */
      }
      if (w.parent === w) break;
      w = w.parent;
    }
    return null;
  };
  return search(window) ?? (() => {
    try {
      return window.opener ? search(window.opener as Window) : null;
    } catch {
      return null;
    }
  })();
}

/** Both SCORM editions behind one small interface. */
interface Runtime {
  init(): boolean;
  get(k: string): string;
  set(k: string, v: string): boolean;
  commit(): void;
  finish(): void;
}

function runtime(flavor: Flavor): Runtime | null {
  if (flavor === "1.2") {
    const api = findApi<Api12>("API");
    if (!api) return null;
    return {
      init: () => String(api.LMSInitialize("")) === "true",
      get: (k) => String(api.LMSGetValue(k) ?? ""),
      set: (k, v) => String(api.LMSSetValue(k, v)) === "true",
      commit: () => void api.LMSCommit(""),
      finish: () => void api.LMSFinish(""),
    };
  }
  const api = findApi<Api2004>("API_1484_11");
  if (!api) return null;
  return {
    init: () => String(api.Initialize("")) === "true",
    get: (k) => String(api.GetValue(k) ?? ""),
    set: (k, v) => String(api.SetValue(k, v)) === "true",
    commit: () => void api.Commit(""),
    finish: () => void api.Terminate(""),
  };
}

/** Done for good: the LMS may close the attempt. A failed learner keeps a suspended attempt so a retry resumes. */
const finished = (s: Summary) => s.status === "passed" || s.status === "completed";

/** "Lovelace, Ada" → "Ada Lovelace" (SCORM stores last name first). */
const displayName = (n: string) => (n.includes(",") ? n.split(",").map((s) => s.trim()).reverse().join(" ") : n).trim() || undefined;

export function scormAdapter(flavor: Flavor, course: Course): LmsAdapter {
  const is12 = flavor === "1.2";
  const K = is12
    ? { entry: "cmi.core.entry", suspend: "cmi.suspend_data", location: "cmi.core.lesson_location", name: "cmi.core.student_name", mode: "cmi.core.lesson_mode", exit: "cmi.core.exit", session: "cmi.core.session_time" }
    : { entry: "cmi.entry", suspend: "cmi.suspend_data", location: "cmi.location", name: "cmi.learner_name", mode: "cmi.mode", exit: "cmi.exit", session: "cmi.session_time" };
  let rt: Runtime | null = null;
  let live = false;
  let browse = false;
  let next = 0;
  const started = Date.now();

  return {
    standard: is12 ? "scorm12" : "scorm2004",
    async init() {
      rt = runtime(flavor);
      if (!rt || !rt.init()) {
        console.warn(`CourseForge: no SCORM ${flavor} LMS found; progress is kept in this browser only.`);
        return { state: null, mode: "normal" };
      }
      live = true;
      const entry = rt.get(K.entry);
      const mode = rt.get(K.mode);
      browse = mode === "browse" || mode === "review";
      next = Number(rt.get("cmi.interactions._count")) || 0;
      if (is12) {
        if (rt.get("cmi.core.lesson_status") === "not attempted" && !browse) rt.set("cmi.core.lesson_status", "incomplete");
      } else if (!browse) {
        if (rt.get("cmi.completion_status") === "not attempted" || rt.get("cmi.completion_status") === "unknown") rt.set("cmi.completion_status", "incomplete");
      }
      const passing = is12 ? "" : rt.get("cmi.scaled_passing_score");
      const state = entry === "ab-initio" ? null : decodeState(course, rt.get(K.suspend));
      return {
        state,
        learnerName: displayName(rt.get(K.name)),
        mode: browse ? (mode as "browse" | "review") : "normal",
        ...(passing !== "" && !Number.isNaN(Number(passing)) && { masteryScore: Number(passing) }),
      };
    },
    save(state, s) {
      if (!live || !rt) return;
      rt.set(K.suspend, encodeState(course, state, is12 ? 4096 : (course.tracking?.scormEdition ?? "4th") === "4th" ? 64000 : 4000));
      if (state.location) rt.set(K.location, state.location.slice(0, is12 ? 255 : 1000));
      if (!browse) {
        if (is12) rt.set("cmi.core.lesson_status", s.status);
        else {
          rt.set("cmi.completion_status", s.completion);
          rt.set("cmi.success_status", s.success);
          rt.set("cmi.progress_measure", s.progress.toFixed(2));
        }
        if (s.score !== undefined) {
          const p = is12 ? "cmi.core.score" : "cmi.score";
          rt.set(`${p}.min`, "0");
          rt.set(`${p}.max`, "100");
          rt.set(`${p}.raw`, String(s.score));
          if (!is12) rt.set("cmi.score.scaled", (s.score / 100).toFixed(4));
        }
      }
      rt.set(K.exit, finished(s) ? (is12 ? "" : "normal") : "suspend");
      rt.commit();
    },
    answer(e) {
      // Ungraded practice stays out of the LMS's assessment reports; quiz answers go in.
      if (!live || !rt || e.source !== "quiz") return;
      const n = next++;
      const p = `cmi.interactions.${n}`;
      const type = interactionType(e.kind, flavor);
      const unscored = isUnscored(e.kind);
      // Likert and reflection have no answer key: no pattern, result "neutral", no weight in the score.
      const pattern = unscored ? null : e.kind === "numeric" ? numericPattern(e, flavor) : formatResponse(e, e.correctAnswer, flavor);
      const result = unscored ? "neutral" : e.correct ? "correct" : is12 ? "wrong" : "incorrect";
      rt.set(`${p}.id`, interactionId(e, flavor));
      rt.set(`${p}.type`, type);
      if (is12) {
        rt.set(`${p}.time`, time12());
        rt.set(`${p}.weighting`, unscored ? "0" : "1");
        rt.set(`${p}.student_response`, formatResponse(e, e.answer, flavor));
        if (pattern !== null) rt.set(`${p}.correct_responses.0.pattern`, pattern);
        rt.set(`${p}.result`, result);
        rt.set(`${p}.latency`, timespan12(e.latencyMs));
      } else {
        rt.set(`${p}.timestamp`, timestamp2004());
        rt.set(`${p}.weighting`, unscored ? "0" : "1");
        rt.set(`${p}.description`, e.text.slice(0, 250));
        if (pattern !== null) rt.set(`${p}.correct_responses.0.pattern`, pattern);
        rt.set(`${p}.learner_response`, formatResponse(e, e.answer, flavor));
        rt.set(`${p}.result`, result);
        rt.set(`${p}.latency`, isoDuration(e.latencyMs));
      }
      rt.commit();
    },
    survey(e) {
      if (!live || !rt) return;
      for (const r of e.responses) {
        const it = scormSurveyInteraction(r, e.blockId, is12);
        const p = `cmi.interactions.${next++}`;
        rt.set(`${p}.id`, it.id);
        rt.set(`${p}.type`, it.type);
        rt.set(`${p}.weighting`, "0");
        if (is12) {
          rt.set(`${p}.time`, time12());
          rt.set(`${p}.student_response`, it.response);
        } else {
          rt.set(`${p}.timestamp`, it.time);
          rt.set(`${p}.description`, it.description);
          rt.set(`${p}.learner_response`, it.response);
        }
        rt.set(`${p}.result`, "neutral");
      }
      rt.commit();
    },
    terminate(_state, s) {
      if (!live || !rt) return;
      live = false;
      rt.set(K.session, is12 ? timespan12(Date.now() - started) : isoDuration(Date.now() - started));
      // cmi.exit alone tells the LMS to suspend (resume next time) or finish. No adl.nav.request:
      // a suspendAll request leaves the attempt open, so the LMS never rolls the course status up
      // (SCORM Cloud then shows a failed learner as "unknown").
      rt.set(K.exit, finished(s) ? (is12 ? "" : "normal") : "suspend");
      rt.commit();
      rt.finish();
    },
  };
}
