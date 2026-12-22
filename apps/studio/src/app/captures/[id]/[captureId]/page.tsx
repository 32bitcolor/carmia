import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, PencilLine, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CaptureFrame, type CaptureView } from "@/components/captures/CaptureFrame";
import { SaveAsImage } from "@/components/captures/SaveAsImage";
import { ServerRecapture } from "@/components/captures/ServerRecapture";
import { serverRecaptureOn } from "@/lib/app-connections";
import { ScreenInCourses } from "@/components/captures/ScreenInCourses";
import { captureCourseStatus } from "@/lib/capture-course-updates";
import { requireUser } from "@/lib/auth";
import { pendingOf } from "@/lib/capture-recapture";
import { prisma } from "@/lib/db";
import { deleteCaptureAction } from "../../actions";

export const metadata = { title: "Capture" };

export default async function CapturePage({ params }: { params: Promise<{ id: string; captureId: string }> }) {
  const { id, captureId } = await params;
  const user = await requireUser();
  const cap = await prisma.webCapture.findUnique({ where: { id: captureId }, include: { collection: { select: { id: true, name: true, appConnection: { select: { name: true } } } }, versions: { orderBy: { n: "desc" }, take: 1, select: { bytes: true, createdAt: true } } } });
  if (!cap || cap.collectionId !== id) notFound();
  const [prev, next] = await Promise.all([
    prisma.webCapture.findFirst({ where: { collectionId: id, position: { lt: cap.position } }, orderBy: { position: "desc" }, select: { id: true } }),
    prisma.webCapture.findFirst({ where: { collectionId: id, position: { gt: cap.position } }, orderBy: { position: "asc" }, select: { id: true } }),
  ]);
  const vp = cap.viewport as { width: number; height: number };
  // Server recapture: on for the organization, and this collection has its app chosen.
  const fromServer = user.role !== "VIEWER" && cap.kind === "web" && cap.collection.appConnection && (await serverRecaptureOn()) ? cap.collection.appConnection.name : null;
  // Image library folders as an indented list, for Save as image.
  const all = user.role !== "VIEWER" ? await prisma.imageFolder.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, parentId: true } }) : [];
  const folders: { id: string; label: string; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const f of all.filter((x) => x.parentId === parent)) (folders.push({ id: f.id, label: f.name, depth }), walk(f.id, depth + 1));
  };
  walk(null, 0);
  const canEdit = user.role === "OWNER" || cap.createdById === user.id;
  const waiting = pendingOf(cap.recapture);
  // Courses that still show an older version of this screen (Save as image), for Update courses.
  const inCourses = user.role !== "VIEWER" ? await captureCourseStatus(cap.id) : null;
  const nav = (to: { id: string } | null, label: string, Icon: typeof ChevronLeft) =>
    to ? (
      <Link href={`/captures/${id}/${to.id}`} className="btn-ghost h-9 border border-line" aria-label={label}>
        <Icon className="size-4" aria-hidden="true" />
      </Link>
    ) : (
      <span className="btn-ghost h-9 border border-line opacity-40" aria-hidden="true">
        <Icon className="size-4" />
      </span>
    );
  return (
    <AppShell user={user} active="captures">
      <main className="mx-auto max-w-[1400px] space-y-4 px-6 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] text-ink-3">
              <Link href="/captures" className="underline underline-offset-2">Captures</Link> /{" "}
              <Link href={`/captures/${id}`} className="underline underline-offset-2">{cap.collection.name}</Link> / Screen {cap.position}
            </p>
            <h1 className="mt-1 truncate text-[22px] font-bold tracking-tight">{cap.name}</h1>
            <p className="truncate text-[13px] text-ink-3">
              {cap.kind === "image" ? "Screenshot · " : ""}
              {cap.url} · {vp.width}×{vp.height}
              {cap.click ? (cap.kind === "image" ? " · the ring marks where you clicked" : " · the outlined element is what was clicked next") : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {nav(prev, "Previous screen", ChevronLeft)}
            {nav(next, "Next screen", ChevronRight)}
            {user.role !== "VIEWER" && <SaveAsImage captureId={cap.id} name={`${cap.collection.name} – ${cap.name}`} alt={cap.title || cap.name} folders={folders} hasClick={!!(cap.click as { cf?: string } | null)?.cf} />}
            {user.role !== "VIEWER" && (
              <Link href={`/captures/${id}/capture?recapture=${cap.id}`} className="btn-ghost h-9 border border-line" title="Take this screen again, keeping its edits">
                <RefreshCw className="size-4" aria-hidden="true" /> Recapture
              </Link>
            )}
            {fromServer && <ServerRecapture collectionId={id} screens={[{ id: cap.id, name: cap.name }]} appName={fromServer} label="From server" />}
            {user.role !== "VIEWER" && (
              <Link href={`/captures/${id}/${cap.id}/edit`} className="btn-primary h-9">
                <PencilLine className="size-4" aria-hidden="true" /> Edit capture
              </Link>
            )}
            {canEdit && (
              <form action={deleteCaptureAction}>
                <input type="hidden" name="id" value={cap.id} />
                <button className="btn-ghost h-9 border border-line text-red-700 hover:bg-red-50">Delete</button>
              </form>
            )}
          </div>
        </div>
        {waiting && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/40 bg-white px-4 py-3 text-sm shadow-sm">
            <p>
              <span className="font-semibold">A recapture of this screen is waiting.</span> {waiting.by.name ? `${waiting.by.name} took it` : "It was taken"} on {new Date(waiting.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
              {waiting.total ? `; ${waiting.ops.length} of ${waiting.total} edits carried over` : ""}. Compare it with this one, then keep or discard it.
            </p>
            <Link href={`/captures/${id}/${cap.id}/recapture`} className="btn-primary h-9">
              Compare
            </Link>
          </div>
        )}
        {inCourses && <ScreenInCourses captureId={cap.id} status={inCourses} />}
        <div className="overflow-hidden rounded-xl border border-line shadow-sm">
          <CaptureFrame capture={cap as unknown as CaptureView} title={`Captured screen: ${cap.name}`} showAnchor />
        </div>
      </main>
    </AppShell>
  );
}
