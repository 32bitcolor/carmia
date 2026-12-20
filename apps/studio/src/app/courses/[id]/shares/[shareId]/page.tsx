import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { shareResults } from "@/lib/share-links";

export const metadata = { title: "Share link results" };

const STATUS: Record<string, { label: string; cls: string }> = {
  completed: { label: "Completed", cls: "bg-emerald-100 text-emerald-900" },
  passed: { label: "Passed", cls: "bg-emerald-100 text-emerald-900" },
  failed: { label: "Failed", cls: "bg-red-100 text-red-800" },
  incomplete: { label: "In progress", cls: "bg-canvas text-ink-2" },
};
const pct = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
const when = (d: Date | null) => (d ? d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "–");

/** Rise's share-link analytics: views, completion against the expected audience, scores, and each learner. */
export default async function ShareResultsPage({ params }: { params: Promise<{ id: string; shareId: string }> }) {
  const user = await requireUser();
  const { id, shareId } = await params;
  const r = await shareResults(user, shareId).catch(() => null);
  if (!r || r.courseId !== id) notFound();
  const course = await prisma.course.findUnique({ where: { id }, select: { title: true } });
  const stat = (label: string, value: string | number, note?: string) => (
    <div className="card p-4">
      <p className="text-[12px] font-semibold text-ink-2">{label}</p>
      <p className="mt-1 text-[26px] font-bold tabular-nums tracking-tight">{value}</p>
      {note && <p className="text-[12px] text-ink-3">{note}</p>}
    </div>
  );
  return (
    <AppShell user={user} active="analytics">
      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] text-ink-3">
              <Link href={`/courses/${id}`} className="hover:underline">
                {course?.title ?? "Course"}
              </Link>{" "}
              ·{" "}
              <Link href="/analytics" className="hover:underline">
                Analytics
              </Link>
            </p>
            <h1 className="text-[28px] font-bold tracking-tight">{r.lti ? "LMS link results" : "Share link results"}</h1>
            <p className="mt-1 truncate font-mono text-[12.5px] text-ink-2">
              {r.url} · {r.status === "live" ? "live" : r.status === "expired" ? "expired" : "turned off"}
            </p>
          </div>
          {r.rows.length > 0 && (
            <a className="btn-ghost h-9 border border-line px-3 text-[13px]" href={`/api/courses/${id}/shares/${shareId}`} download>
              Download CSV
            </a>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stat("Views", r.views, "times the course was opened")}
          {stat("Learners", r.learners, r.lti ? "named by the LMS" : r.guestbook === "off" ? "one per browser" : "from the guestbook")}
          {stat("Completion rate", pct(r.completionRate), r.expectedAudience ? `${r.finished} of ${r.expectedAudience} expected` : `${r.finished} of ${r.learners} who started`)}
          {stat("Average score", r.avgScore === null ? "–" : `${r.avgScore}%`, r.passed + r.failed ? `${r.passed} passed · ${r.failed} failed` : undefined)}
        </div>
        <section className="card overflow-hidden" aria-labelledby="learners">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
            <h2 id="learners" className="text-sm font-bold">
              Learners
            </h2>
            {r.guestbook === "email" && !r.showsEmails && <p className="text-[12px] text-ink-3">Emails are shown to owners and whoever made the link.</p>}
          </div>
          {r.rows.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-ink-3">Nobody has opened this link yet. Results appear as learners work through the course.</p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-canvas text-left text-[12px] text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Learner
                    </th>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-semibold">
                      Progress
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-semibold">
                      Score
                    </th>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Started
                    </th>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Last active
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {r.rows.map((x, i) => (
                    <tr key={i} className="border-t border-line">
                      <th scope="row" className="px-4 py-2 text-left font-normal">
                        <span className="font-semibold">{x.name ?? "Anonymous"}</span>
                        {x.email && <span className="block text-[12px] text-ink-3">{x.email}</span>}
                      </th>
                      <td className="px-4 py-2">
                        <span className={`rounded px-1.5 py-0.5 text-[11.5px] font-semibold ${STATUS[x.status]?.cls ?? ""}`}>{STATUS[x.status]?.label ?? x.status}</span>
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">{pct(x.progress)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{x.score === null ? "–" : `${x.score}%`}</td>
                      <td className="px-4 py-2 whitespace-nowrap text-ink-2">{when(x.startedAt)}</td>
                      <td className="px-4 py-2 whitespace-nowrap text-ink-2">{when(x.lastActiveAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <p className="text-[12.5px] text-ink-3">
          How learners did on each question:{" "}
          <Link href={`/courses/${id}/questions?link=${shareId}`} className="underline underline-offset-2">
            question results
          </Link>
          . Survey answers from this link are in the course's{" "}
          <Link href={`/courses/${id}/surveys`} className="underline underline-offset-2">
            survey results
          </Link>
          .
        </p>
      </main>
    </AppShell>
  );
}
