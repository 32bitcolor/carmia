import Link from "next/link";
import { AdminShell, ago, bytes } from "@/components/admin/AdminShell";
import { AUDIT_LABELS, type AuditAction } from "@/lib/audit";
import { requireOwner } from "@/lib/auth";
import { prisma, rootPrisma } from "@/lib/db";
import { orgSettings } from "@/lib/org";

export const metadata = { title: "Admin" };

export default async function AdminOverview() {
  const user = await requireOwner();
  const now = new Date();
  const [members, suspended, owners, courses, assets, links, tokens, sessions, recent, failed, org] = await Promise.all([
    prisma.membership.count(),
    prisma.membership.count({ where: { disabledAt: { not: null } } }),
    prisma.membership.count({ where: { role: "OWNER", disabledAt: null } }),
    prisma.course.count({ where: { deletedAt: null } }),
    prisma.asset.aggregate({ _sum: { bytes: true }, _count: true }),
    prisma.reviewLink.count({ where: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } }),
    prisma.apiToken.count({ where: { kind: { not: "REFRESH" }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } }),
    rootPrisma.session.count({ where: { orgId: user.orgId, revokedAt: null, expiresAt: { gt: now }, lastSeenAt: { gt: new Date(Date.now() - 86_400_000) } } }),
    prisma.auditEvent.findMany({ orderBy: { at: "desc" }, take: 8 }),
    prisma.auditEvent.count({ where: { action: { in: ["auth.sign-in-failed", "auth.locked"] }, at: { gt: new Date(Date.now() - 86_400_000) } } }),
    orgSettings(),
  ]);
  const stat = (label: string, value: string | number, note?: string, href?: string) => (
    <div className="card p-4">
      <p className="text-[12px] font-semibold text-ink-2">{label}</p>
      <p className="mt-1 text-[26px] font-bold tabular-nums tracking-tight">{value}</p>
      {note && <p className="text-[12px] text-ink-3">{href ? <Link href={href} className="underline underline-offset-2">{note}</Link> : note}</p>}
    </div>
  );
  return (
    <AdminShell user={user} active="overview" title="Overview" intro={`How ${org.name} is set up and what's happening.`}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stat("Members", members, suspended ? `${suspended} suspended` : `${owners} owner${owners === 1 ? "" : "s"}`, "/admin/members")}
        {stat("Courses", courses, undefined, "/admin/courses")}
        {stat("Uploads", bytes(assets._sum.bytes ?? 0), `${assets._count} file${assets._count === 1 ? "" : "s"}`)}
        {stat("Active today", sessions, "signed-in browsers")}
        {stat("Review links", links, "open to reviewers")}
        {stat("AI tokens", tokens, org.aiEnabled ? "AI access on" : "AI access is off", "/admin/ai")}
        {stat("Failed sign-ins (24 h)", failed, undefined, "/admin/audit?action=auth.sign-in-failed")}
        {stat("Sessions last", `${org.sessionDays} d`, org.idleTimeoutHours ? `sign out after ${org.idleTimeoutHours} h idle` : "no idle timeout", "/admin/settings")}
      </div>
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-bold">Recent activity</h2>
          <Link href="/admin/audit" className="text-[12.5px] font-semibold text-ink-2 underline underline-offset-2">
            Full audit log
          </Link>
        </div>
        <ul>
          {recent.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-3">Nothing yet.</li>}
          {recent.map((e) => (
            <li key={e.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-[13px] last:border-0">
              <span className="w-28 shrink-0 text-ink-3">{ago(e.at)}</span>
              <span className="font-semibold">{e.actorName || "Someone"}</span>
              <span className="text-ink-2">{AUDIT_LABELS[e.action as AuditAction] ?? e.action}</span>
              {e.targetLabel && <span className="truncate text-ink-2">· {e.targetLabel}</span>}
            </li>
          ))}
        </ul>
      </section>
    </AdminShell>
  );
}
