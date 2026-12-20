import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { requireUser } from "@/lib/auth";
import { analyticsOverview, presentations } from "@/lib/analytics";

export const metadata = { title: "Analytics" };

const pct = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
const when = (d: Date | null) => (d ? d.toLocaleDateString(undefined, { dateStyle: "medium" }) : "–");

export default async function AnalyticsPage() {
  const user = await requireUser();
  const [a, shows] = await Promise.all([analyticsOverview(user), presentations(user)]);
  const t = a.totals;
  const stat = (label: string, value: string | number, note?: string) => (
    <div className="card p-4">
      <p className="text-[12px] font-semibold text-ink-2">{label}</p>
      <p className="mt-1 text-[26px] font-bold tabular-nums tracking-tight">{value}</p>
      {note && <p className="text-[12px] text-ink-3">{note}</p>}
    </div>
  );
  return (
    <AppShell user={user} active="analytics">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Analytics</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">How learners are doing with your courses, from share links and live LMS packages. Full LMS packages report only to their LMS, so they aren't counted here.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stat("Learners", t.learners, `${t.recentLearners} started in the last ${a.days} days`)}
          {stat("Completion rate", pct(t.completionRate), `${t.finished} finished`)}
          {stat("Average score", t.avgScore === null ? "–" : `${t.avgScore}%`, "best quiz score per learner")}
          {stat("Survey responses", t.surveyResponses, `${t.recentSurveyResponses} in the last ${a.days} days`)}
        </div>
        <section className="card overflow-hidden" aria-labelledby="deliveries">
          <div className="border-b border-line px-4 py-3">
            <h2 id="deliveries" className="text-sm font-bold">
              Share links and live packages
            </h2>
          </div>
          {a.deliveries.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-ink-3">
              Nothing to show yet. Share a course with <b>Export → Share link</b>, or publish it as a live LMS package, and results appear here as learners work through it.
            </p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-canvas text-left text-[12px] text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Course
                    </th>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Shared as
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-semibold">
                      Views
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-semibold">
                      Learners
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-semibold">
                      Completion
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-semibold">
                      Avg score
                    </th>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Last active
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {a.deliveries.map((d) => (
                    <tr key={d.id} className="border-t border-line">
                      <th scope="row" className="px-4 py-2 text-left font-normal">
                        <Link href={`/courses/${d.courseId}`} className="font-semibold hover:underline">
                          {d.courseTitle}
                        </Link>
                      </th>
                      <td className="px-4 py-2">
                        {d.kind === "share" ? (
                          <Link href={`/courses/${d.courseId}/shares/${d.id}`} className="inline-flex min-h-6 items-center underline underline-offset-2">
                            {d.label}
                          </Link>
                        ) : (
                          d.label
                        )}
                        {d.status !== "live" && <span className="ml-1.5 text-[12px] text-ink-3">({d.status === "off" ? "turned off" : "expired"})</span>}
                        <Link href={`/courses/${d.courseId}/questions?link=${d.id}`} className="flex min-h-6 w-fit items-center text-[12px] text-accent hover:underline">
                          Question results
                        </Link>
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">{d.views}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{d.learners}</td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {pct(d.completionRate)}
                        <span className="block text-[11.5px] text-ink-3">{d.expectedAudience ? `${d.finished} of ${d.expectedAudience}` : `${d.finished} of ${d.learners}`}</span>
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">{d.avgScore === null ? "–" : `${d.avgScore}%`}</td>
                      <td className="px-4 py-2 whitespace-nowrap text-ink-2">{when(d.lastActiveAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card overflow-hidden" aria-labelledby="presented">
          <div className="border-b border-line px-4 py-3">
            <h2 id="presented" className="text-sm font-bold">
              Presented live
            </h2>
            <p className="mt-0.5 text-[12px] text-ink-3">Training Decks shown with the Present button: who presented, when, for how long, how far they got and how the room answered live questions.</p>
          </div>
          {shows.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-ink-3">
              No live sessions yet. Open a Training Deck and choose <b>Present</b>; sessions of a minute or more appear here.
            </p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-canvas text-left text-[12px] text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Deck
                    </th>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Presenter
                    </th>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Date
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-semibold">
                      Length
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-semibold">
                      Slides shown
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shows.map((p) => (
                    <tr key={p.id} className="border-t border-line">
                      <th scope="row" className="px-4 py-2 text-left font-normal">
                        <Link href={`/courses/${p.courseId}`} className="font-semibold hover:underline">
                          {p.courseTitle}
                        </Link>
                      </th>
                      <td className="px-4 py-2">
                        {p.presenter}
                        {p.presenterView && <span className="block text-[11.5px] text-ink-3">with presenter view</span>}
                        {p.checkpoints > 0 && (
                          <Link href={`/analytics/presentations/${p.id}`} className="flex min-h-6 w-fit items-center text-[12px] text-accent hover:underline">
                            {p.checkpoints} live question{p.checkpoints === 1 ? "" : "s"} · {p.answers} answer{p.answers === 1 ? "" : "s"}
                          </Link>
                        )}
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap text-ink-2">{p.startedAt.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{p.minutes < 60 ? `${p.minutes} min` : `${Math.floor(p.minutes / 60)} h ${p.minutes % 60} min`}</td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {p.seen} of {p.slides}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </AppShell>
  );
}
