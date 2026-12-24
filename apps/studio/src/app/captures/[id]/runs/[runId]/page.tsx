import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleAlert, CircleCheck, CircleDashed, CircleMinus, RefreshCw } from "lucide-react";
import { cancelServerRunAction } from "@/app/captures/actions";
import { AppShell } from "@/components/AppShell";
import { RunRefresh } from "@/components/captures/RunRefresh";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { screensReport } from "@/lib/capture-report";
import { courseNamer } from "@/lib/named-courses";
import { countsOf, itemsOf, type ItemState } from "@/lib/server-recapture-runs";

export const metadata = { title: "Server recapture" };

const STATES: Record<ItemState, { label: string; tone: string; icon: typeof CircleCheck }> = {
  waiting: { label: "Waiting", tone: "text-ink-3", icon: CircleDashed },
  changed: { label: "Changed", tone: "text-accent", icon: RefreshCw },
  unchanged: { label: "No change", tone: "text-emerald-700", icon: CircleCheck },
  failed: { label: "Not recaptured", tone: "text-red-700", icon: CircleAlert },
  skipped: { label: "Skipped", tone: "text-ink-2", icon: CircleMinus },
};
const s = (n: number) => (n === 1 ? "" : "s");

export default async function RunPage({ params }: { params: Promise<{ id: string; runId: string }> }) {
  const { id, runId } = await params;
  const user = await requireUser();
  const run = await prisma.serverRecaptureRun.findUnique({ where: { id: runId }, include: { startedBy: { select: { name: true } }, collection: { select: { id: true, name: true, deletedAt: true, appConnection: { select: { id: true, name: true } } } } } });
  if (!run || run.collectionId !== id || run.collection.deletedAt) notFound();
  const items = itemsOf(run);
  const c = countsOf(items);
  const going = run.status === "running";
  // Which courses each changed screen is used in: that's who's waiting for it.
  const name = await courseNamer(user);
  const uses = new Map(c.changed ? (await screensReport({ collectionId: id })).map((r) => [r.id, name(r.courses)] as const) : []);
  const app = run.collection.appConnection;
  return (
    <AppShell user={user} active="captures">
      {going && <RunRefresh />}
      <main className="mx-auto max-w-4xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/captures" className="underline underline-offset-2">
              Captures
            </Link>{" "}
            /{" "}
            <Link href={`/captures/${id}`} className="underline underline-offset-2">
              {run.collection.name}
            </Link>
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight">Server recapture</h1>
          <p className="mt-1 text-sm text-ink-2">
            {run.trigger === "schedule" ? "Started by the schedule" : `Started by ${run.startedBy.name}`} {timeAgo(run.startedAt)}
            {app ? `, in ${app.name}` : ""}.
          </p>
        </div>

        <section className="space-y-3 rounded-2xl border border-line bg-white p-5 shadow-sm" aria-labelledby="run-sum">
          <div role="status" aria-live="polite">
            <h2 id="run-sum" className="text-[15px] font-semibold">
              {going ? `Recapturing: ${c.done} of ${c.total} done` : run.status === "stopped" ? "Stopped before the end" : run.status === "canceled" ? "Stopped" : c.changed ? `${c.changed} screen${s(c.changed)} changed` : c.failed ? `Nothing changed in the ${c.unchanged} screen${s(c.unchanged)} Carmia could reach` : "Nothing has changed"}
            </h2>
          </div>
          {going && <progress className="h-2 w-full accent-accent" max={c.total} value={c.done} aria-label="Screens done" />}
          <p className="text-[13.5px] text-ink-2">
            {[c.changed && `${c.changed} changed`, c.unchanged && `${c.unchanged} with no change`, c.failed && `${c.failed} not recaptured`, c.skipped && `${c.skipped} skipped`, c.waiting && !going && `${c.waiting} not reached`].filter(Boolean).join(", ") || (going ? "Starting…" : "")}
            {going && ". You can leave this page: it carries on, and you'll get a notification."}
          </p>
          {run.note && !going && <p className="text-[13.5px] text-ink-2">{run.note}</p>}
          <div className="flex flex-wrap gap-2">
            {c.changed > 0 && (
              <Link href={`/captures/${id}/recapture`} className="btn-primary h-9">
                Review changed screens
              </Link>
            )}
            {run.status === "stopped" && app && user.role !== "VIEWER" && (
              <Link href={`/captures/connections/${app.id}?connect=1`} className="btn-ghost h-9 border border-line">
                Reconnect {app.name}
              </Link>
            )}
            {going && user.role !== "VIEWER" && (
              <form action={cancelServerRunAction}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="run" value={run.id} />
                <button className="btn-ghost h-9 border border-line">Stop</button>
              </form>
            )}
          </div>
        </section>

        <ol className="divide-y divide-line rounded-2xl border border-line bg-white" aria-label="Screens">
          {items.map((i) => {
            const st = STATES[i.state];
            const { courses, others } = uses.get(i.id) ?? { courses: [], others: 0 };
            const used = [...courses.map((x) => x.title), ...(others ? [`${others} course${s(others)} you can't open`] : [])];
            return (
              <li key={i.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3.5">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-canvas text-[12px] font-bold text-ink-2">{i.position}</span>
                <div className="min-w-[12rem] flex-1 space-y-1">
                  <Link href={`/captures/${id}/${i.id}`} className="text-[14px] font-semibold break-words underline-offset-2 hover:underline">
                    {i.name}
                  </Link>
                  {i.note && <p className="text-[13px] text-ink-2">{i.note}</p>}
                  {i.state === "changed" && (
                    <p className="text-[13px] text-ink-2">
                      {i.lost ? `${i.lost} edit${s(i.lost)} couldn't be carried over. ` : ""}
                      {i.missing ? `${i.missing} file${s(i.missing)} couldn't be copied. ` : ""}
                      {used.length ? `Used in ${used.join(", ")}.` : "Not used in a course."}
                    </p>
                  )}
                  {i.picture && (
                    <details className="text-[13px]">
                      <summary className="cursor-pointer font-medium text-ink-2">See where it stopped</summary>
                      <img src={`/api/captures/assets/${i.picture}`} alt={`The app where Carmia stopped on the way to “${i.name}”`} className="mt-2 max-h-96 w-auto max-w-full rounded-lg border border-line" loading="lazy" />
                    </details>
                  )}
                </div>
                <span className={`flex items-center gap-1.5 text-[13px] font-semibold ${st.tone}`}>
                  <st.icon className="size-4" aria-hidden="true" /> {st.label}
                </span>
                {user.role !== "VIEWER" && i.state === "changed" && (
                  <Link href={`/captures/${id}/${i.id}/recapture`} className="btn-ghost h-8 border border-line px-2.5 text-[13px]" aria-label={`Compare ${i.name}`}>
                    Compare
                  </Link>
                )}
                {user.role !== "VIEWER" && i.state === "failed" && run.status !== "stopped" && (
                  <Link href={`/captures/${id}/capture?recapture=${i.id}`} className="btn-ghost h-8 border border-line px-2.5 text-[13px]" aria-label={`Recapture ${i.name} in Chrome`}>
                    Recapture in Chrome
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </main>
    </AppShell>
  );
}
