/**
 * Server recapture runs: every screen of a collection, one after another, started by someone or by the collection's
 * schedule. A run goes on in the background, survives a restart (another process picks it up where it was), and ends
 * in a report. Screens that haven't changed are skipped; the rest wait in recapture review. Nothing reaches a course
 * until a person keeps it.
 */
import { audit } from "./audit";
import type { SessionUser } from "./auth";
import { serverRecaptureOn } from "./app-connections";
import { prisma, rootPrisma } from "./db";
import { withOrg } from "./org-context";

export type ItemState = "waiting" | "changed" | "unchanged" | "failed" | "skipped";
interface RunItem {
  id: string;
  name: string;
  position: number;
  state: ItemState;
  /** Why it failed or was skipped. */
  note?: string;
  /** Where the way to the screen stopped (a capture file's sha256). */
  picture?: string;
  carried?: number;
  lost?: number;
  missing?: number;
}

/** A process working on a run says so this often; silent for longer than STALE, another may take over. */
const BEAT_MS = 15_000;
const STALE_MS = 4 * 60_000; // longer than one screen may take
const DAY = 86_400_000;
const SCHEDULES = { off: null, weekly: 7 * DAY, monthly: 30 * DAY } as const;
type RunSchedule = keyof typeof SCHEDULES;
export const isRunSchedule = (s: string): s is RunSchedule => s in SCHEDULES;

export class RunError extends Error {}

export const itemsOf = (run: { items: unknown }): RunItem[] => (Array.isArray(run.items) ? (run.items as RunItem[]) : []);
export const countsOf = (items: RunItem[]) => {
  const n = (s: ItemState) => items.filter((i) => i.state === s).length;
  return { total: items.length, waiting: n("waiting"), changed: n("changed"), unchanged: n("unchanged"), failed: n("failed"), skipped: n("skipped"), done: items.length - n("waiting") };
};

/** Start recapturing a collection. One run at a time per app: two would use the same session at once. */
export async function startRun(user: SessionUser, collectionId: string, trigger: "manual" | "schedule" = "manual"): Promise<string> {
  if (user.role === "VIEWER") throw new RunError("Viewers can't recapture screens.");
  if (!(await serverRecaptureOn())) throw new RunError("Server recapture is off for this organization.");
  const col = await prisma.webCaptureCollection.findUnique({ where: { id: collectionId }, select: { id: true, name: true, appConnectionId: true, appConnection: { select: { name: true } }, captures: { where: { deletedAt: null }, orderBy: { position: "asc" }, select: { id: true, name: true, position: true, kind: true } } } });
  if (!col) throw new RunError("That collection doesn't exist any more.");
  if (!col.appConnectionId) throw new RunError("Choose this collection's app first (Server recapture, on the collection's page).");
  const web = col.captures.filter((c) => c.kind === "web");
  if (!web.length) throw new RunError("This collection has no screens the server can recapture.");
  const busy = await prisma.serverRecaptureRun.findFirst({ where: { status: "running", collection: { appConnectionId: col.appConnectionId } }, select: { id: true, collectionId: true, collection: { select: { name: true } } } });
  if (busy?.collectionId === col.id) return busy.id; // already on it
  if (busy) throw new RunError(`Carmia is already recapturing “${busy.collection.name}” with ${col.appConnection!.name}. Start this one when that's done.`);
  const items: RunItem[] = web.map((c) => ({ id: c.id, name: c.name, position: c.position, state: "waiting" }));
  const run = await prisma.serverRecaptureRun.create({ data: { collectionId: col.id, trigger, items: items as object[], startedById: user.id } });
  await audit(user, "webcapture.server-run", { type: "capture-collection", id: col.id, label: col.name }, { screens: items.length, trigger });
  void withOrg(user.orgId, () => work(run.id, user)).catch((e) => console.error("[server-recapture run]", e));
  return run.id;
}

export async function cancelRun(user: SessionUser, runId: string) {
  if (user.role === "VIEWER") throw new RunError("Viewers can't do that.");
  await prisma.serverRecaptureRun.updateMany({ where: { id: runId, status: "running" }, data: { status: "canceled", note: `Stopped by ${user.name}.`, finishedAt: new Date() } });
}

/** Go through a run's remaining screens. */
async function work(runId: string, user: SessionUser) {
  const beat = setInterval(() => void withOrg(user.orgId, () => prisma.serverRecaptureRun.updateMany({ where: { id: runId, status: "running" }, data: { aliveAt: new Date() } })).catch(() => {}), BEAT_MS);
  try {
    const { recaptureFromServer } = await import("./server-recapture");
    for (;;) {
      const run = await prisma.serverRecaptureRun.findUnique({ where: { id: runId } });
      if (!run || run.status !== "running") return; // canceled, or the collection was deleted
      const items = itemsOf(run);
      const next = items.find((i) => i.state === "waiting");
      if (!next) return await finish(runId, user, "done", "");
      const save = (patch: Partial<RunItem>) => prisma.serverRecaptureRun.updateMany({ where: { id: runId }, data: { items: items.map((i) => (i.id === next.id ? { ...i, ...patch } : i)) as object[], aliveAt: new Date() } });
      const cap = await prisma.webCapture.findUnique({ where: { id: next.id }, select: { recapture: true } });
      if (!cap) {
        await save({ state: "skipped", note: "It was deleted." });
        continue;
      }
      if (cap.recapture) {
        // Someone's review isn't replaced by a newer picture of the same screen while they're at it.
        await save({ state: "skipped", note: "A recapture is already waiting for review." });
        continue;
      }
      const r = await recaptureFromServer(user, next.id, { skipSame: true }).catch((e) => {
        console.error("[server-recapture run]", e);
        return { ok: false as const, error: "Something went wrong recapturing this screen." };
      });
      if (r.ok) await save(r.unchanged ? { state: "unchanged" } : { state: "changed", carried: r.carried, lost: r.lost, missing: r.missing || undefined });
      else if ("signedOut" in r && r.signedOut) {
        await save({ state: "failed", note: r.error });
        return await finish(runId, user, "stopped", r.error);
      } else await save({ state: "failed", note: r.error, picture: "picture" in r ? r.picture : undefined });
    }
  } finally {
    clearInterval(beat);
  }
}

