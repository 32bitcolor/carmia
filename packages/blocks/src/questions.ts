import type { Question } from "@courseforge/schema";

/** The question fields grading needs (knowledge-check content and quiz questions both fit). */
export type QuestionData = Pick<Question, "kind" | "question" | "choices" | "answers" | "caseSensitive" | "pairs" | "sequence" | "feedback"> & { id?: string; image?: Question["image"] };

/**
 * A learner's answer:
 *   single / multiple → selected choice ids
 *   fill-in           → the typed text
 *   matching          → { pairId: id of the pair whose `match` was chosen }
 *   ordering          → item ids in the learner's order
 */
export type Answer = string[] | string | Record<string, string>;

const norm = (s: string, caseSensitive: boolean) => {
  const t = s.normalize("NFKC").trim().replace(/\s+/g, " ").replace(/[.!?]+$/, "");
  return caseSensitive ? t : t.toLocaleLowerCase();
};

/** Where a learner starts: nothing chosen, or (ordering) the items shuffled, which is itself a valid answer. */
export function initialAnswer(q: QuestionData, seed: string): Answer {
  if (q.kind === "ordering") return shuffled(q.sequence, `${seed}:o`).map((s) => s.id);
  return q.kind === "fill-in" ? "" : q.kind === "matching" ? {} : [];
}

export function isAnswered(q: QuestionData, a: Answer | undefined): boolean {
  if (a === undefined) return false;
  if (q.kind === "fill-in") return typeof a === "string" && a.trim().length > 0;
  if (q.kind === "matching") return typeof a === "object" && !Array.isArray(a) && q.pairs.every((p) => a[p.id]);
  if (q.kind === "ordering") return Array.isArray(a) && a.length === q.sequence.length;
  return Array.isArray(a) && a.length > 0;
}

export function gradeQuestion(q: QuestionData, a: Answer | undefined): boolean {
  if (!isAnswered(q, a)) return false;
  switch (q.kind) {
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
  if (q.kind === "fill-in") return String(a);
  if (q.kind === "matching") return q.pairs.map((p) => `${p.prompt} → ${q.pairs.find((x) => x.id === (a as Record<string, string>)[p.id])?.match ?? "?"}`).join("; ");
  if (q.kind === "ordering") return (a as string[]).map((id) => q.sequence.find((s) => s.id === id)?.text ?? "?").join(" → ");
  return (a as string[]).map((id) => plain(q.choices.find((c) => c.id === id)?.text ?? "")).join("; ");
}

/** The correct answer in the same shape a learner would give it. */
export function correctAnswer(q: QuestionData): Answer {
  if (q.kind === "fill-in") return q.answers.find((x) => x.trim()) ?? "";
  if (q.kind === "matching") return Object.fromEntries(q.pairs.map((p) => [p.id, p.id]));
  if (q.kind === "ordering") return q.sequence.map((s) => s.id);
  return q.choices.filter((c) => c.correct).map((c) => c.id);
}

export const questionText = (q: QuestionData) => plain(q.question);

/** Choice / pair / item ids in authored order. */
export const itemIds = (q: QuestionData): string[] => (q.kind === "matching" ? q.pairs.map((p) => p.id) : q.kind === "ordering" ? q.sequence.map((s) => s.id) : q.choices.map((c) => c.id));
