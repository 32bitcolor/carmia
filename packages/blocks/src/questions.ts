import { isScoredKind, type Question } from "@carmia/schema";

/** The question fields grading needs (knowledge-check content and quiz questions both fit). */
export type QuestionData = Pick<Question, "kind" | "question" | "choices" | "answers" | "caseSensitive" | "pairs" | "sequence" | "feedback"> &
  Partial<Pick<Question, "regions" | "fixedColumn" | "numeric" | "scale" | "sampleAnswer" | "minWords" | "confidence" | "feedbackMode" | "video" | "narration">> & { id?: string; image?: Question["image"] };

/**
 * A learner's answer:
 *   single / multiple / hotspot → selected choice or region ids
 *   fill-in / reflection        → the typed text
 *   numeric                     → the number, as text ("" until answered)
 *   likert                      → the chosen point, as text ("1" … "7")
 *   matching                    → { pairId: id of the pair whose `match` was chosen }
 *   ordering                    → item ids in the learner's order
 */
export type Answer = string[] | string | Record<string, string>;

const norm = (s: string, caseSensitive: boolean) => {
  const t = s.normalize("NFKC").trim().replace(/\s+/g, " ").replace(/[.!?]+$/, "");
  return caseSensitive ? t : t.toLocaleLowerCase();
};

/** Where a learner starts: nothing chosen, or (ordering) the items shuffled, which is itself a valid answer. */
export function initialAnswer(q: QuestionData, seed: string): Answer {
  if (q.kind === "ordering") return shuffled(q.sequence, `${seed}:o`).map((s) => s.id);
  if (q.kind === "fill-in" || q.kind === "numeric" || q.kind === "likert" || q.kind === "reflection") return "";
  return q.kind === "matching" ? {} : [];
}

/** Defaults for the optional per-kind settings (older content and partial MCP input may lack them). */
export const numericOf = (q: QuestionData) => ({ answer: 0, tolerance: 0, input: "field" as const, min: 0, max: 100, step: 1, unit: "", ...q.numeric });
export const scaleOf = (q: QuestionData) => ({ points: 5, low: "Strongly disagree", high: "Strongly agree", ...q.scale });
export const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
/** Likert and reflection collect a response and are never right or wrong. */
export const isScored = (q: Pick<QuestionData, "kind">) => isScoredKind(q.kind);
const toNumber = (a: Answer | undefined) => (typeof a === "string" && a.trim() !== "" && Number.isFinite(Number(a)) ? Number(a) : null);

export function isAnswered(q: QuestionData, a: Answer | undefined): boolean {
  if (a === undefined) return false;
  if (q.kind === "fill-in") return typeof a === "string" && a.trim().length > 0;
  if (q.kind === "numeric") return toNumber(a) !== null;
  if (q.kind === "likert") return typeof a === "string" && a !== "";
  if (q.kind === "reflection") return typeof a === "string" && wordCount(a) >= Math.max(1, q.minWords ?? 0);
  if (q.kind === "matching") return typeof a === "object" && !Array.isArray(a) && q.pairs.every((p) => a[p.id]);
  if (q.kind === "ordering") return Array.isArray(a) && a.length === q.sequence.length;
  return Array.isArray(a) && a.length > 0;
}

/** Right or wrong. An answered unscored question (likert, reflection) counts as "right" so it's never retried. */
export function gradeQuestion(q: QuestionData, a: Answer | undefined): boolean {
  if (!isAnswered(q, a)) return false;
  switch (q.kind) {
    case "likert":
    case "reflection":
      return true;
    case "hotspot": {
      const sel = new Set(a as string[]);
      const correct = (q.regions ?? []).filter((r) => r.correct).map((r) => r.id);
      return correct.length > 0 && correct.length === sel.size && correct.every((id) => sel.has(id));
    }
    case "numeric": {
      const n = numericOf(q);
      // Float tolerance: 0.1 + 0.2 must equal 0.3.
      return Math.abs(toNumber(a)! - n.answer) <= n.tolerance + 1e-9;
    }
    case "single":
    case "multiple": {
      const sel = new Set(a as string[]);
      const correct = q.choices.filter((c) => c.correct).map((c) => c.id);
      return correct.length > 0 && correct.length === sel.size && correct.every((id) => sel.has(id));
    }
    case "fill-in": {
      const given = norm(a as string, q.caseSensitive);
      return q.answers.some((x) => x.trim() && norm(x, q.caseSensitive) === given);
    }
    case "matching": {
      const m = a as Record<string, string>;
      // Two pairs may share the same match text; choosing either is right.
      const text = new Map(q.pairs.map((p) => [p.id, p.match.trim().toLowerCase()]));
      return q.pairs.every((p) => text.get(m[p.id]!) === text.get(p.id));
    }
    case "ordering": {
      const order = a as string[];
      return q.sequence.every((item, i) => order[i] === item.id);
    }
  }
}

