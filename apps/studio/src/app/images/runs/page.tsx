import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireUser } from "@/lib/auth";
import type { RunResult } from "@/lib/capture-refresh";
import { prisma } from "@/lib/db";
import { screenCaptureEnabled } from "@/lib/features";

export const metadata = { title: "Image refresh runs" };

/** A run "finishes" even when every screenshot failed; say what actually happened. */
function runStatus(status: string, res: RunResult[]) {
  const failed = res.filter((x) => x.status === "failed").length;
  const [label, tone] =
    status === "running" || status === "queued"
      ? ["Running", "bg-sky-100 text-sky-900"]
      : status === "failed" || (res.length > 0 && failed === res.length)
        ? ["Failed", "bg-red-100 text-red-800"]
        : failed
          ? [`${failed} failed`, "bg-amber-100 text-amber-900"]
          : ["Done", "bg-emerald-100 text-emerald-900"];
  return <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${tone}`}>{label}</span>;
}

export default async function RunsPage() {
  if (!screenCaptureEnabled()) notFound();
  const user = await requireUser();
  const runs = await prisma.captureRun.findMany({ orderBy: { startedAt: "desc" }, take: 50, include: { startedBy: { select: { name: true } }, _count: { select: { updates: true } } } });
  return (
    <AppShell user={user} active="images">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <Link href="/images" className="text-[13px] text-ink-3 hover:text-ink hover:underline">
            Images
          </Link>
          <h1 className="text-[28px] font-bold tracking-tight">Image refresh runs</h1>
          <p className="mt-1 text-sm text-ink-2">Each run captures screenshots again, keeps the ones that changed as new versions, and updates the courses that use them for review.</p>
        </div>
        {runs.length === 0 ? (
          <p className="card p-8 text-center text-sm text-ink-2">No runs yet.</p>
        ) : (
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <caption className="sr-only">Refresh runs</caption>
              <thead className="border-b border-line bg-canvas text-left text-[12px] font-semibold text-ink-2">
                <tr>
                  <th scope="col" className="px-4 py-2.5">Started</th>
                  <th scope="col" className="px-4 py-2.5">By</th>
                  <th scope="col" className="px-4 py-2.5">Screenshots</th>
                  <th scope="col" className="px-4 py-2.5">Changed</th>
                  <th scope="col" className="px-4 py-2.5">Course updates</th>
                  <th scope="col" className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => {
                  const res = r.results as RunResult[];
                  return (
                    <tr key={r.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-3">
                        <Link href={`/images/runs/${r.id}`} className="font-medium text-accent hover:underline">
                          {r.startedAt.toLocaleString()}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-ink-2">{r.trigger === "scheduled" ? "Schedule" : r.trigger === "crawl" ? `${r.startedBy.name} (every page)` : r.startedBy.name}</td>
                      <td className="px-4 py-3 text-ink-2">{res.length}</td>
                      <td className="px-4 py-3 text-ink-2">{res.filter((x) => x.status === "changed").length}</td>
                      <td className="px-4 py-3 text-ink-2">{r._count.updates}</td>
                      <td className="px-4 py-3">{runStatus(r.status, res)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </AppShell>
  );
}
