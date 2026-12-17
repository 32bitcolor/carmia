import "server-only";
import { sentimentFaces, type Course, type SurveyQuestion } from "@courseforge/schema";
import { prisma } from "./db";

const plain = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const SENTIMENT = ["Very negative", "Negative", "Neutral", "Positive", "Very positive"];

export interface SurveyQuestionResult {
  id: string;
  kind: SurveyQuestion["kind"];
  prompt: string;
  required: boolean;
  answered: number;
  /** Scale, sentiment and choice questions: one row per option, in order. */
  tally?: { label: string; count: number }[];
  /** Scale and sentiment: the mean point. */
  average?: number;
  /** Short and long answers, newest first. */
  texts?: string[];
}
export interface SurveyResult {
  blockId: string;
  title: string;
  lesson: string;
  responses: number;
  questions: SurveyQuestionResult[];
}

type Answer = { questionId: string; value: number | string | string[] };

/**
 * Survey results for a course, from its live packages: each survey block as learners last received it
 * (the newest package snapshot that has it), with every anonymous response tallied.
 */
export async function surveyResults(courseId: string): Promise<SurveyResult[]> {
  const pkgs = await prisma.livePackage.findMany({ where: { courseId }, select: { id: true, snapshot: true }, orderBy: { publishedAt: "desc" } });
  const blocks = new Map<string, { title: string; lesson: string; questions: SurveyQuestion[] }>();
  for (const p of pkgs) {
    const course = p.snapshot as unknown as Course;
    for (const l of course?.lessons ?? [])
      for (const b of l.blocks ?? [])
        if (b.type === "survey" && !blocks.has(b.id)) blocks.set(b.id, { title: b.content.title || "Survey", lesson: l.title, questions: b.content.questions });
  }
  if (!blocks.size) return [];
  const rows = await prisma.surveyResponse.findMany({ where: { livePackageId: { in: pkgs.map((p) => p.id) }, blockId: { in: [...blocks.keys()] } }, select: { blockId: true, answers: true }, orderBy: { createdAt: "desc" }, take: 20_000 });
  return [...blocks].map(([blockId, b]) => {
    const mine = rows.filter((r) => r.blockId === blockId).map((r) => r.answers as unknown as Answer[]);
    const questions = b.questions.map((q): SurveyQuestionResult => {
      const values = mine.map((a) => a.find((x) => x.questionId === q.id)?.value).filter((v) => v !== undefined && v !== "" && !(Array.isArray(v) && !v.length));
      const base = { id: q.id, kind: q.kind, prompt: plain(q.prompt) || "Question", required: q.required, answered: values.length };
      if (q.kind === "scale" || q.kind === "sentiment") {
        const faces = q.kind === "sentiment" ? sentimentFaces(q) : [];
        const n = q.kind === "sentiment" ? faces.length : q.points;
        const nums = values.filter((v): v is number => typeof v === "number" && v >= 1 && v <= n);
        const tally = Array.from({ length: n }, (_, i) => ({
          label: q.kind === "sentiment" ? q.labels?.[i]?.trim() || SENTIMENT[faces[i]! - 1]! : `${i + 1}${i === 0 && q.lowLabel ? ` · ${q.lowLabel}` : i === n - 1 && q.highLabel ? ` · ${q.highLabel}` : ""}`,
          count: nums.filter((v) => v === i + 1).length,
        }));
        return { ...base, tally, ...(nums.length && { average: Math.round((nums.reduce((a, v) => a + v, 0) / nums.length) * 10) / 10 }) };
      }
      if (q.kind === "choice" || q.kind === "multi") {
        const picked = values.flatMap((v) => (Array.isArray(v) ? v : [v]));
        return { ...base, tally: q.choices.map((c) => ({ label: c.text, count: picked.filter((v) => v === c.id).length })) };
      }
      return { ...base, texts: values.filter((v): v is string => typeof v === "string").slice(0, 500) };
    });
    return { blockId, title: b.title, lesson: b.lesson, responses: mine.length, questions };
  });
}

/** CSV of the results' free-text and tallies (one row per question option or answer). */
export function surveyCsv(results: SurveyResult[]): string {
  const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  const lines = [["Survey", "Lesson", "Question", "Answer", "Count"].map(q).join(",")];
  for (const r of results)
    for (const x of r.questions) {
      if (x.tally) for (const t of x.tally) lines.push([r.title, r.lesson, x.prompt, t.label, t.count].map(q).join(","));
      for (const t of x.texts ?? []) lines.push([r.title, r.lesson, x.prompt, t, 1].map(q).join(","));
    }
  return lines.join("\r\n");
}
