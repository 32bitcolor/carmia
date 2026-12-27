import "server-only";
import { rootPrisma } from "./db";
import { deleteExpired } from "./expired";
import { withOrg } from "./org-context";

/**
 * Background scheduler, started once per server process (instrumentation.ts). Every minute it runs each job's
 * tick in every active organization. Each job claims its work with a conditional update, so two server
 * processes never do the same thing twice.
 */

const TICK_MS = Number(process.env.SCHEDULER_TICK_MS) || 60_000;
const g = globalThis as { __cfScheduler?: NodeJS.Timeout; __cfRecaptureCheck?: number };

export function startScheduler() {
  if (g.__cfScheduler || process.env.SCHEDULER === "off") return;
  g.__cfScheduler = setInterval(() => {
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
      // Apps that registered themselves and were never connected.
      void rootPrisma.oAuthClient
        .deleteMany({ where: { orgId: null, secretHash: null, createdAt: { lt: new Date(Date.now() - 90 * 86_400_000) }, tokens: { none: {} }, codes: { none: {} } } })
        .catch((e) => console.error("[oauth-clients]", e instanceof Error ? e.message : e));
      // Tokens, codes and one-time links that expired a while ago.
      void deleteExpired(rootPrisma).catch((e) => console.error("[expired]", e instanceof Error ? e.message : e));
      // Nightly backups that stopped arriving.
      void import("./backup-watch")
        .then((b) => b.backupWatchTick())
        .catch((e) => console.error("[backup-watch]", e instanceof Error ? e.message : e));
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

/** Every active organization (background work runs in each in turn). */
const activeOrgs = () => rootPrisma.organization.findMany({ where: { status: "ACTIVE" }, select: { id: true }, orderBy: { createdAt: "asc" } });
