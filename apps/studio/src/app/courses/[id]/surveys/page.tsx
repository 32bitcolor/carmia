import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { courseAccess } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { surveyResults } from "@/lib/surveys";

export const metadata = { title: "Survey results" };

/** Anonymous survey responses (Rise's survey results), collected through the course's live packages. */
export default async function SurveyResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if ((await courseAccess(user, id)) === "none") notFound();
  const course = await prisma.course.findUnique({ where: { id }, select: { title: true } });
  if (!course) notFound();
  const results = await surveyResults(id);
  return (
    <AppShell user={user} active="courses">
      <main className="mx-auto max-w-3xl space-y-6 px-6 py-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[13px] text-ink-3">
              <Link href={`/courses/${id}`} className="hover:underline">
                {course.title}
              </Link>
            </p>
            <h1 className="text-[28px] font-bold tracking-tight">Survey results</h1>
            <p className="mt-1 text-sm text-ink-2">Anonymous responses from learners who launched a live package of this course.</p>
          </div>
          {results.length > 0 && (
            <a className="btn-ghost h-9 border border-line px-3 text-[13px]" href={`/api/courses/${id}/surveys`} download>
              Download CSV
            </a>
          )}
        </div>
        {results.length === 0 ? (
          <p className="card p-8 text-center text-sm text-ink-2">
            No survey results yet. Add a Survey block, then publish the course as a live package (Export → LMS package → Live). Responses appear here as learners submit them.
          </p>
        ) : (
          results.map((r) => (
            <section key={r.blockId} className="card space-y-5 p-5" aria-labelledby={`s-${r.blockId}`}>
              <header>
                <h2 id={`s-${r.blockId}`} className="text-lg font-bold">
                  {r.title}
                </h2>
                <p className="text-[13px] text-ink-3">
                  {r.lesson} · {r.responses} response{r.responses === 1 ? "" : "s"}
                </p>
              </header>
              {r.questions.map((q) => {
                const max = Math.max(1, ...(q.tally ?? []).map((t) => t.count));
                return (
                  <div key={q.id} className="space-y-2 border-t border-line pt-4">
                    <h3 className="text-[14px] font-semibold">
                      {q.prompt}
                      {q.required && <span className="text-ink-3"> (required)</span>}
                    </h3>
                    <p className="text-[12.5px] text-ink-3">
                      {q.answered} answered{q.average !== undefined ? ` · average ${q.average}` : ""}
                    </p>
                    {q.tally && (
                      <table className="w-full text-[13px]">
                        <caption className="sr-only">Answers to: {q.prompt}</caption>
                        <thead className="sr-only">
                          <tr>
                            <th>Answer</th>
                            <th>Responses</th>
                          </tr>
                        </thead>
                        <tbody>
                          {q.tally.map((t, i) => (
                            <tr key={i}>
                              <th scope="row" className="w-2/5 py-1 pr-3 text-left font-normal text-ink-2">
                                {t.label}
                              </th>
                              <td className="py-1">
                                <span className="flex items-center gap-2">
                                  <span aria-hidden className="h-2.5 rounded-full bg-accent" style={{ width: `${(t.count / max) * 100}%`, minWidth: t.count ? 6 : 0 }} />
                                  <span className="tabular-nums">{t.count}</span>
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {q.texts &&
                      (q.texts.length ? (
                        <ul className="max-h-80 space-y-2 overflow-auto">
                          {q.texts.map((t, i) => (
                            <li key={i} className="whitespace-pre-wrap rounded-lg border border-line px-3 py-2 text-[13px]">
                              {t}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[13px] text-ink-3">No answers yet.</p>
                      ))}
                  </div>
                );
              })}
            </section>
          ))
        )}
      </main>
    </AppShell>
  );
}
