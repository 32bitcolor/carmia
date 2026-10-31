import type { Course } from "@courseforge/schema";
import { interactionType, isoDuration, isUnscored } from "./interactions.ts";
import { decodeState, encodeState, type ProgressState, type Summary } from "./state.ts";
import type { AnswerEvent, LmsAdapter } from "./tracker.ts";

export type Statement = Record<string, unknown>;
export const VERBS = {
  initialized: "http://adlnet.gov/expapi/verbs/initialized",
  completed: "http://adlnet.gov/expapi/verbs/completed",
  passed: "http://adlnet.gov/expapi/verbs/passed",
  failed: "http://adlnet.gov/expapi/verbs/failed",
  terminated: "http://adlnet.gov/expapi/verbs/terminated",
  answered: "http://adlnet.gov/expapi/verbs/answered",
  experienced: "http://adlnet.gov/expapi/verbs/experienced",
  suspended: "http://adlnet.gov/expapi/verbs/suspended",
  resumed: "http://adlnet.gov/expapi/verbs/resumed",
} as const;
export const verb = (name: keyof typeof VERBS) => ({ id: VERBS[name], display: { "en-US": name } });
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0]! & (15 >> (Number(c) / 4)))).toString(16)));

/**
 * A minimal xAPI client: statements are queued and posted in order (so
 * "initialized" always lands first and "terminated" last), and the final
 * flush on page close uses keepalive so it survives the tab closing.
 *
 * Some LMS-hosted LRSs (LearnUpon's) sit on another origin and fail the CORS
 * preflight that an Authorization header or a JSON body triggers. When a
 * request fails that way, the client switches to xAPI 1.0's alternate request
 * syntax (a form-encoded POST, which needs no preflight) for the rest of the
 * session.
 */
export class Lrs {
  private queue: { s: Statement; done: (ok: boolean) => void }[] = [];
  private busy: Promise<void> = Promise.resolve();
  /** Use the alternate request syntax (set after a preflight failure). */
  alt = false;
  /**
   * Also keep state without a registration, for LMSs that start a new
   * registration on every launch (plain xAPI only: cmi5 registrations matter).
   */
  looseState = false;

  constructor(
    readonly endpoint: string,
    private auth: string,
    readonly actor: Record<string, unknown>,
    readonly registration?: string,
  ) {
    this.endpoint = endpoint.endsWith("/") ? endpoint : `${endpoint}/`;
  }

