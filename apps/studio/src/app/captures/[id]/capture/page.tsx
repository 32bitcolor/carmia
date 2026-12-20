import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { StartCapture } from "@/components/captures/StartCapture";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const metadata = { title: "Start capturing" };

/** Start a Carmia Capture session from Carmia (for people, and for assistants driving Chrome). ?url= presets the app. */
export default async function StartCapturePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ url?: string }> }) {
  const [{ id }, { url }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { id: true, name: true, appUrl: true, _count: { select: { captures: true } } } });
  if (!col) notFound();
  const preset = typeof url === "string" && /^https?:\/\//.test(url) ? url : col.appUrl;
  return (
    <AppShell user={user} active="captures">
      <main className="mx-auto max-w-2xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/captures" className="underline underline-offset-2">Captures</Link> /{" "}
            <Link href={`/captures/${col.id}`} className="underline underline-offset-2">{col.name}</Link> / Start capturing
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight">Start capturing</h1>
          <p className="mt-1 text-sm text-ink-2">
            {col._count.captures ? `New screens are added after the ${col._count.captures} already in “${col.name}”.` : `Screens go into “${col.name}”.`} Use a demo or training account where you can: a capture keeps everything on the screen.
          </p>
        </div>
        {user.role === "VIEWER" ? <p className="text-sm text-ink-2">Viewers can’t capture. Ask an owner to make you an editor.</p> : <StartCapture collectionName={col.name} defaultUrl={preset} />}
      </main>
    </AppShell>
  );
}
