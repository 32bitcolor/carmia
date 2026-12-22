import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { AutoRefresh } from "@/components/capture/AutoRefresh";
import { requireUser } from "@/lib/auth";
import type { CrawlSummary, RunProgress, RunResult } from "@/lib/capture-refresh";
import { RunProgressPanel } from "@/components/capture/RunProgressPanel";
import { prisma } from "@/lib/db";
import { screenCaptureEnabled } from "@/lib/features";
import { captureErrorDetails, captureErrorSummary } from "@/lib/friendly-error";

export const metadata = { title: "Image refresh report" };

const STATUS: Record<string, string> = { pending: "Waiting for review", kept: "Kept", reverted: "Reverted" };
const pct = (d?: number) => (d === undefined ? "" : `${Math.round(d * 1000) / 10}%`);

/** A refresh run's report: what changed in the library, and which courses were updated (and their review). */
export default async function RunReport({ params }: { params: Promise<{ id: string }> }) {
  if (!screenCaptureEnabled()) notFound();
  const user = await requireUser();
  const run = await prisma.captureRun.findUnique({ where: { id: (await params).id }, include: { startedBy: { select: { name: true } }, updates: { orderBy: { createdAt: "asc" } } } });
  if (!run) notFound();
  const results = run.results as RunResult[];
  const titles = new Map((await prisma.course.findMany({ where: { id: { in: run.updates.map((u) => u.courseId) } }, select: { id: true, title: true } })).map((c) => [c.id, c.title]));
  const count = (s: RunResult["status"]) => results.filter((r) => r.status === s).length;
  const running = run.status === "running";
  const crawl = run.trigger === "crawl" ? ((run.scope as { crawl?: CrawlSummary }).crawl ?? null) : null;
  const stats: [string, number][] = crawl
    ? [
        ["Pages found", crawl.found],
        ["New", count("new")],
        ...(crawl.refreshed
          ? ([
              ["Updated", count("changed")],
              ["Unchanged", count("unchanged")],
            ] as [string, number][])
          : ([["Already captured", crawl.alreadyCaptured]] as [string, number][])),
        ["Failed", count("failed")],
      ]
    : [
        ["Checked", results.length],
        ["Changed", count("changed")],
        ["Unchanged", count("unchanged")],
        ["Failed", count("failed")],
        ["Courses updated", new Set(run.updates.map((u) => u.courseId)).size],
      ];
  return (
    <AppShell user={user} active="images">
      {running && <AutoRefresh every={2500} />}
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <Link href="/images/runs" className="text-[13px] text-ink-3 hover:text-ink hover:underline">
            Image refresh runs
          </Link>
          <h1 className="text-[28px] font-bold tracking-tight">{crawl ? "Every page: capture report" : "Refresh report"}</h1>
          <p className="mt-1 text-sm text-ink-2">
            Started {run.startedAt.toLocaleString()} {run.trigger === "scheduled" ? "on schedule" : `by ${run.startedBy.name}`}
          </p>
        </div>

        <RunProgressPanel progress={run.progress as RunProgress} status={run.status} crawl={!!crawl} startedAt={run.startedAt} finishedAt={run.finishedAt} failed={results.filter((r) => r.status === "failed").length} checked={results.length} />

        {crawl && (
          <p className="text-[13px] text-ink-2">
            The crawl followed links only (never buttons), stayed on the app&apos;s allowed domains, and didn&apos;t open sign-out or data-changing links (delete, remove, reset…). Pages with ids (one user, one device…) were captured once as an example.
            {crawl.truncated && " It stopped at the page limit or time limit; run it again with a higher limit, or exclude sections, to find more."}
          </p>
        )}
        <dl className={`grid grid-cols-2 gap-3 ${stats.length > 5 ? "sm:grid-cols-6" : "sm:grid-cols-5"}`}>
          {stats.map(([k, v]) => (
            <div key={k} className="card p-4">
              <dt className="text-[12px] font-semibold text-ink-3">{k}</dt>
              <dd className="mt-1 text-[24px] font-bold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>

        <section aria-labelledby="lib" className="space-y-3">
          <h2 id="lib" className="text-[15px] font-semibold">Image library</h2>
          <ul className="space-y-3">
            {results.map((r, i) => (
              <li key={`${r.recipeId}-${i}`} className="card p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-[14px] font-semibold">
                    {r.name} <span className="font-normal text-ink-3">· {r.profile}</span>
                  </h3>
                  <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${r.status === "changed" || r.status === "new" ? "bg-amber-100 text-amber-900" : r.status === "failed" ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-900"}`}>
                    {r.status === "changed" ? `Changed (${pct(r.diff)})` : r.status === "new" ? "First capture" : r.status === "failed" ? "Failed" : `Unchanged${r.diff !== undefined ? ` (${pct(r.diff)})` : ""}`}
                  </span>
                </div>
                {r.error && (
                  <div className="mt-2 text-[13px]">
                    <p className="text-red-700">{captureErrorSummary(r.error)}</p>
                    <details className="mt-1 text-ink-3">
                      <summary className="cursor-pointer select-none text-[12px] hover:text-ink">Technical details</summary>
                      <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-canvas p-2 font-mono text-[11.5px] text-ink-2">{captureErrorDetails(r.error)}</pre>
                    </details>
                  </div>
                )}
                {r.cleaned?.length ? <p className="mt-1 text-[12px] text-ink-3">Removed first: {r.cleaned.join("; ")}</p> : null}
                {r.debug && (
                  <figure className="mt-3 max-w-2xl">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.debug} alt="Where sign-in stopped (fields blacked out)" className="w-full rounded-md border border-line" />
                    <figcaption className="mt-1 text-[12px] text-ink-3">Where sign-in stopped. Every field is blacked out.</figcaption>
                  </figure>
                )}
                {(r.from || r.to) && (
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {r.from && (
                      <figure>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={r.from} alt={`${r.name}: before`} className="w-full rounded-md border border-line bg-canvas" loading="lazy" />
                        <figcaption className="mt-1 text-[12px] text-ink-3">Before</figcaption>
                      </figure>
                    )}
                    {r.to && (
                      <figure className={r.from ? "" : "sm:col-span-1 max-w-xl"}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={r.to} alt={r.from ? `${r.name}: after` : `${r.name}: screenshot`} className="w-full rounded-md border border-line bg-canvas" loading="lazy" />
                        <figcaption className="mt-1 text-[12px] text-ink-3">{r.from ? "After" : "Screenshot"}</figcaption>
                      </figure>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>

        {!crawl && <section aria-labelledby="courses" className="space-y-3">
          <h2 id="courses" className="text-[15px] font-semibold">Courses updated</h2>
          {run.updates.length === 0 ? (
            <p className="text-sm text-ink-2">{running ? "None yet." : "No courses used the changed images."}</p>
          ) : (
            <div className="card overflow-hidden">
              <table className="w-full text-sm">
                <caption className="sr-only">Courses updated by this run</caption>
                <thead className="border-b border-line bg-canvas text-left text-[12px] font-semibold text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">Course</th>
                    <th scope="col" className="px-4 py-2.5">Image</th>
                    <th scope="col" className="px-4 py-2.5">Where</th>
                    <th scope="col" className="px-4 py-2.5">Review</th>
                  </tr>
                </thead>
                <tbody>
                  {run.updates.map((u) => {
                    const places = u.places as { lessonTitle?: string }[];
                    return (
                      <tr key={u.id} className="border-b border-line last:border-0">
                        <td className="px-4 py-3">
                          <Link href={`/courses/${u.courseId}`} className="font-medium text-accent hover:underline">
                            {titles.get(u.courseId) ?? "Deleted course"}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-ink-2">{u.recipeName}</td>
                        <td className="px-4 py-3 text-ink-2">{[...new Set(places.map((p) => p.lessonTitle ?? "Course settings"))].join(", ")}</td>
                        <td className="px-4 py-3 text-ink-2">{STATUS[u.status] ?? u.status}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>}
      </main>
    </AppShell>
  );
}