  /** One LRS request, in the normal or the alternate syntax. Rejects only on a network error. */
  async request(path: string, opts: { method?: "GET" | "POST"; query?: Record<string, string>; body?: unknown; keepalive?: boolean } = {}): Promise<Response> {
    const method = opts.method ?? "GET";
    const query = opts.query ?? {};
    const body = opts.body === undefined ? undefined : JSON.stringify(opts.body);
    const send = (alt: boolean) => {
      if (!alt) {
        const q = new URLSearchParams(query).toString();
        const headers: Record<string, string> = { Authorization: this.auth, "X-Experience-API-Version": "1.0.3" };
        if (body !== undefined) headers["Content-Type"] = "application/json";
        return fetch(`${this.endpoint}${path}${q ? `?${q}` : ""}`, { method, headers, body, keepalive: opts.keepalive });
      }
      // Alternate syntax: everything but the method moves into a form-encoded body.
      const form = new URLSearchParams({ ...query, Authorization: this.auth, "X-Experience-API-Version": "1.0.3" });
      if (body !== undefined) {
        form.set("Content-Type", "application/json");
        form.set("content", body);
      }
      return fetch(`${this.endpoint}${path}?method=${method}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form, keepalive: opts.keepalive });
    };
    if (this.alt) return send(true);
    try {
      return await send(false);
    } catch (e) {
      // A CORS preflight failure looks like a network error; retry the alternate way and stay there if it works.
      const r = await send(true).catch(() => null);
      if (!r) throw e;
      this.alt = true;
      return r;
    }
  }

  private stateQuery(activityId: string, stateId: string, registration: string | undefined) {
    return { stateId, activityId, agent: JSON.stringify(this.actor), ...(registration && { registration }) };
  }

  /**
   * Read a JSON state document. With looseState, falls back to the document
   * saved without a registration: some LMSs (LearnUpon) start a new
   * registration on every launch, which would otherwise lose the learner's place.
   */
  async getState<T>(activityId: string, stateId: string): Promise<T | null> {
    const read = async (registration: string | undefined) => {
      const r = await this.request("activities/state", { query: this.stateQuery(activityId, stateId, registration) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`LRS state ${stateId}: ${r.status}`);
      return ((await r.json().catch(() => null)) as T | null) ?? null;
    };
    const own = await read(this.registration);
    if (own || !this.registration || !this.looseState) return own;
    return read(undefined).catch(() => null);
  }

  /**
   * Save a JSON state document, for this registration and (with looseState)
   * without, so the next launch finds it either way. POST merges top-level
   * keys, which for our flat documents is a replace, and unlike PUT needs no
   * ETag concurrency headers (LRSs enforcing xAPI 2.0 rules refuse a bare PUT
   * to an existing document).
   */
  saveState(activityId: string, stateId: string, body: Record<string, unknown>, keepalive = false) {
    const post = (registration: string | undefined) =>
      this.request("activities/state", { method: "POST", query: this.stateQuery(activityId, stateId, registration), body, keepalive }).catch(() => undefined);
    return Promise.all([post(this.registration), ...(this.registration && this.looseState ? [post(undefined)] : [])]);
  }

  /** An agent profile document (e.g. cmi5LearnerPreferences); null if there isn't one. */
  async getAgentProfile<T>(profileId: string): Promise<T | null> {
    const r = await this.request("agents/profile", { query: { profileId, agent: JSON.stringify(this.actor) } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`LRS agent profile ${profileId}: ${r.status}`);
    return (await r.json().catch(() => null)) as T | null;
  }

  /**
   * Queue a statement (ids and timestamps are assigned now, so order is
   * preserved). Resolves true once the LRS has accepted it.
   */
  send(s: Statement): Promise<boolean> {
    return new Promise((done) => {
      this.queue.push({ s: { id: uuid(), timestamp: new Date().toISOString(), actor: this.actor, ...s }, done });
      this.busy = this.busy.then(() => this.flush());
    });
  }

  private async flush(keepalive = false) {
    if (!this.queue.length) return;
    const batch = this.queue.splice(0);
    const r = await this.request("statements", { method: "POST", body: batch.map((b) => b.s), keepalive }).catch(() => null);
    if (!r) {
      this.queue.unshift(...batch); // network error: retry with the next batch
      return;
    }
    if (!r.ok) console.warn("CourseForge: the LRS rejected statements", r.status, await r.text().catch(() => ""));
    batch.forEach((b) => b.done(r.ok));
  }

  /** On page close: post everything still queued in one keepalive request. */
  flushNow() {
    if (!this.queue.length) return;
    const batch = this.queue.splice(0);
    void this.request("statements", { method: "POST", body: batch.map((b) => b.s), keepalive: true })
      .then((r) => batch.forEach((b) => b.done(r.ok)))
      .catch(() => undefined);
  }
}

const plain = (s: string) => s.slice(0, 500);

/** The question as an xAPI cmi.interaction activity. */
export function interactionActivity(e: AnswerEvent, base: string) {
  const ids = e.itemIds;
  const type = interactionType(e.kind);
  const def: Record<string, unknown> = {
    type: "http://adlnet.gov/expapi/activities/cmi.interaction",
    name: { "en-US": plain(e.text) || "Question" },
    interactionType: type,
  };
  // Likert and reflection have no right answer, so no correct-responses pattern.
  if (!isUnscored(e.kind)) def.correctResponsesPattern = [e.kind === "numeric" ? numericXapiPattern(e) : xapiResponse(e, e.correctAnswer)];
  if (type === "choice") def.choices = (e.choices ?? []).map((c) => ({ id: c.id, description: { "en-US": plain(c.text) } }));
  if (type === "likert") def.scale = (e.choices ?? []).map((c) => ({ id: c.id, description: { "en-US": plain(c.text) } }));
  if (type === "sequencing") def.choices = ids.map((id) => ({ id, description: { "en-US": id } }));
  if (type === "matching") {
    def.source = ids.map((id) => ({ id, description: { "en-US": id } }));
    def.target = ids.map((id) => ({ id, description: { "en-US": id } }));
  }
  return { objectType: "Activity", id: `${base}/questions/${encodeURIComponent(e.questionId)}`, definition: def };
}

/** xAPI numeric pattern: "n", or "min[:]max" when there's a tolerance. */
function numericXapiPattern(e: AnswerEvent): string {
  const [lo, hi] = e.numericRange ?? [Number(e.correctAnswer), Number(e.correctAnswer)];
  return lo === hi ? String(lo) : `${+lo.toFixed(6)}[:]${+hi.toFixed(6)}`;
}

export const CONFIDENCE_EXTENSION = "https://courseforge.dev/xapi/extensions/confidence";

/** The result of an answered statement: success only for scored kinds, plus the learner's confidence (1–3) if asked. */
export function answerResult(e: AnswerEvent) {
  return {
    ...(!isUnscored(e.kind) && { success: e.correct }),
    response: xapiResponse(e, e.answer),
    duration: isoDuration(e.latencyMs),
    ...(e.confidence && { extensions: { [CONFIDENCE_EXTENSION]: e.confidence } }),
  };
}

/** xAPI response strings use the item ids themselves. */
export function xapiResponse(e: AnswerEvent, a: AnswerEvent["answer"]): string {
  if (e.kind === "fill-in" || e.kind === "reflection") return String(a).trim();
  if (e.kind === "numeric" || e.kind === "likert") return String(a);
  if (e.kind === "matching") return Object.entries(a as Record<string, string>).map(([s, t]) => `${s}[.]${t}`).join("[,]");
  return (a as string[]).join("[,]");
}

export const lessonActivity = (base: string, id: string, title: string) => ({
  objectType: "Activity",
  id: `${base}/lessons/${encodeURIComponent(id)}`,
  definition: { type: "http://adlnet.gov/expapi/activities/lesson", name: { "en-US": title } },
});

/** Progress plus what has already been reported (so each result is sent once). */
export interface StoredState {
  progress: string;
  reported: { completed?: boolean; passed?: boolean; failedScore?: number };
}

/**
 * Plain xAPI ("Tin Can" launch: endpoint, auth, actor, registration,
 * activity_id). Progress resumes from the State API.
 */
export function xapiAdapter(course: Course, cfg: { activityId: string }): LmsAdapter {
  const p = new URLSearchParams(location.search);
  const endpoint = p.get("endpoint");
  const auth = p.get("auth");
  let lrs: Lrs | null = null;
  const activityId = p.get("activity_id") || cfg.activityId;
  const courseActivity = { objectType: "Activity", id: activityId, definition: { type: "http://adlnet.gov/expapi/activities/course", name: { "en-US": course.title } } };
  const reported: StoredState["reported"] = {};
  const started = Date.now();

  const context = (parent = true) => ({
    ...(lrs?.registration && { registration: lrs.registration }),
    ...(parent && { contextActivities: { parent: [{ id: activityId, objectType: "Activity" }] } }),
  });
  const save = (state: ProgressState, keepalive = false) => lrs?.saveState(activityId, "cf-progress", { progress: encodeState(course, state), reported } satisfies StoredState, keepalive);

  const report = (s: Summary) => {
    if (!lrs) return;
    const result = (extra: object = {}) => ({ ...(s.score !== undefined && { score: { scaled: s.score / 100, raw: s.score, min: 0, max: 100 } }), duration: isoDuration(Date.now() - started), ...extra });
    // Flags are set straight away (no duplicates while in flight) and cleared if the LRS refuses.
    if (s.completion === "completed" && s.status !== "failed" && !reported.completed) {
      reported.completed = true;
      void lrs.send({ verb: verb("completed"), object: courseActivity, result: result({ completion: true }), context: context(false) }).then((ok) => ok || (reported.completed = false));
    }
    if (s.success === "passed" && !reported.passed) {
      reported.passed = true;
      void lrs.send({ verb: verb("passed"), object: courseActivity, result: result({ success: true, completion: true }), context: context(false) }).then((ok) => ok || (reported.passed = false));
    }
    // A failure is reported once per score (a new, still-failing best score is news; a reload isn't).
    if (s.success === "failed" && !reported.passed && s.score !== reported.failedScore) {
      reported.failedScore = s.score;
      lrs.send({ verb: verb("failed"), object: courseActivity, result: result({ success: false }), context: context(false) });
    }
  };

  return {
    standard: "xapi",
    async init() {
      if (!endpoint || !auth) {
        console.warn("CourseForge: launched without xAPI parameters; progress is kept in this browser only.");
        return { state: null, mode: "normal" };
      }
      let actor: Record<string, unknown>;
      try {
        actor = JSON.parse(p.get("actor") ?? "");
      } catch {
        return { state: null, mode: "normal" };
      }
      // Tin Can launchers pass the actor's name/mbox as arrays; xAPI wants single values.
      for (const k of ["name", "mbox", "mbox_sha1sum", "openid", "account"]) if (Array.isArray(actor[k])) actor[k] = (actor[k] as unknown[])[0];
      lrs = new Lrs(endpoint, auth, { objectType: "Agent", ...actor }, p.get("registration") ?? undefined);
      lrs.looseState = true;
      const stored = await lrs.getState<StoredState>(activityId, "cf-progress").catch(() => null);
      Object.assign(reported, stored?.reported ?? {});
      lrs.send({ verb: verb(stored ? "resumed" : "initialized"), object: courseActivity, context: context(false) });
      return { state: decodeState(course, stored?.progress), learnerName: typeof actor.name === "string" ? actor.name : undefined, mode: "normal" };
    },
    save(state, s) {
      if (!lrs) return;
      report(s);
      void save(state);
    },
    lessonCompleted(id, title) {
      lrs?.send({ verb: verb("completed"), object: lessonActivity(activityId, id, title), result: { completion: true }, context: context() });
    },
    answer(e) {
      lrs?.send({ verb: verb("answered"), object: interactionActivity(e, activityId), result: answerResult(e), context: context() });
    },
    quiz(e) {
      const lesson = course.lessons.find((l) => l.id === e.lessonId);
      lrs?.send({ verb: verb(e.passed ? "passed" : "failed"), object: { ...lessonActivity(activityId, e.lessonId, lesson?.title ?? "Quiz"), definition: { type: "http://adlnet.gov/expapi/activities/assessment", name: { "en-US": lesson?.title ?? "Quiz" } } }, result: { score: { scaled: e.score / 100, raw: e.score, min: 0, max: 100 }, success: e.passed, completion: true }, context: context() });
    },
    terminate(state, s) {
      if (!lrs) return;
      report(s);
      const finished = s.status === "passed" || s.status === "completed";
      lrs.send({ verb: verb(finished ? "terminated" : "suspended"), object: courseActivity, result: { duration: isoDuration(Date.now() - started) }, context: context(false) });
      lrs.flushNow();
      void save(state, true);
    },
  };
}
