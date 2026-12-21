import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { requireUser } from "@/lib/auth";
import { screensReport } from "@/lib/capture-report";
import { prisma } from "@/lib/db";

export const metadata = { title: "Screens by age" };

const AGES = [
  { value: "", label: "Any age" },
  { value: "30", label: "30 days or more" },
  { value: "60", label: "60 days or more" },
  { value: "90", label: "90 days or more" },
  { value: "180", label: "180 days or more" },
];
const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const ago = (d: number) => (d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`);

/**
 * Out-of-date screens: every captured screen, oldest first, with the courses that use it, the ones still showing
 * an older version, and the live packages those courses feed. Recapture or update courses from each row.
 */
export default async function ScreensReportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const older = Number(sp.older) || 0;
  const inCourses = sp.used === "1";
  const collectionId = sp.collection || undefined;
  const [rows, cols] = await Promise.all([screensReport({ collectionId }), prisma.webCaptureCollection.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } })]);
  const shown = rows.filter((r) => r.days >= older && (!inCourses || r.courses.length));
  const behind = rows.filter((r) => r.behind > 0).length;
  const canAct = user.role !== "VIEWER";
  return (
    <AppShell user={user} active="captures">
      <main className="mx-auto max-w-6xl space-y-5 px-6 py-8 lg:py-10">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/captures" className="underline underline-offset-2">
              Captures
            </Link>{" "}
            / Screens by age
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight">Screens by age</h1>
          <p className="mt-1 max-w-3xl text-sm text-ink-2">
            Every captured screen, the longest since it was taken first. Recapture old ones to check they still match the app (your edits carry over), then update the courses that use them.
            {behind > 0 && (
              <>
                {" "}
                <strong>
                  {behind} screen{behind === 1 ? " is" : "s are"} newer than the image in at least one course.
                </strong>
              </>
            )}
          </p>
        </div>
        <form className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-white px-4 py-3" role="search" aria-label="Filter screens">
          <label className="text-[12.5px] font-medium">
            Collection
            <select name="collection" defaultValue={collectionId ?? ""} className="field mt-0.5 h-8 w-56">
              <option value="">All collections</option>
              {cols.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[12.5px] font-medium">
            Last taken
            <select name="older" defaultValue={older ? String(older) : ""} className="field mt-0.5 h-8 w-44">
              {AGES.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex h-8 items-center gap-2 text-[13px]">
            <input type="checkbox" name="used" value="1" defaultChecked={inCourses} /> Only screens used in courses
          </label>
          <button className="btn-ghost h-8 border border-line px-2.5 text-[13px]">Filter</button>
        </form>
        {shown.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-white px-4 py-10 text-center text-sm text-ink-2">{rows.length ? "No screens match these filters." : "No screens captured yet."}</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line bg-white">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Captured screens, the longest since they were taken first</caption>
              <thead className="border-b border-line bg-canvas text-[12px] uppercase tracking-wide text-ink-3">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Screen</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Last taken</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">In courses</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Live packages</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0 align-top">
                    <td className="px-4 py-3">
                      <Link href={`/captures/${r.collection.id}/${r.id}`} className="font-medium underline-offset-2 hover:underline">
                        {r.name}
                      </Link>
                      <div className="text-[12.5px] text-ink-3">
                        {r.collection.name} · Screen {r.position} · version {r.version}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className={r.days >= 90 ? "font-semibold text-amber-800" : ""}>{ago(r.days)}</span>
                      <div className="text-[12.5px] text-ink-3">{fmt(r.takenAt)}</div>
                    </td>
                    <td className="px-4 py-3">
                      {r.courses.length ? (
                        <>
                          {r.courses.length} course{r.courses.length === 1 ? "" : "s"}
                          {r.behind > 0 && <div className="text-[12.5px] font-semibold text-amber-800">{r.behind} showing an older version</div>}
                        </>
                      ) : (
                        <span className="text-ink-3">None</span>
                      )}
                    </td>
                    <td className="px-4 py-3">{r.livePackages || <span className="text-ink-3">None</span>}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {r.waiting ? (
                        <Link href={`/captures/${r.collection.id}/${r.id}/recapture`} className="btn-ghost h-8 border border-accent/50 px-2.5 text-[13px] font-semibold">
                          Compare recapture
                        </Link>
                      ) : r.behind > 0 && canAct ? (
                        <Link href={`/captures/${r.collection.id}/${r.id}`} className="btn-primary h-8 px-2.5 text-[13px]">
                          Update courses
                        </Link>
                      ) : canAct ? (
                        <Link href={`/captures/${r.collection.id}/capture?recapture=${r.id}`} className="btn-ghost h-8 border border-line px-2.5 text-[13px]">
                          Recapture
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </AppShell>
  );
}
