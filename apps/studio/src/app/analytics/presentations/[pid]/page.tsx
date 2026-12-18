import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { courseAccess } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { checkpointResults } from "@/lib/live-checkpoints";

export const metadata = { title: "Live questions" };

/** How the room answered each live question in one presentation of a deck. */
export default async function PresentationResultsPage({ params }: { params: Promise<{ pid: string }> }) {
  const user = await requireUser();
  const { pid } = await params;
  const p = await prisma.deckPresentation.findUnique({ where: { id: pid }, select: { courseId: true, startedAt: true, course: { select: { title: true } }, user: { select: { name: true } } } });
  if (!p || (await courseAccess(user, p.courseId)) === "none") notFound();
  const results = await checkpointResults(pid);
  return (
    <AppShell user={user} active="analytics">
      <main className="mx-auto max-w-3xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/analytics" className="hover:underline">
              Analytics
            </Link>{" "}
            /{" "}
            <Link href={`/courses/${p.courseId}`} className="hover:underline">
              {p.course.title}
            </Link>
          </p>
          <h1 className="text-[28px] font-bold tracking-tight">Live questions</h1>
          <p className="mt-1 text-sm text-ink-2">
            Presented by {p.user?.name ?? "a former member"} on {p.startedAt.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}. Answers are anonymous.
          </p>
        </div>
        {results.length === 0 ? (
          <p className="card p-8 text-center text-sm text-ink-2">The room wasn&rsquo;t asked anything in this presentation.</p>
        ) : (
          <ol className="space-y-4">
            {results.map((r) => (
              <li key={r.blockId} className="card space-y-3 p-5">
                <div>
                  <h2 className="text-[16px] font-semibold">{r.prompt}</h2>
                  <p className="text-[12.5px] text-ink-3">
                    {r.total} answer{r.total === 1 ? "" : "s"}
                    {r.total > 0 && ` · ${Math.round((r.correct / r.total) * 100)}% right`}
                    {r.multiple && " · choose all that apply"}
                  </p>
                </div>
                <table className="w-full text-[13.5px]">
                  <caption className="sr-only">Answers to: {r.prompt}</caption>
                  <thead className="sr-only">
                    <tr>
                      <th>Choice</th>
                      <th>Picked by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.choices.map((c) => {
                      const pct = r.total ? Math.round((c.count / r.total) * 100) : 0;
                      return (
                        <tr key={c.id}>
                          <th scope="row" className="w-1/2 py-1.5 pr-3 text-left font-normal">
                            {c.text}
                            {c.correct && <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-900">Correct</span>}
                          </th>
                          <td className="py-1.5">
                            <span className="flex items-center gap-2">
                              <span aria-hidden className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/[0.07]">
                                <span className={`block h-full rounded-full ${c.correct ? "bg-emerald-600" : "bg-accent"}`} style={{ width: `${pct}%` }} />
                              </span>
                              <span className="w-20 text-right tabular-nums">
                                {pct}% ({c.count})
                              </span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </li>
            ))}
          </ol>
        )}
      </main>
    </AppShell>
  );
}
