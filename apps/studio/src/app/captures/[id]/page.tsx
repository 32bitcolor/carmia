import Link from "next/link";
import { notFound } from "next/navigation";
import { Image as ImageIcon, MousePointerClick, RefreshCw } from "lucide-react";
import {
  VIEWPORT_LIMITS,
  aspectRatio,
} from "@carmia/capture";
import { AppShell } from "@/components/AppShell";
import {
  CaptureFrame,
  type CaptureView,
} from "@/components/captures/CaptureFrame";
import { DeleteCaptures } from "@/components/captures/DeleteCaptures";
import { JustDeleted } from "@/components/captures/JustDeleted";
import { captureUses, listDeletedCaptures } from "@/lib/capture-trash";
import { connectionState, serverRecaptureOn } from "@/lib/app-connections";
import { StartServerRun } from "@/components/captures/StartServerRun";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { countsOf, itemsOf } from "@/lib/server-recapture-runs";
import {
  renameCollectionAction,
  setCollectionSizeAction,
  setRecaptureReminderAction,
  setCollectionConnectionAction,
  setServerScheduleAction,
} from "../actions";

export const metadata = { title: "Captures" };

export default async function CollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ deleted?: string | string[] }>;
}) {
  const { id } = await params;
  const user = await requireUser();
  const col = await prisma.webCaptureCollection.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
      appConnection: { select: { id: true, name: true, status: true } },
      captures: {
        where: { deletedAt: null },
        orderBy: { position: "asc" },
        select: {
          id: true,
          name: true,
          url: true,
          viewport: true,
          scroll: true,
          click: true,
          version: true,
          position: true,
          kind: true,
          recapture: true,
        },
      },
    },
  });
  if (!col) notFound();
  const server = user.role !== "VIEWER" && (await serverRecaptureOn());
  const connections = server ? await prisma.appConnection.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const runs = server ? await prisma.serverRecaptureRun.findMany({ where: { collectionId: id }, orderBy: { startedAt: "desc" }, take: 3, select: { id: true, status: true, startedAt: true, items: true } }) : [];
  const canEdit = user.role === "OWNER" || (user.role !== "VIEWER" && col.createdById === user.id);
  const uses = canEdit ? await captureUses(user, { collectionId: id }) : { courses: [], others: 0 };
  const gone = (await searchParams).deleted;
  const deleted = typeof gone === "string" ? (await listDeletedCaptures(user)).find((d) => d.id === gone && d.kind === "screen") : undefined;
  const waiting = col.captures.filter((c) => c.recapture !== null).length;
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
        {deleted && <JustDeleted kind="screen" id={deleted.id} name={deleted.name} />}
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
                <form
                  action={renameCollectionAction}
                  className="flex items-center gap-2"
                >
                  <input type="hidden" name="id" value={col.id} />
                  <label className="sr-only" htmlFor="col-name">
                    Collection name
                  </label>
                  <input
                    id="col-name"
                    name="name"
                    defaultValue={col.name}
                    className="-ml-1.5 w-full min-w-0 rounded-md border border-transparent px-1.5 text-[28px] font-bold tracking-tight hover:border-control focus:border-control"
                  />
                  <button className="btn-ghost h-8 border border-line px-2.5 text-[13px]">
                    Rename
                  </button>
                </form>
              ) : (
                <h1 className="text-[28px] font-bold tracking-tight">
                  {col.name}
                </h1>
              )}
              <p className="mt-1 text-sm text-ink-2">
                {col.captures.length} screen
                {col.captures.length === 1 ? "" : "s"} captured by{" "}
                {col.createdBy.name}
                {col.appUrl ? (
                  <>
                    {" "}
                    from <span className="font-medium">{host(col.appUrl)}</span>
                  </>
                ) : null}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {waiting > 0 && (
                <Link href={`/captures/${col.id}/recapture`} className="btn-ghost h-9 border border-accent/50 font-semibold">
                  Review {waiting} recapture{waiting === 1 ? "" : "s"}
                </Link>
              )}
              {user.role !== "VIEWER" && col.captures.length > 0 && (
                <Link href={`/captures/${col.id}/capture?recapture=all`} className="btn-ghost h-9 border border-line" title="Take every screen again, keeping their edits">
                  <RefreshCw className="size-4" aria-hidden="true" /> Recapture all
                </Link>
              )}
              {user.role !== "VIEWER" && (
                <Link
                  href={`/captures/${col.id}/capture`}
                  className="btn-primary h-9"
                >
                  Capture more
                </Link>
              )}
              {canEdit && (
                <DeleteCaptures kind="collection" id={col.id} name={col.name} screens={col.captures.length} courses={uses.courses} others={uses.others} />
              )}
            </div>
          </div>
        </div>
        {user.role !== "VIEWER" && (
          <form
            action={setCollectionSizeAction}
            className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-panel px-4 py-3"
            aria-labelledby="col-size"
          >
            <input type="hidden" name="id" value={col.id} />
            <div className="mr-auto min-w-48">
              <h2 id="col-size" className="text-sm font-semibold">
                Screen size
              </h2>
              <p className="text-[12.5px] text-ink-3">
                {col.viewportWidth && col.viewportHeight
                  ? `${col.viewportWidth} × ${col.viewportHeight} (${aspectRatio(col.viewportWidth, col.viewportHeight)}). `
                  : "Set by the first capture. "}
                Carmia Capture offers to resize the browser to it, so every
                screen matches.
              </p>
            </div>
            <label className="text-[12.5px] font-medium">
              Width
              <input
                className="field mt-0.5 h-8 w-24"
                type="number"
                name="width"
                min={VIEWPORT_LIMITS.minWidth}
                max={VIEWPORT_LIMITS.maxWidth}
                defaultValue={col.viewportWidth || 1280}
                required
              />
            </label>
            <label className="text-[12.5px] font-medium">
              Height
              <input
                className="field mt-0.5 h-8 w-24"
                type="number"
                name="height"
                min={VIEWPORT_LIMITS.minHeight}
                max={VIEWPORT_LIMITS.maxHeight}
                defaultValue={col.viewportHeight || 800}
                required
              />
            </label>
            <button className="btn-ghost h-8 border border-line px-2.5 text-[13px]">
              Save size
            </button>
          </form>
        )}
        {server && (
          <form action={setCollectionConnectionAction} className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-panel px-4 py-3" aria-labelledby="col-server">
            <input type="hidden" name="id" value={col.id} />
            <div className="mr-auto min-w-48">
              <h2 id="col-server" className="text-sm font-semibold">
                Server recapture
              </h2>
              <p className="text-[12.5px] text-ink-3">
                {col.appConnection ? (
                  <>
                    Carmia&apos;s server browser signs in to this app as{" "}
                    <Link href={`/captures/connections/${col.appConnection.id}`} className="underline underline-offset-2">
                      {col.appConnection.name}
                    </Link>{" "}
                    ({connectionState(col.appConnection).label.toLowerCase()}).
                  </>
                ) : (
                  <>
                    Choose the app these screens come from, so Carmia&apos;s server can recapture them.{" "}
                    <Link href="/captures/connections" className="underline underline-offset-2">
                      Add an app
                    </Link>
                    .
                  </>
                )}
              </p>
            </div>
            <label className="text-[12.5px] font-medium">
              App
              <select name="connection" className="field mt-0.5 h-8 w-56" defaultValue={col.appConnection?.id ?? ""}>
                <option value="">None (Chrome only)</option>
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn-ghost h-8 border border-line px-2.5 text-[13px]">Save app</button>
          </form>
        )}
        {server && col.appConnection && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3">
            <p className="max-w-xl text-[12.5px] text-ink-3">Open {col.appConnection.name} here in Carmia, go to a screen, and capture it into this collection. No extension needed.</p>
            <Link href={`/captures/connections/${col.appConnection.id}?connect=1&collection=${col.id}`} className="btn-ghost h-9 border border-line">
              Capture in Carmia
            </Link>
          </div>
        )}
        {server && col.appConnection && col.captures.length > 0 && (
          <section className="space-y-3 rounded-xl border border-line bg-panel px-4 py-3" aria-labelledby="col-run">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-xl">
                <h2 id="col-run" className="text-sm font-semibold">
                  Recapture from the server
                </h2>
                <p className="text-[12.5px] text-ink-3">
                  Carmia&apos;s server opens each screen in {col.appConnection.name} and captures it again, repeating the clicks that open a menu or dialog. It never clicks anything that looks like it changes something. Changed screens wait for you in{" "}
                  <Link href={`/captures/${col.id}/recapture`} className="underline underline-offset-2">
                    Review recaptures
                  </Link>
                  .
                </p>
              </div>
              <StartServerRun collectionId={col.id} screens={col.captures.filter((c) => c.kind === "web").length} running={runs[0]?.status === "running"} />
            </div>
            <form action={setServerScheduleAction} className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
              <input type="hidden" name="id" value={col.id} />
              <label className="text-[12.5px] font-medium">
                Do this by itself
                <select name="every" className="field mt-0.5 h-8 w-44" defaultValue={col.serverSchedule}>
                  <option value="off">Off</option>
                  <option value="weekly">Every week</option>
                  <option value="monthly">Every 30 days</option>
                </select>
              </label>
              <button className="btn-ghost h-8 border border-line px-2.5 text-[13px]">Save schedule</button>
              {runs.length > 0 && (
                <p className="ml-auto text-[12.5px] text-ink-2">
                  Last time:{" "}
                  {runs.map((r, n) => {
                    const c = countsOf(itemsOf(r));
                    return (
                      <span key={r.id}>
                        {n > 0 && " · "}
                        <Link href={`/captures/${col.id}/runs/${r.id}`} className="underline underline-offset-2">
                          {timeAgo(r.startedAt)}
                        </Link>{" "}
                        ({r.status === "running" ? "still going" : c.changed ? `${c.changed} changed` : c.failed ? `${c.failed} not recaptured` : "no changes"})
                      </span>
                    );
                  })}
                </p>
              )}
            </form>
          </section>
        )}
        {user.role !== "VIEWER" && (
          <form action={setRecaptureReminderAction} className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-panel px-4 py-3" aria-labelledby="col-remind">
            <input type="hidden" name="id" value={col.id} />
            <div className="mr-auto min-w-48">
              <h2 id="col-remind" className="text-sm font-semibold">
                Recapture reminders
              </h2>
              <p className="text-[12.5px] text-ink-3">
                Get a notification when screens here haven&apos;t been recaptured for a while, so courses don&apos;t drift from the app.{" "}
                <Link href={`/captures/report?collection=${col.id}`} className="underline underline-offset-2">
                  See this collection&apos;s screens by age
                </Link>
                .
              </p>
            </div>
            <label className="text-[12.5px] font-medium">
              Remind me
              <select name="every" className="field mt-0.5 h-8 w-44" defaultValue={String(col.recaptureEveryDays ?? "")}>
                <option value="">Off</option>
                <option value="30">After 30 days</option>
                <option value="60">After 60 days</option>
                <option value="90">After 90 days</option>
                <option value="180">After 180 days</option>
              </select>
            </label>
            <button className="btn-ghost h-8 border border-line px-2.5 text-[13px]">Save reminders</button>
          </form>
        )}
        {col.captures.length === 0 ? (
          <section className="grid place-items-center rounded-2xl border border-dashed border-line bg-panel px-6 py-14 text-center">
            <MousePointerClick
              className="size-7 text-accent"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm text-ink-2">
              Nothing captured yet. Start a session in Carmia Capture and choose
              “{col.name}”.
            </p>
          </section>
        ) : (
          <ol className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {col.captures.map((c) => (
              <li
                key={c.id}
                className="overflow-hidden rounded-2xl border border-line bg-panel shadow-sm transition hover:shadow-md"
              >
                <Link
                  href={`/captures/${col.id}/${c.id}`}
                  className="block focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <div className="relative border-b border-line">
                    <CaptureFrame
                      capture={c as unknown as CaptureView}
                      title={`Screen ${c.position}: ${c.name}`}
                      thumb
                    />
                    {c.recapture !== null && (
                      <span className="absolute right-2 top-2 flex items-center gap-1 rounded-md bg-accent px-1.5 py-0.5 text-[11.5px] font-semibold text-accent-ink shadow-sm">
                        <RefreshCw className="size-3.5" aria-hidden="true" /> Recapture waiting
                      </span>
                    )}
                    {c.kind === "image" && (
                      <span className="absolute left-2 top-2 flex items-center gap-1 rounded-md bg-panel px-1.5 py-0.5 text-[11.5px] font-semibold text-ink-2 shadow-sm">
                        <ImageIcon className="size-3.5" aria-hidden="true" />{" "}
                        Screenshot
                      </span>
                    )}
                  </div>
                  <div className="flex items-start gap-3 p-3.5">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-[12px] font-bold text-accent-ink">
                      {c.position}
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-[14px] font-semibold">
                        {c.name}
                      </h3>
                      <p className="truncate text-[12.5px] text-ink-3">
                        {host(c.url)}
                      </p>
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
