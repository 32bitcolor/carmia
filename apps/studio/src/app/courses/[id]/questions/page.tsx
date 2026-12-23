import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { courseAccess } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { questionResults } from "@/lib/question-results";
import { percent } from "@/lib/format";

export const metadata = { title: "Question results" };

const LABEL: Record<string, string> = { web: "Share link", lti: "LMS link (LTI)", scorm12: "SCORM 1.2", scorm2004: "SCORM 2004", xapi: "xAPI", cmi5: "cmi5" };

/** How learners did on each knowledge check and quiz question (Rise's question analytics), most-missed first. */
export default async function QuestionResultsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ link?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if ((await courseAccess(user, id)) === "none") notFound();
  const course = await prisma.course.findUnique({ where: { id }, select: { title: true } });
  if (!course) notFound();
  const links = await prisma.livePackage.findMany({ where: { courseId: id }, select: { id: true, title: true, standard: true }, orderBy: { publishedAt: "desc" } });
  const wanted = (await searchParams).link;
  const link = links.find((l) => l.id === wanted)?.id;
  const r = await questionResults(id, link);
  return (
    <AppShell user={user} active="analytics">
      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[13px] text-ink-3">
              <Link href={`/courses/${id}`} className="hover:underline">
                {course.title}
              </Link>
            </p>
            <h1 className="text-[28px] font-bold tracking-tight">Question results</h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-2">How learners did on each knowledge check and quiz question, from share links and live packages. Anonymous. The questions learners miss most come first.</p>
          </div>
          {r.questions.length > 0 && (
            <a className="btn-ghost h-9 border border-line px-3 text-[13px]" href={`/api/courses/${id}/questions${link ? `?link=${link}` : ""}`} download>
              Download CSV
            </a>
          )}
        </div>

        {links.length > 1 && (
          <nav aria-label="Which link" className="flex flex-wrap gap-1.5 text-[13px]">
            {[{ id: undefined, title: "All links" }, ...links].map((l) => (
              <Link
                key={l.id ?? "all"}
                href={`/courses/${id}/questions${l.id ? `?link=${l.id}` : ""}`}
                aria-current={link === l.id ? "page" : undefined}
                className={`rounded-full border px-3 py-1 ${link === l.id ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink-3"}`}
              >
                {l.title}
                {"standard" in l && <span className="ml-1 opacity-70">· {LABEL[l.standard] ?? l.standard}</span>}
              </Link>
            ))}
          </nav>
        )}

        {r.questions.length === 0 ? (
          <p className="card p-8 text-center text-sm text-ink-2">
            No answers yet. Share the course (Export → Share link) or publish it as a live LMS package, and results appear here as learners answer knowledge checks and quiz questions.
          </p>
        ) : (
          <>
            <p className="text-[13px] text-ink-2">
              {r.learners} learner{r.learners === 1 ? "" : "s"} · {r.answers} answer{r.answers === 1 ? "" : "s"} · {r.questions.length} question{r.questions.length === 1 ? "" : "s"}
            </p>
            <ol className="space-y-3">
              {r.questions.map((q) => {
                const tone = q.firstTry < 0.5 ? "bg-red-600" : q.firstTry < 0.75 ? "bg-amber-500" : "bg-emerald-600";
                const where = q.lessonId ? `/courses/${id}?lesson=${q.lessonId}${q.blockId ? `&block=${q.blockId}` : ""}` : `/courses/${id}`;
                return (
                  <li key={q.questionId} className="card grid grid-cols-1 gap-3 p-4 md:grid-cols-[1fr_220px]">
                    <div className="min-w-0 space-y-1.5">
                      <p className="text-[12px] text-ink-3">
                        {q.source === "quiz" ? "Quiz" : "Knowledge check"}
                        {q.lesson && ` · ${q.lesson}`}
                        {q.bank && ` · from bank “${q.bank}”`}
                      </p>
                      <h2 className="text-[15px] font-semibold">{q.prompt}</h2>
                      {q.topWrong && (
                        <p className="text-[13px] text-ink-2">
                          Most-picked wrong answer: <b className="font-semibold text-ink">{q.topWrong.answer}</b>{" "}
                          <span className="text-ink-3">
                            ({q.topWrong.count}×, {percent(q.topWrong.ofWrong)} of wrong answers)
                          </span>
                        </p>
                      )}
                      {q.confidentlyWrong > 0 && (
                        <p className="text-[12.5px] text-ink-3">
                          {q.confidentlyWrong} learner{q.confidentlyWrong === 1 ? " was" : "s were"} certain and wrong on the first try.
                        </p>
                      )}
                      <Link href={where} className="inline-block text-[13px] font-semibold text-accent hover:underline">
                        Open in editor
                      </Link>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 self-start text-[12.5px]">
                      <dt className="col-span-2 flex items-center justify-between text-ink-2">
                        Right first try <span className="text-[15px] font-bold tabular-nums text-ink">{percent(q.firstTry)}</span>
                      </dt>
                      <dd className="col-span-2 mb-1 h-2 overflow-hidden rounded-full bg-black/[0.07]" aria-hidden>
                        <span className={`block h-full rounded-full ${tone}`} style={{ width: percent(q.firstTry) }} />
                      </dd>
                      <dt className="text-ink-3">Right eventually</dt>
                      <dd className="text-right tabular-nums">{percent(q.eventually)}</dd>
                      <dt className="text-ink-3">Learners</dt>
                      <dd className="text-right tabular-nums">{q.learners}</dd>
                      <dt className="text-ink-3">Answers</dt>
                      <dd className="text-right tabular-nums">{q.attempts}</dd>
                    </dl>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </main>
    </AppShell>
  );
}
