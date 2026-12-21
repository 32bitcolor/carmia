import type { QuizAttempt } from "@carmia/blocks/quiz";
import type { BlockOf, Course } from "@carmia/schema";

/** Everything the player remembers about one learner's progress through one course. */
export interface ProgressState {
  /** Completed lesson ids. */
  done: string[];
  /** Quiz attempts per quiz lesson id. */
  quizzes: Record<string, QuizAttempt[]>;
  /** The lesson the learner was last on (resume point). */
  location?: string;
  /** Live packages: the published version this progress was saved against. */
  version?: number;
  /** The deciding Storyline block's best result so far (tracking.completeBy "storyline"). */
  storyline?: StorylineResult;
  /** Multi-language packages: the language the learner chose (a BCP 47 tag from the package). */
  lang?: string;
}

export interface StorylineResult {
  blockId: string;
  completed: boolean;
  /** true passed, false failed, undefined: the content didn't say. */
  passed?: boolean;
  /** 0–100 */
  score?: number;
}

export const emptyState = (): ProgressState => ({ done: [], quizzes: {} });

/** What an LMS needs to know, derived from the state and the course's tracking settings. */
export interface Summary {
  /** 0..1 share of lessons completed. */
  progress: number;
  completion: "completed" | "incomplete";
  success: "passed" | "failed" | "unknown";
  /** Single SCORM 1.2-style status for the configured status pair. */
  status: "completed" | "passed" | "failed" | "incomplete";
  /** Best score (0–100) of the quiz that decides the result, if it has been attempted. */
  score?: number;
  /** The passing score in force (0–100), if a quiz decides the result. */
  passingScore?: number;
}

/** The quiz lesson that decides the result: the configured one, else the last quiz. */
export function resultQuiz(course: Course) {
  const id = course.tracking.quizLessonId;
  return (id ? course.lessons.find((l) => l.id === id && l.type === "quiz") : undefined) ?? [...course.lessons].reverse().find((l) => l.type === "quiz" && l.quiz);
}

/** The Storyline block that decides the result: the configured one, else the first in the course. */
export function resultStoryline(course: Course): BlockOf<"storyline"> | undefined {
  const all = course.lessons.flatMap((l) => l.blocks).filter((b): b is BlockOf<"storyline"> => b.type === "storyline");
  return all.find((b) => b.id === course.tracking.storylineBlockId) ?? all[0];
}

/** A Storyline report folded into the best result so far: completion and a pass are never taken back; the best score wins. */
export function mergeStoryline(prev: StorylineResult | undefined, next: StorylineResult): StorylineResult {
  if (!prev || prev.blockId !== next.blockId) return next;
  const passed = prev.passed || next.passed ? true : next.passed ?? prev.passed;
  const scores = [prev.score, next.score].filter((x): x is number => typeof x === "number");
  return { blockId: next.blockId, completed: prev.completed || next.completed, ...(passed !== undefined && { passed }), ...(scores.length && { score: Math.max(...scores) }) };
}

/**
 * The status rules (Rise-compatible status pairs):
 *   completed/incomplete · passed/incomplete · passed/failed · completed/failed
 * "Complete" means the lesson threshold is met (completeBy lessons), the
 * deciding quiz is passed (completeBy quiz), or the deciding Storyline block
 * reported completion without failing (completeBy storyline). "Failed" appears
 * only in the *-failed pairs, after a failed attempt or a failed Storyline result.
 */
export function summarize(course: Course, s: ProgressState, masteryOverride?: number): Summary {
  const t = course.tracking;
  const ids = new Set(course.lessons.map((l) => l.id));
  const progress = course.lessons.length ? s.done.filter((id) => ids.has(id)).length / course.lessons.length : 0;
  const sl = t.completeBy === "storyline" ? resultStoryline(course) : undefined;
  if (sl) {
    const r = s.storyline?.blockId === sl.id ? s.storyline : undefined;
    const complete = !!r && (r.completed || r.passed === true) && r.passed !== false;
    const failed = !complete && t.report.endsWith("failed") && r?.passed === false;
    const status = complete ? (t.report.startsWith("passed") ? "passed" : "completed") : failed ? "failed" : "incomplete";
    const success = status === "passed" || r?.passed === true ? "passed" : failed ? "failed" : "unknown";
    return { progress, completion: complete || failed ? "completed" : "incomplete", success, status, ...(r?.score !== undefined && { score: r.score }) };
  }
  const quiz = resultQuiz(course);
  const passingScore = quiz?.quiz ? (masteryOverride !== undefined ? Math.round(masteryOverride * 100) : quiz.quiz.passingScore) : undefined;
  const attempts = quiz ? s.quizzes[quiz.id] ?? [] : [];
  const score = attempts.length ? Math.max(...attempts.map((a) => a.score)) : undefined;
  const quizPassed = score !== undefined && passingScore !== undefined && score >= passingScore;
  const quizFailed = attempts.length > 0 && !quizPassed;

  const complete = t.completeBy === "quiz" && quiz ? quizPassed : Math.round(progress * 100) >= t.lessonThreshold;
  const failsAllowed = t.report.endsWith("failed");
  const failed = !complete && failsAllowed && quizFailed;
  const status = complete ? (t.report.startsWith("passed") ? "passed" : "completed") : failed ? "failed" : "incomplete";
  const success = status === "passed" || (complete && quizPassed) ? "passed" : failed ? "failed" : "unknown";
  return { progress, completion: complete || failed ? "completed" : "incomplete", success, status, score, passingScore };
}

