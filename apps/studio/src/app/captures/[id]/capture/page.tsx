import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { StartCapture } from "@/components/captures/StartCapture";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const metadata = { title: "Start capturing" };

/**
 * Start a Carmia Capture session from Carmia (for people, and for assistants driving Chrome). ?url= presets the app.
 * ?recapture=<capture id> (or "all") starts a recapture session instead: the screens are taken again, keeping their edits.
 */
export default async function StartCapturePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ url?: string; recapture?: string }> }) {
  const [{ id }, { url, recapture: want }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { id: true, name: true, appUrl: true, _count: { select: { captures: { where: { deletedAt: null } } } } } });
  if (!col) notFound();
  // Recapture: one screen, or all of them, in order.
  const again =
    typeof want === "string" && want
      ? await prisma.webCapture.findMany({ where: { collectionId: id, ...(want === "all" ? {} : { id: want }) }, orderBy: { position: "asc" }, select: { id: true, position: true, name: true, url: true, kind: true } })
      : null;
  if (again && !again.length) notFound();
  const recapture = again ? { value: want === "all" ? "all" : again[0]!.id, label: again.length === 1 ? `screen ${again[0]!.position}` : `all ${again.length} screens`, kind: again[0]!.kind } : undefined;
  const preset = again ? again[0]!.url : typeof url === "string" && /^https?:\/\//.test(url) ? url : col.appUrl;
  return (
    <AppShell user={user} active="captures">
      <main className="mx-auto max-w-2xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/captures" className="underline underline-offset-2">Captures</Link> /{" "}
            <Link href={`/captures/${col.id}`} className="underline underline-offset-2">{col.name}</Link> / {again ? "Recapture" : "Start capturing"}
          </p>
          {again ? (
            <>
              <h1 className="mt-1 text-[28px] font-bold tracking-tight">{again.length === 1 ? `Recapture screen ${again[0]!.position}` : `Recapture all ${again.length} screens`}</h1>
              <p className="mt-1 text-sm text-ink-2">
                {again.length === 1 ? `Take “${again[0]!.name}” again` : "Take each screen again, in order,"} so {again.length === 1 ? "it matches" : "they match"} the app today. Edits (changed text, hidden, blurred and redacted parts, replaced images) carry over to the new {again.length === 1 ? "screen" : "screens"}. You compare old and new before anything changes.
              </p>
            </>
          ) : (
            <>
              <h1 className="mt-1 text-[28px] font-bold tracking-tight">Start capturing</h1>
              <p className="mt-1 text-sm text-ink-2">
                {col._count.captures ? `New screens are added after the ${col._count.captures} already in “${col.name}”.` : `Screens go into “${col.name}”.`} Use a demo or training account where you can: a capture keeps everything on the screen.
              </p>
            </>
          )}
        </div>
        {user.role === "VIEWER" ? <p className="text-sm text-ink-2">Viewers can’t capture. Ask an owner to make you an editor.</p> : <StartCapture collectionName={col.name} defaultUrl={preset} recapture={recapture} />}
      </main>
    </AppShell>
  );
}
