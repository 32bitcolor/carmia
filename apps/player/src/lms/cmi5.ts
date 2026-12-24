import type { Course } from "@carmia/schema";
import { isoDuration } from "./interactions.ts";
import { decodeState, encodeState, type ProgressState, type Summary } from "./state.ts";
import type { LmsAdapter } from "./tracker.ts";
import { safeHref } from "@carmia/blocks/href";
import { contentLanguage } from "./lang.ts";
import { answerResult, interactionActivity, lessonActivity, Lrs, verb, type StoredState } from "./xapi.ts";
import { xapiSurveyStatement } from "./survey.ts";

const CAT_CMI5 = { id: "https://w3id.org/xapi/cmi5/context/categories/cmi5", objectType: "Activity" };
const CAT_MOVEON = { id: "https://w3id.org/xapi/cmi5/context/categories/moveon", objectType: "Activity" };

interface LaunchData {
  contextTemplate: { contextActivities?: Record<string, unknown[]>; extensions?: Record<string, unknown> };
  launchMode: "Normal" | "Browse" | "Review";
  launchParameters?: string;
  masteryScore?: number;
  moveOn: "Passed" | "Completed" | "CompletedAndPassed" | "CompletedOrPassed" | "NotApplicable";
  returnURL?: string;
}

/**
 * cmi5 (the AU side of the spec):
 *   - the auth token comes from the single-use `fetch` URL (kept in sessionStorage for reloads)
 *   - LMS.LaunchData decides launch mode, masteryScore, moveOn and the context template
 *   - cmi5-defined statements, in order: initialized → completed / passed / failed → terminated,
 *     each with the template context and the cmi5 category (plus moveOn for results)
 *   - nothing is judged in Browse/Review mode; passed and completed go out at most once per registration
 */