/*
 * Compact persistence. SCORM 1.2 allows only 4,096 characters of suspend_data,
 * so lessons are stored by index and only the latest attempt per quiz keeps the
 * question ids that "retry missed questions" needs.
 */
interface Packed {
  v: 1;
  d: number[];
  q: Record<string, (number | string)[][]>;
  l?: number;
  /** Lesson keys (4 characters each, in course order) when the state was saved, so indices map onto a course that has changed since (live packages). */
  k?: string;
  /** Live packages: the published version. */
  pv?: number;
  /** The deciding Storyline block's result: [block key, completed 0/1, passed 1 / failed 0 / unknown -1, score or -1]. */
  sl?: [string, number, number, number];
  /** Multi-language packages: the learner's language. */
  lg?: string;
}

/** A short, stable key for a lesson id (FNV-1a, base 36). */
export function lessonKey(id: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return ((h >>> 0) % 1679616).toString(36).padStart(4, "0");
}
const lessonKeys = (course: Course) => course.lessons.map((l) => lessonKey(l.id)).join("");

export function encodeState(course: Course, s: ProgressState, limit = Infinity): string {
  const idx = new Map(course.lessons.map((l, i) => [l.id, i]));
  const pack = (full: boolean): Packed => ({
    v: 1,
    k: lessonKeys(course),
    d: s.done.map((id) => idx.get(id)).filter((i): i is number => i !== undefined),
    q: Object.fromEntries(
      Object.entries(s.quizzes)
        .filter(([id]) => idx.has(id))
        .map(([id, atts]) => [
          String(idx.get(id)),
          atts.slice(-5).map((a, i, arr) => {
            const row: (number | string)[] = [a.attempt, a.score, a.passed ? 1 : 0, a.correct, a.total];
            if (full && i === arr.length - 1) row.push(a.questionIds.join("|"), a.correctIds.join("|"));
            return row;
          }),
        ]),
    ),
    ...(s.location && idx.has(s.location) && { l: idx.get(s.location) }),
    ...(s.version !== undefined && { pv: s.version }),
    ...(s.lang && { lg: s.lang.slice(0, 35) }),
    ...(s.storyline && { sl: [lessonKey(s.storyline.blockId), s.storyline.completed ? 1 : 0, s.storyline.passed === undefined ? -1 : s.storyline.passed ? 1 : 0, s.storyline.score ?? -1] as Packed["sl"] }),
  });
  let out = JSON.stringify(pack(true));
  if (out.length > limit) out = JSON.stringify(pack(false));
  if (out.length > limit) out = JSON.stringify({ ...pack(false), q: {} });
  return out;
}

export function decodeState(course: Course, raw: string | null | undefined): ProgressState | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Packed;
    if (p.v !== 1) return null;
    // Saved against a different version of the course: follow each lesson by its key, not its position.
    const now = lessonKeys(course);
    const byKey = p.k && p.k !== now ? new Map(course.lessons.map((l) => [lessonKey(l.id), l.id])) : undefined;
    const at = (i: number | string) => (byKey ? byKey.get(p.k!.slice(Number(i) * 4, Number(i) * 4 + 4)) : course.lessons[Number(i)]?.id);
    const quizzes: Record<string, QuizAttempt[]> = {};
    for (const [i, rows] of Object.entries(p.q ?? {})) {
      const id = at(i);
      if (!id) continue;
      quizzes[id] = rows.map((r) => ({
        attempt: Number(r[0]), score: Number(r[1]), passed: r[2] === 1, correct: Number(r[3]), total: Number(r[4]),
        questionIds: typeof r[5] === "string" && r[5] ? r[5].split("|") : [],
        correctIds: typeof r[6] === "string" && r[6] ? r[6].split("|") : [],
        at: 0,
      }));
    }
    const slBlock = Array.isArray(p.sl) ? course.lessons.flatMap((l) => l.blocks).find((b) => b.type === "storyline" && lessonKey(b.id) === p.sl![0]) : undefined;
    const storyline: StorylineResult | undefined = slBlock
      ? { blockId: slBlock.id, completed: p.sl![1] === 1, ...(p.sl![2] !== -1 && { passed: p.sl![2] === 1 }), ...(p.sl![3] >= 0 && { score: p.sl![3] }) }
      : undefined;
    return { done: (p.d ?? []).map(at).filter((x): x is string => !!x), quizzes, location: p.l !== undefined ? at(p.l) : undefined, ...(typeof p.pv === "number" && { version: p.pv }), ...(storyline && { storyline }), ...(typeof p.lg === "string" && p.lg && { lang: p.lg }) };
  } catch {
    return null;
  }
}