async function finish(runId: string, user: SessionUser, status: "done" | "stopped", note: string) {
  const ended = await prisma.serverRecaptureRun.updateMany({ where: { id: runId, status: "running" }, data: { status, note, finishedAt: new Date() } });
  if (ended.count !== 1) return;
  const run = await prisma.serverRecaptureRun.findUnique({ where: { id: runId }, include: { collection: { select: { id: true, name: true, createdById: true, deletedAt: true } } } });
  if (!run || run.collection.deletedAt) return;
  const c = countsOf(itemsOf(run));
  // Signed out: the Reconnect notice has gone out already. Nothing changed: nothing to say.
  if (status === "stopped" || (!c.changed && !c.failed)) return;
  const people = run.trigger === "schedule" ? [run.collection.createdById, user.id] : [user.id];
  const s = (n: number) => (n === 1 ? "" : "s");
  const { notify } = await import("./notify");
  await notify(people, {
    kind: "server-recapture",
    title: c.changed ? `${c.changed} screen${s(c.changed)} changed in “${run.collection.name}”` : `${c.failed} screen${s(c.failed)} in “${run.collection.name}” couldn't be recaptured`,
    body: `${c.changed ? `Compare ${c.changed === 1 ? "it" : "them"} with the old one${s(c.changed)}, then keep or discard. ` : ""}${c.unchanged ? `${c.unchanged} hadn't changed. ` : ""}${c.changed && c.failed ? `${c.failed} couldn't be recaptured.` : ""}`.trim(),
    href: `/captures/${run.collection.id}/runs/${run.id}`,
  });
}

/** When a collection is recaptured by itself. The first run is one period from now, not at once. */
export async function setRunSchedule(user: SessionUser, collectionId: string, every: RunSchedule) {
  if (user.role === "VIEWER") throw new RunError("Viewers can't change this.");
  const col = await prisma.webCaptureCollection.update({ where: { id: collectionId }, data: { serverSchedule: every, serverScheduledAt: every === "off" ? null : new Date() }, select: { name: true } });
  await audit(user, "webcapture.server-schedule", { type: "capture-collection", id: collectionId, label: col.name }, { every });
}

/** Scheduler, in each organization: start the runs that are due, and pick up runs whose server process went away. */
export async function runTick(orgId: string, now = new Date()): Promise<number> {
  let started = 0;
  const lost = await prisma.serverRecaptureRun.findMany({ where: { status: "running", aliveAt: { lt: new Date(now.getTime() - STALE_MS) } }, select: { id: true, aliveAt: true, startedById: true } });
  for (const r of lost) {
    const claimed = await prisma.serverRecaptureRun.updateMany({ where: { id: r.id, status: "running", aliveAt: r.aliveAt }, data: { aliveAt: now } });
    if (claimed.count !== 1) continue;
    const user = await runner(orgId, r.startedById);
    if (!user) await prisma.serverRecaptureRun.updateMany({ where: { id: r.id }, data: { status: "stopped", note: "Whoever started it can't recapture screens any more.", finishedAt: now } });
    else void withOrg(orgId, () => work(r.id, user)).catch((e) => console.error("[server-recapture run]", e));
  }
  if (!(await serverRecaptureOn())) return started;
  const cols = await prisma.webCaptureCollection.findMany({ where: { serverSchedule: { not: "off" }, appConnectionId: { not: null }, serverScheduledAt: { not: null } }, select: { id: true, name: true, serverSchedule: true, serverScheduledAt: true, createdById: true, appConnection: { select: { status: true, credentials: true } } } });
  for (const c of cols) {
    const period = isRunSchedule(c.serverSchedule) ? SCHEDULES[c.serverSchedule] : null;
    if (!period || now.getTime() - c.serverScheduledAt!.getTime() < period) continue;
    // Signed out with no way back in by itself: it waits for someone to reconnect, and runs then.
    if (c.appConnection!.status !== "connected" && !c.appConnection!.credentials) continue;
    const user = await runner(orgId, c.createdById);
    if (!user) continue;
    const claimed = await prisma.webCaptureCollection.updateMany({ where: { id: c.id, serverScheduledAt: c.serverScheduledAt }, data: { serverScheduledAt: now } });
    if (claimed.count !== 1) continue;
    try {
      await startRun(user, c.id, "schedule");
      started++;
    } catch (e) {
      if (!(e instanceof RunError)) throw e;
      // The app is busy with another collection: try again at the next tick.
      await prisma.webCaptureCollection.updateMany({ where: { id: c.id, serverScheduledAt: now }, data: { serverScheduledAt: c.serverScheduledAt } });
    }
  }
  return started;
}

/** Who a scheduled or picked-up run acts as: the person themselves while they're an active member who can, else an owner. */
async function runner(orgId: string, preferred: string): Promise<SessionUser | null> {
  const ms = await rootPrisma.membership.findMany({ where: { orgId, disabledAt: null, user: { disabledAt: null }, OR: [{ userId: preferred, role: { not: "VIEWER" } }, { role: "OWNER" }] }, include: { user: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: "asc" } });
  const m = ms.find((x) => x.userId === preferred) ?? ms[0];
  return m ? { ...m.user, role: m.role, orgId } : null;
}
