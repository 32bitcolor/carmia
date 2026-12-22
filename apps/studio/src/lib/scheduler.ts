import "server-only";
import type { SessionUser } from "./auth";
import { prisma, rootPrisma } from "./db";
import { orgSettingsFor } from "./org";
import { withOrg } from "./org-context";
import { screenCaptureEnabled } from "./features";
import { isDue } from "./schedule";

/**
 * Background scheduler, started once per server process (instrumentation.ts). Every minute it
 * starts the refresh runs that are due. A run is claimed by moving the profile's lastScheduledAt
 * forward in one conditional update, so two server processes never start the same run.
 */

const TICK_MS = Number(process.env.SCHEDULER_TICK_MS) || 60_000;
const g = globalThis as { __cfScheduler?: NodeJS.Timeout; __cfRecaptureCheck?: number };

export function startScheduler() {
  if (g.__cfScheduler || process.env.SCHEDULER === "off") return;
  g.__cfScheduler = setInterval(() => {
    void tick().catch((e) => console.error("[scheduler]", e instanceof Error ? e.message : e));
    // Review requests: reminders the day before the due date, and a notice when it passes.
    void import("./review-requests")
      .then(async (r) => {
        for (const o of await activeOrgs()) await withOrg(o.id, () => r.reviewRequestTick());
      })
      .catch((e) => console.error("[review-request]", e instanceof Error ? e.message : e));
    // Server recapture: scheduled runs, and runs a restart interrupted.
    void import("./server-recapture-runs")
      .then(async (r) => {
        for (const o of await activeOrgs()) await withOrg(o.id, () => r.runTick(o.id));
      })
      .catch((e) => console.error("[server-recapture]", e instanceof Error ? e.message : e));
    // Recapture reminders for capture collections (at most hourly: the check reads every course).
    if (Date.now() - (g.__cfRecaptureCheck ?? 0) >= 3600_000) {
      g.__cfRecaptureCheck = Date.now();
      void import("./capture-report")
        .then(async (r) => {
          for (const o of await activeOrgs()) await withOrg(o.id, () => r.recaptureReminderTick());
        })
        .catch((e) => console.error("[recapture-reminder]", e instanceof Error ? e.message : e));
      // Server recapture: check signed-in app connections' sessions about once a day; notify when one signs out.
      void import("./app-connections")
        .then(async (r) => {
          for (const o of await activeOrgs()) await withOrg(o.id, () => r.connectionHealthTick());
        })
        .catch((e) => console.error("[connection-check]", e instanceof Error ? e.message : e));
    }
  }, TICK_MS);
  g.__cfScheduler.unref?.();
}

/** Start the refresh runs that are due now, in every active organization; returns the run ids. */
export async function tick(now = new Date()): Promise<string[]> {
  if (!screenCaptureEnabled()) return [];
  const started: string[] = [];
  for (const o of await activeOrgs()) started.push(...(await withOrg(o.id, () => tickOrg(now, o.id))));
  return started;
}

/** Every active organization (background work runs in each in turn). */
export const activeOrgs = () => rootPrisma.organization.findMany({ where: { status: "ACTIVE" }, select: { id: true }, orderBy: { createdAt: "asc" } });

async function tickOrg(now: Date, orgId: string): Promise<string[]> {
  const profiles = await prisma.captureProfile.findMany({ where: { schedule: { in: ["daily", "weekly"] } }, include: { createdBy: true, _count: { select: { recipes: true } } } });
  if (!profiles.length) return [];
  const timezone = (await orgSettingsFor(orgId)).timezone || "UTC";
  const started: string[] = [];
  for (const p of profiles) {
    if (!isDue(now, timezone, p, p.lastScheduledAt)) continue;
    const claimed = await prisma.captureProfile.updateMany({ where: { id: p.id, lastScheduledAt: p.lastScheduledAt }, data: { lastScheduledAt: now } });
    if (claimed.count !== 1 || !p._count.recipes) continue;
    // The profile's creator runs it while they're still an active owner; otherwise any active owner.
    const owners = await prisma.membership.findMany({ where: { role: "OWNER", disabledAt: null, user: { disabledAt: null } }, include: { user: true }, orderBy: { createdAt: "asc" } });
    const runner = owners.find((m) => m.userId === p.createdById) ?? owners[0];
    if (!runner) continue;
    const user: SessionUser = { id: runner.user.id, email: runner.user.email, name: runner.user.name, role: runner.role, orgId };
    const { startRefresh } = await import("./capture-refresh");
    started.push(await startRefresh(user, { profileId: p.id }, undefined, "scheduled"));
    console.log(`[scheduler] started a scheduled refresh of “${p.name}”`);
  }
  return started;
}
