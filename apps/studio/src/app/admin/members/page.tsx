import { AddMemberForm } from "@/components/AddMemberForm";
import { orgSettings } from "@/lib/org";
import { AdminShell, ago } from "@/components/admin/AdminShell";
import { MembersTable } from "@/components/admin/MembersTable";
import { requireOwner } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const metadata = { title: "Members · Admin" };

export default async function MembersAdmin() {
  const user = await requireOwner();
  const now = new Date();
  const rows = await prisma.user.findMany({
    orderBy: [{ disabledAt: "asc" }, { createdAt: "asc" }],
    include: { _count: { select: { courses: true, sessions: { where: { revokedAt: null, expiresAt: { gt: now } } } } } },
  });
  const org = await orgSettings();
  const followsTavoro = !!(org.tavoroUrl && org.tavoroRoles);
  return (
    <AdminShell user={user} active="members" title="Members" intro="Everyone who can sign in. Owners administer CourseForge; editors build courses; viewers can look and comment.">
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
          lastActive: ago(m.lastActiveAt),
          added: m.createdAt.toISOString(),
          tavoro: !!m.tavoroSub,
          roleLocked: followsTavoro && !!m.tavoroSub,
        }))}
      />
      <p className="text-[12.5px] text-ink-2">
        {org.tavoroUrl
          ? followsTavoro
            ? "Members marked Tavoro sign in with Tavoro, and their roles follow it: Tavoro workspace admins are owners here. Change those roles in Tavoro."
            : "Members marked Tavoro sign in with Tavoro."
          : "Connect Tavoro in Settings → Sign in with Tavoro for single sign-on through it."}
      </p>
    </AdminShell>
  );
}
