import "server-only";
import type { Course } from "@courseforge/schema";
import { prisma } from "./db";

const plain = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

export interface QuestionResult {
  questionId: string;
  prompt: string;
  /** Where it is: a knowledge check (or interactive video) block, or a quiz lesson. */
  source: "kc" | "quiz";
  lessonId: string | null;
  lesson: string;
  blockId: string | null;
  /** Drawn from a question bank (so it can appear in several places). */
  bank?: string;
  learners: number;
  attempts: number;
  /** Share of learners right on their first try, 0..1. */
  firstTry: number;
  /** Share of learners right on some try, 0..1. */
  eventually: number;
  /** The wrong answer learners gave most, and how many of the wrong answers it was. */
  topWrong?: { answer: string; count: number; ofWrong: number };
  /** First tries that were wrong although the learner said they were certain. */
  confidentlyWrong: number;
}

export interface QuestionResults {
  learners: number;
  answers: number;
  questions: QuestionResult[];
}

type Where = { prompt: string; source: "kc" | "quiz"; lessonId: string; lesson: string; blockId: string | null; bank?: string };

/** Every question learners can meet in a course, with where it is. Later snapshots don't overwrite earlier finds. */
function catalog(course: Course, into: Map<string, Where>) {
  const banks = new Map((course.banks ?? []).map((b) => [b.id, b]));
  const add = (id: string | undefined, w: Where) => id && !into.has(id) && into.set(id, w);
  for (const l of course.lessons ?? []) {
    for (const b of l.blocks ?? []) {
      const c = b.content as Record<string, unknown>;
      if (b.type === "knowledge-check") {
        const bank = typeof c.bankId === "string" ? banks.get(c.bankId) : undefined;
        if (bank) for (const q of bank.questions) add(q.id, { prompt: plain(q.question ?? ""), source: "kc", lessonId: l.id, lesson: l.title, blockId: b.id, bank: bank.title });
        else add((c.id as string | undefined) ?? b.id, { prompt: plain(String(c.question ?? "")), source: "kc", lessonId: l.id, lesson: l.title, blockId: b.id });
      }
      if (b.type === "interactive-video")
        for (const q of (c.questions as { id: string; question?: string }[] | undefined) ?? []) add(q.id, { prompt: plain(q.question ?? ""), source: "kc", lessonId: l.id, lesson: l.title, blockId: b.id });
    }
    if (l.type === "quiz" && l.quiz) {
      for (const q of l.quiz.questions) add(q.id, { prompt: plain(q.question ?? ""), source: "quiz", lessonId: l.id, lesson: l.title, blockId: null });
      for (const d of l.quiz.draws) {
        const bank = banks.get(d.bankId);
        for (const q of bank?.questions ?? []) add(q.id, { prompt: plain(q.question ?? ""), source: "quiz", lessonId: l.id, lesson: l.title, blockId: null, bank: bank!.title });
      }
    }
  }
}

/**
 * How learners did on each knowledge check and quiz question (Rise's question analytics), from the
 * course's share links and live packages, or one of them. Most-missed first: by first-try success.
 */
export async function questionResults(courseId: string, packageId?: string): Promise<QuestionResults> {
  const pkgs = await prisma.livePackage.findMany({ where: { courseId, ...(packageId && { id: packageId }) }, select: { id: true, snapshot: true }, orderBy: { publishedAt: "desc" } });
  if (!pkgs.length) return { learners: 0, answers: 0, questions: [] };
  const where = new Map<string, Where>();
  for (const p of pkgs) catalog(p.snapshot as unknown as Course, where);
  const rows = await prisma.answerEvent.findMany({
    where: { livePackageId: { in: pkgs.map((p) => p.id) } },
    select: { livePackageId: true, session: true, questionId: true, lessonId: true, blockId: true, source: true, correct: true, attempt: true, prompt: true, response: true, confidence: true },
    orderBy: { createdAt: "asc" },
    take: 200_000,
  });
  const by = new Map<string, typeof rows>();
  for (const r of rows) by.set(r.questionId, [...(by.get(r.questionId) ?? []), r]);
  const learners = new Set(rows.map((r) => `${r.livePackageId}:${r.session}`));
  const questions = [...by].map(([questionId, list]): QuestionResult => {
    const w = where.get(questionId);
    const last = list[list.length - 1]!;
    const perLearner = new Map<string, { first?: boolean; any: boolean }>();
    for (const r of list) {
      const k = `${r.livePackageId}:${r.session}`;
      const s = perLearner.get(k) ?? { any: false };
      if (r.attempt === 1) s.first = r.correct;
      s.any ||= r.correct;
      perLearner.set(k, s);
    }
    const firsts = [...perLearner.values()].filter((s) => s.first !== undefined);
    const wrong = list.filter((r) => !r.correct && r.response);
    const counts = new Map<string, number>();
    for (const r of wrong) counts.set(r.response, (counts.get(r.response) ?? 0) + 1);
    const top = [...counts].sort((a, b) => b[1] - a[1])[0];
    return {
      questionId,
      prompt: w?.prompt || last.prompt || "Question",
      source: w?.source ?? (last.source === "quiz" ? "quiz" : "kc"),
      lessonId: w?.lessonId ?? last.lessonId,
      lesson: w?.lesson ?? "",
      blockId: w ? w.blockId : last.blockId,
      ...(w?.bank && { bank: w.bank }),
      learners: perLearner.size,
      attempts: list.length,
      firstTry: firsts.length ? firsts.filter((s) => s.first).length / firsts.length : 0,
      eventually: perLearner.size ? [...perLearner.values()].filter((s) => s.any).length / perLearner.size : 0,
      ...(top && { topWrong: { answer: top[0], count: top[1], ofWrong: top[1] / wrong.length } }),
      confidentlyWrong: list.filter((r) => r.attempt === 1 && !r.correct && r.confidence === 3).length,
    };
  });
  questions.sort((a, b) => a.firstTry - b.firstTry || b.learners - a.learners);
  return { learners: learners.size, answers: rows.length, questions };
}

/** CSV of the results, one row per question. */
export function questionCsv(r: QuestionResults): string {
  const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  const pct = (n: number) => Math.round(n * 100);
  const lines = [["Question", "Where", "Lesson", "Learners", "Answers", "Right first try %", "Right eventually %", "Most-picked wrong answer", "Times picked", "Confidently wrong"].map(q).join(",")];
  for (const x of r.questions)
    lines.push([x.prompt, x.source === "quiz" ? "Quiz" : "Knowledge check", x.lesson, x.learners, x.attempts, pct(x.firstTry), pct(x.eventually), x.topWrong?.answer ?? "", x.topWrong?.count ?? "", x.confidentlyWrong].map(q).join(","));
  return lines.join("\r\n");
}
