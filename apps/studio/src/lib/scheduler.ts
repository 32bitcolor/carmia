import "server-only";
import type { SessionUser } from "./auth";
import { prisma } from "./db";
import { isDue } from "./schedule";

/**
 * Background scheduler, started once per server process (instrumentation.ts). Every minute it
 * starts the refresh runs that are due. A run is claimed by moving the profile's lastScheduledAt
 * forward in one conditional update, so two server processes never start the same run.
 */

const TICK_MS = Number(process.env.SCHEDULER_TICK_MS) || 60_000;
const g = globalThis as { __cfScheduler?: NodeJS.Timeout };

export function startScheduler() {
  if (g.__cfScheduler || process.env.SCHEDULER === "off") return;
  g.__cfScheduler = setInterval(() => {
    void tick().catch((e) => console.error("[scheduler]", e instanceof Error ? e.message : e));
    // Sign in with Tavoro: suspend members Tavoro no longer lists (it paces itself).
    void import("./tavoro").then((t) => t.syncTavoro()).catch((e) => console.error("[tavoro]", e instanceof Error ? e.message : e));
    // Review requests: reminders the day before the due date, and a notice when it passes.
    void import("./review-requests").then((r) => r.reviewRequestTick()).catch((e) => console.error("[review-request]", e instanceof Error ? e.message : e));
    // Reviews that haven't reached Tavoro yet (paced like the member sync).
    void import("./tavoro-reviews").then(async (t) => (await t.backfillReviewSyncs(), t.retryReviewSyncs())).catch((e) => console.error("[tavoro]", e instanceof Error ? e.message : e));
  }, TICK_MS);
  g.__cfScheduler.unref?.();
}

/** Start the refresh runs that are due now; returns the run ids. */
export async function tick(now = new Date()): Promise<string[]> {
  const profiles = await prisma.captureProfile.findMany({ where: { schedule: { in: ["daily", "weekly"] } }, include: { createdBy: true, _count: { select: { recipes: true } } } });
  if (!profiles.length) return [];
  const timezone = (await prisma.orgSettings.findUnique({ where: { id: "org" }, select: { timezone: true } }))?.timezone ?? "UTC";
  const started: string[] = [];
  for (const p of profiles) {
    if (!isDue(now, timezone, p, p.lastScheduledAt)) continue;
    const claimed = await prisma.captureProfile.updateMany({ where: { id: p.id, lastScheduledAt: p.lastScheduledAt }, data: { lastScheduledAt: now } });
    if (claimed.count !== 1 || !p._count.recipes) continue;
    // The profile's creator runs it while they're still an active owner; otherwise any active owner.
    const runner = p.createdBy.role === "OWNER" && !p.createdBy.disabledAt ? p.createdBy : await prisma.user.findFirst({ where: { role: "OWNER", disabledAt: null }, orderBy: { createdAt: "asc" } });
    if (!runner) continue;
    const user: SessionUser = { id: runner.id, email: runner.email, name: runner.name, role: runner.role };
    const { startRefresh } = await import("./capture-refresh");
    started.push(await startRefresh(user, { profileId: p.id }, undefined, "scheduled"));
    console.log(`[scheduler] started a scheduled refresh of “${p.name}”`);
  }
  return started;
}
