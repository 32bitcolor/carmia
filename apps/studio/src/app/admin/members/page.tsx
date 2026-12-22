import { AddMemberForm } from "@/components/AddMemberForm";
import { AdminShell, ago } from "@/components/admin/AdminShell";
import { MembersTable } from "@/components/admin/MembersTable";
import { requireOwner } from "@/lib/auth";
import { prisma, rootPrisma } from "@/lib/db";
import { whoHasTwoFactor } from "@/lib/two-factor";

export const metadata = { title: "Members · Admin" };

export default async function MembersAdmin() {
  const user = await requireOwner();
  const now = new Date();
  // Members of this organization; course and session counts are this organization's only.
  const ms = await prisma.membership.findMany({ orderBy: [{ disabledAt: "asc" }, { createdAt: "asc" }], include: { user: true } });
  const ids = ms.map((m) => m.userId);
  const [courseCounts, sessionCounts, elsewhere, twoFactor] = await Promise.all([
    prisma.course.groupBy({ by: ["ownerId"], where: { ownerId: { in: ids } }, _count: true }),
    rootPrisma.session.groupBy({ by: ["userId"], where: { userId: { in: ids }, orgId: user.orgId, revokedAt: null, expiresAt: { gt: now } }, _count: true }),
    rootPrisma.membership.groupBy({ by: ["userId"], where: { userId: { in: ids }, orgId: { not: user.orgId } }, _count: true }),
    whoHasTwoFactor(ids),
  ]);
  const count = (rows: { _count: number }[], key: (r: never) => string) => new Map(rows.map((r) => [key(r as never), r._count]));
  const courses = count(courseCounts, (r: { ownerId: string }) => r.ownerId);
  const sessions = count(sessionCounts, (r: { userId: string }) => r.userId);
  const shared = count(elsewhere, (r: { userId: string }) => r.userId);
  const rows = ms.map((m) => ({ ...m.user, role: m.role, disabledAt: m.disabledAt ?? m.user.disabledAt, _count: { courses: courses.get(m.userId) ?? 0, sessions: sessions.get(m.userId) ?? 0 }, otherOrgs: shared.get(m.userId) ?? 0 }));
  return (
    <AdminShell user={user} active="members" title="Members" intro="Everyone who can sign in. Owners administer Carmia; editors build courses; viewers can look and comment.">
      <AddMemberForm />
      <MembersTable
        meId={user.id}
        members={rows.map((m) => ({
          id: m.id,
          name: m.name,
          email: m.email,
          role: m.role,
          suspended: !!m.disabledAt,
          mustChangePassword: m.mustChangePassword,
          courses: m._count.courses,
          sessions: m._count.sessions,
          twoFactor: twoFactor.has(m.id),
          lastActive: ago(m.lastActiveAt),
          added: m.createdAt.toISOString(),
          otherOrgs: m.otherOrgs,
        }))}
      />
    </AdminShell>
  );
}
