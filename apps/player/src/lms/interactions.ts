import type { AnswerEvent } from "./tracker.ts";

export type Flavor = "1.2" | "2004";
type Answer = AnswerEvent["answer"];

const letter = (i: number) => (i < 26 ? String.fromCharCode(97 + i) : String(i - 26));

const TYPES: Record<AnswerEvent["kind"], string> = {
  single: "choice",
  multiple: "choice",
  hotspot: "choice",
  "fill-in": "fill-in",
  matching: "matching",
  ordering: "sequencing",
  numeric: "numeric",
  likert: "likert",
  reflection: "long-fill-in",
};

/** SCORM interaction type for a question kind (1.2 has no long-fill-in). */
export const interactionType = (kind: AnswerEvent["kind"], flavor: Flavor = "2004") => (kind === "reflection" && flavor === "1.2" ? "fill-in" : TYPES[kind]);

/** Likert and reflection have no right answer: SCORM result "neutral" and no correct_responses pattern. */
export const isUnscored = (kind: AnswerEvent["kind"]) => kind === "likert" || kind === "reflection";

/** SCORM numeric answer key: 1.2 takes one number, 2004 a min[:]max range (the tolerance). */
export function numericPattern(e: AnswerEvent, flavor: Flavor): string {
  const n = Number(e.correctAnswer);
  const [lo, hi] = e.numericRange ?? [n, n];
  if (flavor === "1.2" || lo === hi) return String(n);
  return `${+lo.toFixed(6)}[:]${+hi.toFixed(6)}`;
}

/**
 * A learner answer (or the answer key) in SCORM's response format.
 * Choices and items are single letters in authored order (SCORM 1.2 requires
 * single characters); 2004 uses the [,] and [.] delimiters.
 */
export function formatResponse(e: AnswerEvent, answer: Answer, flavor: Flavor): string {
  const comma = flavor === "1.2" ? "," : "[,]";
  const dot = flavor === "1.2" ? "." : "[.]";
  const pos = (id: string) => e.itemIds.indexOf(id);
  switch (e.kind) {
    case "fill-in": {
      const text = String(answer).replace(/\s+/g, " ").trim();
      return flavor === "1.2" ? text.slice(0, 255) : text.replace(/\[[,.:]\]/g, " ").slice(0, 250);
    }
    case "reflection": {
      const text = String(answer).replace(/\s+/g, " ").trim();
      return flavor === "1.2" ? text.slice(0, 255) : text.slice(0, 4000);
    }
    case "numeric":
      return String(Number(answer));
    case "likert":
      // 1.2 CMIFeedback for likert is a single character; points are 1–7.
      return String(answer).slice(0, 1);
    case "matching":
      return Object.entries(answer as Record<string, string>)
        .filter(([src, tgt]) => pos(src) >= 0 && pos(tgt) >= 0)
        .sort(([a], [b]) => pos(a) - pos(b))
        .map(([src, tgt]) => `${pos(src) + 1}${dot}${letter(pos(tgt))}`)
        .join(comma);
    default:
      return (answer as string[]).filter((id) => pos(id) >= 0).map((id) => letter(pos(id))).join(comma);
  }
}

/** SCORM identifiers: 1.2 CMIIdentifier (no spaces), 2004 a URN. */
export function interactionId(e: AnswerEvent, flavor: Flavor): string {
  const id = `${e.lessonId ?? "course"}-${e.questionId}`.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 200);
  return flavor === "1.2" ? id : `urn:courseforge:question:${id}`;
}

/** SCORM 1.2 CMITimespan: HHHH:MM:SS.SS */
export function timespan12(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(Math.min(h, 9999)).padStart(4, "0")}:${String(m).padStart(2, "0")}:${sec.toFixed(2).padStart(5, "0")}`;
}

/** ISO 8601 duration (SCORM 2004 timeinterval, xAPI duration): PT1H2M3.4S */
export function isoDuration(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.round((s % 60) * 100) / 100;
  return `PT${h ? `${h}H` : ""}${m ? `${m}M` : ""}${sec}S`;
}

/** SCORM 2004 time(second,10,0): YYYY-MM-DDThh:mm:ss.ss with time zone (at most 2 decimals). */
export function timestamp2004(d = new Date()): string {
  return d.toISOString().replace(/(\.\d{2})\d*Z$/, "$1Z");
}

/** SCORM 1.2 CMITime: HH:MM:SS */
export const time12 = (d = new Date()) => d.toTimeString().slice(0, 8);