export function cmi5Adapter(course: Course): LmsAdapter {
  const p = new URLSearchParams(location.search);
  const endpoint = p.get("endpoint");
  const fetchUrl = p.get("fetch");
  const registration = p.get("registration") ?? undefined;
  const activityId = p.get("activityId") ?? "";
  let lrs: Lrs | null = null;
  let launch: LaunchData | null = null;
  const reported: StoredState["reported"] & { judgedThisSession?: boolean } = {};
  const started = Date.now();
  let terminated = false;
  let sessionKey = "";
  const remember = (patch: Record<string, boolean | undefined>) => {
    if (!sessionKey) return;
    const cur = JSON.parse(sessionStorage.getItem(sessionKey) ?? "{}");
    sessionStorage.setItem(sessionKey, JSON.stringify({ ...cur, ...patch }));
  };

  const ctx = (defined: boolean, moveOn = false) => {
    const t = launch?.contextTemplate ?? {};
    const acts = { ...(t.contextActivities ?? {}) } as Record<string, unknown[]>;
    if (defined) acts.category = [...((acts.category as unknown[]) ?? []), CAT_CMI5, ...(moveOn ? [CAT_MOVEON] : [])];
    return { ...t, registration, language: contentLanguage(), contextActivities: acts };
  };
  const au = () => ({ objectType: "Activity", id: activityId });
  const normal = () => launch?.launchMode === "Normal";
  const dur = () => isoDuration(Date.now() - started);
  const save = (state: ProgressState, keepalive = false) => lrs?.saveState(activityId, "cf-progress", { progress: encodeState(course, state), reported: { completed: reported.completed, passed: reported.passed, failedScore: reported.failedScore } } satisfies StoredState, keepalive);

  const report = (s: Summary) => {
    if (!lrs || !normal() || terminated) return;
    const lessonsDone = Math.round(s.progress * 100) >= course.tracking.lessonThreshold;
    // "completed" means the learner has experienced the content (lesson threshold), whatever the quiz says.
    if (lessonsDone && !reported.completed) {
      reported.completed = true;
      void lrs.send({ verb: verb("completed"), object: au(), result: { completion: true, duration: dur() }, context: ctx(true, true) }).then((ok) => ok || (reported.completed = false));
    }
    if (s.score === undefined) return;
    // Spec 9.3: one of {passed, failed} per session; passed once per registration; no failed after passed.
    if (reported.judgedThisSession || reported.passed) return;
    const scaled = Math.round(s.score) / 100;
    const fromLms = typeof launch?.masteryScore === "number";
    const mastery = fromLms ? launch!.masteryScore! : s.passingScore !== undefined ? s.passingScore / 100 : undefined;
    const passed = mastery !== undefined ? scaled >= mastery : s.success === "passed";
    // A failure is reported once per score: resuming with an old, already-reported score is not news
    // (and would use up this session's one judgment before the learner can retry and pass).
    if (!passed && reported.failedScore === s.score) return;
    const context = ctx(true, true);
    if (fromLms) context.extensions = { ...(context.extensions ?? {}), "https://w3id.org/xapi/cmi5/context/extensions/masteryscore": mastery };
    reported.judgedThisSession = true;
    remember({ judged: true });
    if (passed) reported.passed = true;
    else reported.failedScore = s.score;
    void lrs.send({ verb: verb(passed ? "passed" : "failed"), object: au(), result: { score: { scaled }, success: passed, duration: dur() }, context }).then((ok) => {
      if (ok) return;
      reported.judgedThisSession = false;
      remember({ judged: false });
      if (passed) reported.passed = false;
      else reported.failedScore = undefined;
    });
  };

  return {
    standard: "cmi5",
    async init() {
      if (!endpoint || !fetchUrl || !registration || !activityId) {
        console.warn("Carmia: launched without cmi5 parameters; progress is kept in this browser only.");
        return { state: null, mode: "normal" };
      }
      const actor = JSON.parse(p.get("actor") ?? "{}") as Record<string, unknown>;
      const key = `cmi5:${registration}:token`;
      let token = sessionStorage.getItem(key);
      if (!token) {
        const r = await fetch(fetchUrl, { method: "POST" });
        const body = (await r.json().catch(() => ({}))) as { "auth-token"?: string; "error-text"?: string };
        if (!body["auth-token"]) throw new Error(`cmi5: couldn't get an auth token (${body["error-text"] ?? r.status})`);
        token = body["auth-token"];
        sessionStorage.setItem(key, token);
      }
      lrs = new Lrs(endpoint, `Basic ${token}`, actor, registration);
      launch = await lrs.getState<LaunchData>(activityId, "LMS.LaunchData");
      if (!launch) throw new Error("cmi5: the LMS didn't provide LMS.LaunchData");
      // cmi5 §11: the AU reads the learner's preferences before sending anything (strict LMSs refuse statements otherwise).
      const prefs = await lrs.getAgentProfile<{ languagePreference?: string; audioPreference?: "on" | "off" }>("cmi5LearnerPreferences").catch(() => null);
      if (prefs?.languagePreference) document.documentElement.dataset.learnerLanguage = prefs.languagePreference;
      const stored = await lrs.getState<StoredState>(activityId, "cf-progress").catch(() => null);
      Object.assign(reported, stored?.reported ?? {});
      // A reload is the same session: "initialized" is sent once, and after "terminated" nothing more may be sent.
      const sid = String(launch.contextTemplate.extensions?.["https://w3id.org/xapi/cmi5/context/extensions/sessionid"] ?? registration);
      sessionKey = `cmi5:${sid}:session`;
      const prior = JSON.parse(sessionStorage.getItem(sessionKey) ?? "{}") as { initialized?: boolean; judged?: boolean; terminated?: boolean };
      reported.judgedThisSession = prior.judged;
      if (prior.terminated) {
        terminated = true;
        return { state: decodeState(course, stored?.progress), mode: "review", learnerName: undefined, ended: true };
      }
      if (!prior.initialized) lrs.send({ verb: verb("initialized"), object: au(), context: ctx(true) });
      remember({ initialized: true });
      return {
        state: decodeState(course, stored?.progress),
        learnerName: typeof actor.name === "string" ? actor.name : undefined,
        mode: launch.launchMode === "Normal" ? "normal" : launch.launchMode === "Browse" ? "browse" : "review",
        ...(typeof launch.masteryScore === "number" && { masteryScore: launch.masteryScore }),
      };
    },
    save(state, s) {
      if (!lrs) return;
      report(s);
      void save(state);
    },
    // "cmi5 allowed" statements: the template context and registration, but not the cmi5 category.
    lessonCompleted(id, title) {
      if (!terminated) lrs?.send({ verb: verb("experienced"), object: lessonActivity(activityId, id, title), context: { ...ctx(false), contextActivities: { ...ctx(false).contextActivities, parent: [au()] } } });
    },
    survey(e) {
      if (terminated) return;
      for (const r of e.responses) lrs?.send({ verb: verb("answered"), ...xapiSurveyStatement(r, activityId), context: { ...ctx(false), contextActivities: { ...ctx(false).contextActivities, parent: [au()] } } });
    },
    answer(e) {
      if (!terminated) lrs?.send({ verb: verb("answered"), object: interactionActivity(e, activityId), result: answerResult(e), context: { ...ctx(false), contextActivities: { ...ctx(false).contextActivities, parent: [au()] } } });
    },
    terminate(state, s) {
      if (!lrs || terminated) return;
      report(s);
      terminated = true;
      remember({ terminated: true });
      lrs.send({ verb: verb("terminated"), object: au(), result: { duration: dur() }, context: ctx(true) });
      lrs.flushNow();
      void save(state, true);
    },
    // The launch details come from whatever server the page's address names, so this could be anything.
    exitTarget: () => safeHref(launch?.returnURL),
  };
}
