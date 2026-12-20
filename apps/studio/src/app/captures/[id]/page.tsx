import Link from "next/link";
import { notFound } from "next/navigation";
import { MousePointerClick } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CaptureFrame, type CaptureView } from "@/components/captures/CaptureFrame";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { deleteCollectionAction, renameCollectionAction } from "../actions";

export const metadata = { title: "Captures" };

export default async function CollectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const col = await prisma.webCaptureCollection.findUnique({
    where: { id },
    include: { createdBy: { select: { name: true } }, captures: { orderBy: { position: "asc" }, select: { id: true, name: true, url: true, viewport: true, scroll: true, click: true, version: true, position: true } } },
  });
  if (!col) notFound();
  const canEdit = user.role === "OWNER" || col.createdById === user.id;
  const host = (u: string) => {
    try {
      return new URL(u).host + new URL(u).pathname.replace(/\/$/, "");
    } catch {
      return u;
    }
  };
  return (
    <AppShell user={user} active="captures">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/captures" className="underline underline-offset-2">
              Captures
            </Link>{" "}
            / {col.name}
          </p>
          <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              {canEdit ? (
                <form action={renameCollectionAction} className="flex items-center gap-2">
                  <input type="hidden" name="id" value={col.id} />
                  <label className="sr-only" htmlFor="col-name">Collection name</label>
                  <input id="col-name" name="name" defaultValue={col.name} className="-ml-1.5 w-full min-w-0 rounded-md border border-transparent px-1.5 text-[28px] font-bold tracking-tight hover:border-line focus:border-line" />
                  <button className="btn-ghost h-8 border border-line px-2.5 text-[13px]">Rename</button>
                </form>
              ) : (
                <h1 className="text-[28px] font-bold tracking-tight">{col.name}</h1>
              )}
              <p className="mt-1 text-sm text-ink-2">
                {col.captures.length} screen{col.captures.length === 1 ? "" : "s"} captured by {col.createdBy.name}
                {col.appUrl ? <> from <span className="font-medium">{host(col.appUrl)}</span></> : null}
              </p>
            </div>
            <div className="flex items-center gap-2">
            {user.role !== "VIEWER" && (
              <Link href={`/captures/${col.id}/capture`} className="btn-primary h-9">
                Capture more
              </Link>
            )}
            {canEdit && (
              <form action={deleteCollectionAction}>
                <input type="hidden" name="id" value={col.id} />
                <button className="btn-ghost h-9 border border-line text-red-700 hover:bg-red-50">Delete collection</button>
              </form>
            )}
            </div>
          </div>
        </div>
        {col.captures.length === 0 ? (
          <section className="grid place-items-center rounded-2xl border border-dashed border-line bg-white px-6 py-14 text-center">
            <MousePointerClick className="size-7 text-accent" aria-hidden="true" />
            <p className="mt-2 text-sm text-ink-2">Nothing captured yet. Start a session in Carmia Capture and choose “{col.name}”.</p>
          </section>
        ) : (
          <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {col.captures.map((c) => (
              <li key={c.id} className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm transition hover:shadow-md">
                <Link href={`/captures/${col.id}/${c.id}`} className="block focus-visible:outline-2 focus-visible:outline-offset-2">
                  <div className="border-b border-line">
                    <CaptureFrame capture={c as unknown as CaptureView} title={`Screen ${c.position}: ${c.name}`} thumb />
                  </div>
                  <div className="flex items-start gap-3 p-3.5">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-[12px] font-bold text-white">{c.position}</span>
                    <div className="min-w-0">
                      <h2 className="truncate text-[14px] font-semibold">{c.name}</h2>
                      <p className="truncate text-[12.5px] text-ink-3">{host(c.url)}</p>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </main>
    </AppShell>
  );
}
