import Link from "next/link";
import { MousePointerClick } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CaptureFrame, type CaptureView } from "@/components/captures/CaptureFrame";
import { JustDeleted } from "@/components/captures/JustDeleted";
import { listDeletedCaptures } from "@/lib/capture-trash";
import { serverRecaptureOn } from "@/lib/app-connections";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const metadata = { title: "Captures" };

export default async function CapturesPage({ searchParams }: { searchParams: Promise<{ deleted?: string | string[] }> }) {
  const user = await requireUser();
  const trash = await listDeletedCaptures(user);
  const gone = (await searchParams).deleted;
  const deleted = trash.find((d) => d.id === gone && d.kind === "collection");
  const server = user.role !== "VIEWER" && (await serverRecaptureOn());
  const cols = await prisma.webCaptureCollection.findMany({
    orderBy: { updatedAt: "desc" },
    include: {
      _count: { select: { captures: { where: { deletedAt: null } } } },
      createdBy: { select: { name: true } },
      captures: { where: { deletedAt: null }, orderBy: { position: "asc" }, take: 1, select: { id: true, viewport: true, scroll: true, click: true, version: true } },
    },
  });
  return (
    <AppShell user={user} active="captures">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        {deleted && <JustDeleted kind="collection" id={deleted.id} name={deleted.name} />}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-bold tracking-tight">Captures</h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-2">
              Screens of your software, captured as real web pages with the Carmia Capture extension: crisp at any size, with every word editable. Change any word without retaking them, and recapture them when the software changes: your edits carry over.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {cols.length > 0 && (
              <Link href="/captures/report" className="btn-ghost border border-line">
                Screens by age
              </Link>
            )}
            {server && (
              <Link href="/captures/connections" className="btn-ghost border border-line">
                App connections
              </Link>
            )}
            {trash.length > 0 && (
              <Link href="/captures/deleted" className="btn-ghost border border-line">
                Deleted ({trash.length})
              </Link>
            )}
            <Link href="/help/web-captures" className="btn-ghost border border-line">
              Get the extension
            </Link>
          </div>
        </div>
        {cols.length === 0 ? (
          <section className="grid place-items-center rounded-2xl border border-dashed border-line bg-white px-6 py-16 text-center">
            <MousePointerClick className="size-8 text-accent" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-semibold">No captures yet</h2>
            <p className="mt-1 max-w-md text-sm text-ink-2">
              Install Carmia Capture in Chrome, connect it with a personal token, open your app and click through it. Your screens appear here.
            </p>
            <Link href="/help/web-captures" className="btn-primary mt-5">
              How to capture
            </Link>
          </section>
        ) : (
          <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {cols.map((c) => {
              const first = c.captures[0];
              return (
                <li key={c.id} className="group overflow-hidden rounded-2xl border border-line bg-white shadow-sm transition hover:shadow-md">
                  <Link href={`/captures/${c.id}`} className="block focus-visible:outline-2 focus-visible:outline-offset-2">
                    <div className="border-b border-line bg-canvas">
                      {first ? <CaptureFrame capture={{ ...(first as unknown as CaptureView) }} title={`${c.name}: first screen`} thumb /> : <div className="aspect-[16/10]" />}
                    </div>
                    <div className="p-4">
                      <h2 className="truncate font-semibold">{c.name}</h2>
                      <p className="mt-0.5 truncate text-[13px] text-ink-3">
                        {c._count.captures} screen{c._count.captures === 1 ? "" : "s"} · {c.createdBy.name} · {c.updatedAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </AppShell>
  );
}
