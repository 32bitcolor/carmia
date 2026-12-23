import "server-only";
import { rootPrisma } from "./db";
import { notify } from "./notify";
import { withOrg } from "./org-context";
import { homeOrgId } from "./orgs";

/**
 * Notices when nightly backups stop arriving. A failed backup reports itself (api/internal/backups), but a job
 * that was turned off, or a server that lost its timer, says nothing. Only on installs that expect reports
 * (BACKUP_REPORT_SECRET is set). Owners hear about it once a day until a report comes in.
 */
const HOUR = 3_600_000;
const LATE = 36 * HOUR;
const started = Date.now();

export async function ownersOf(orgId: string): Promise<string[]> {
  const rows = await rootPrisma.membership.findMany({ where: { orgId, role: "OWNER", disabledAt: null, user: { disabledAt: null } }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

export async function backupWatchTick(now = Date.now(), since = started): Promise<boolean> {
  if ((process.env.BACKUP_REPORT_SECRET ?? "").length < 32) return false;
  const home = await homeOrgId();
  if (!home) return false;
  const last = await rootPrisma.auditEvent.findFirst({ where: { orgId: home, action: { in: ["backup.completed", "backup.failed"] } }, orderBy: { at: "desc" }, select: { at: true } });
  // Never had one: give the first night a chance.
  if (now - (last?.at.getTime() ?? since) < LATE) return false;
  if (await rootPrisma.notification.findFirst({ where: { orgId: home, kind: "backup-failed", createdAt: { gt: new Date(now - 24 * HOUR) } }, select: { id: true } })) return false;
  const days = last ? Math.floor((now - last.at.getTime()) / (24 * HOUR)) : 0;
  await withOrg(home, async () =>
    notify(await ownersOf(home), {
      kind: "backup-failed",
      title: last ? `No backup for ${days} day${days === 1 ? "" : "s"}` : "No nightly backup has arrived",
      body: "The nightly backup job isn't reporting. Check that it's running on the server (docs/hosting/backups.md).",
      href: "/admin/audit",
    }),
  );
  return true;
}
