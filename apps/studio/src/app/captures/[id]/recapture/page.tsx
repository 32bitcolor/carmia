import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import type { CaptureView } from "@/components/captures/CaptureFrame";
import { RecaptureList, type WaitingRecapture } from "@/components/captures/RecaptureList";
import { requireUser } from "@/lib/auth";
import { pendingOf } from "@/lib/capture-recapture";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

export const metadata = { title: "Review recaptures" };

/** Every screen of a collection with a recapture waiting: compare, then keep or discard each (or keep them all). */
export default async function RecaptureReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const col = await prisma.webCaptureCollection.findUnique({
    where: { id },
    select: { id: true, name: true, captures: { where: { deletedAt: null, recapture: { not: Prisma.DbNull } }, orderBy: { position: "asc" }, select: { id: true, name: true, position: true, viewport: true, scroll: true, click: true, version: true, recapture: true } } },
  });
  if (!col) notFound();
  const items: WaitingRecapture[] = col.captures.flatMap((c) => {
    const p = pendingOf(c.recapture);
    if (!p) return [];
    return [{ current: { ...(c as unknown as CaptureView), name: c.name, position: c.position }, next: { id: c.id, version: c.version, viewport: p.viewport, scroll: p.scroll, click: p.click }, carried: p.ops.length, total: p.total, lost: p.lost.length, stale: p.base !== c.version }];
  });
  return (
    <AppShell user={user} active="captures">
      <main className="mx-auto max-w-6xl space-y-5 px-6 py-8">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/captures" className="underline underline-offset-2">Captures</Link> /{" "}
            <Link href={`/captures/${id}`} className="underline underline-offset-2">{col.name}</Link> / Recaptures
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight">Review recaptures</h1>
        </div>
        {items.length ? (
          <RecaptureList collectionId={id} items={items} />
        ) : (
          <section className="rounded-2xl border border-dashed border-line bg-white px-6 py-10 text-center text-sm text-ink-2">
            No recaptures are waiting. <Link href={`/captures/${id}`} className="underline underline-offset-2">Back to the collection</Link>.
          </section>
        )}
      </main>
    </AppShell>
  );
}