/** Deterministic shuffle (mulberry32 over a string seed), so a re-render never reorders answers. */
export function shuffled<T>(items: readonly T[], seed: string): T[] {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19));
  let t = h >>> 0;
  const rand = () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  // A shuffle that leaves an ordering question already solved isn't a question.
  if (out.length > 1 && out.every((x, i) => x === items[i])) out.push(out.shift()!);
  return out;
}

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

/** Human-readable answer (review screens, LMS reports). */
export function describeAnswer(q: QuestionData, a: Answer | undefined): string {
  if (a === undefined) return "";
  if (q.kind === "fill-in" || q.kind === "reflection") return String(a);
  if (q.kind === "numeric") return String(a) === "" ? "" : `${a}${numericOf(q).unit ? ` ${numericOf(q).unit}` : ""}`;
  if (q.kind === "likert") {
    const s = scaleOf(q);
    return String(a) === "" ? "" : `${a} of ${s.points} (${s.low} → ${s.high})`;
  }
  if (q.kind === "hotspot") return (a as string[]).map((id) => q.regions?.find((r) => r.id === id)?.label ?? "?").join("; ");
  if (q.kind === "matching") return q.pairs.map((p) => `${p.prompt} → ${q.pairs.find((x) => x.id === (a as Record<string, string>)[p.id])?.match ?? "?"}`).join("; ");
  if (q.kind === "ordering") return (a as string[]).map((id) => q.sequence.find((s) => s.id === id)?.text ?? "?").join(" → ");
  return (a as string[]).map((id) => plain(q.choices.find((c) => c.id === id)?.text ?? "")).join("; ");
}

/** The correct answer in the same shape a learner would give it. */
export function correctAnswer(q: QuestionData): Answer {
  if (q.kind === "fill-in") return q.answers.find((x) => x.trim()) ?? "";
  if (q.kind === "numeric") return String(numericOf(q).answer);
  if (q.kind === "likert" || q.kind === "reflection") return "";
  if (q.kind === "hotspot") return (q.regions ?? []).filter((r) => r.correct).map((r) => r.id);
  if (q.kind === "matching") return Object.fromEntries(q.pairs.map((p) => [p.id, p.id]));
  if (q.kind === "ordering") return q.sequence.map((s) => s.id);
  return q.choices.filter((c) => c.correct).map((c) => c.id);
}

export const questionText = (q: QuestionData) => plain(q.question);

/** Choice / pair / item / region ids in authored order (likert: the scale points). */
export function itemIds(q: QuestionData): string[] {
  if (q.kind === "matching") return q.pairs.map((p) => p.id);
  if (q.kind === "ordering") return q.sequence.map((s) => s.id);
  if (q.kind === "hotspot") return (q.regions ?? []).map((r) => r.id);
  if (q.kind === "likert") return Array.from({ length: scaleOf(q).points }, (_, i) => String(i + 1));
  if (q.kind === "single" || q.kind === "multiple") return q.choices.map((c) => c.id);
  return [];
}

/** Numeric questions: the correct range, answer ± tolerance. */
export function numericRange(q: QuestionData): [number, number] | undefined {
  if (q.kind !== "numeric") return undefined;
  const n = numericOf(q);
  return [n.answer - n.tolerance, n.answer + n.tolerance];
}

/** The options a learner chose from, as plain text (LMS reports): choices, regions or scale points. */
export function choiceList(q: QuestionData): { id: string; text: string }[] | undefined {
  if (q.kind === "single" || q.kind === "multiple") return q.choices.map((c) => ({ id: c.id, text: plain(c.text) }));
  if (q.kind === "hotspot") return (q.regions ?? []).map((r) => ({ id: r.id, text: r.label }));
  if (q.kind === "likert") {
    const s = scaleOf(q);
    return itemIds(q).map((id, i) => ({ id, text: i === 0 ? `${id} (${s.low})` : i === s.points - 1 ? `${id} (${s.high})` : id }));
  }
  return undefined;
}

/**
 * The feedback to show once a question is submitted, as rich-text snippets, following
 * the question's feedback mode (Rise's Any response / Correct-Incorrect / By choice).
 * Correct-incorrect also shows the feedback of the choices the learner picked.
 */
export function feedbackFor(q: QuestionData, a: Answer | undefined, result: boolean | undefined): string[] {
  const picked = (q.kind === "single" || q.kind === "multiple") && Array.isArray(a) ? q.choices.filter((c) => a.includes(c.id) && c.feedback).map((c) => c.feedback!) : [];
  const mode = q.feedbackMode ?? "correctness";
  const out: (string | undefined)[] =
    mode === "any"
      ? [q.feedback.any ?? q.feedback.correct]
      : mode === "choice"
        ? picked.length
          ? picked
          : [result ? q.feedback.correct : q.feedback.incorrect]
        : [!isScored(q) ? q.feedback.correct : result ? q.feedback.correct : q.feedback.incorrect, ...picked];
  return out.filter((x): x is string => !!x && x.replace(/<[^>]+>/g, "").trim().length > 0);
}
