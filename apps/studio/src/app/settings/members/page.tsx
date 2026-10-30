import { redirect } from "next/navigation";
import { AddMemberForm } from "@/components/AddMemberForm";
import { AppHeader } from "@/components/AppHeader";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { changeRoleAction, removeMemberAction } from "../../actions";

export const metadata = { title: "Members" };

const ROLE_HELP = { OWNER: "Everything, including members", EDITOR: "Create and edit courses", VIEWER: "View courses only" } as const;

export default async function MembersPage() {
  const user = await requireUser();
  if (user.role !== "OWNER") redirect("/");
  const members = await prisma.user.findMany({ orderBy: { createdAt: "asc" }, include: { _count: { select: { courses: true } } } });
  return (
    <div className="min-h-screen">
      <AppHeader user={user} active="members" />
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-10">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Members</h1>
          <p className="mt-1 text-sm text-ink-2">Everyone who can sign in to this CourseForge.</p>
        </div>
        <AddMemberForm />
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <caption className="sr-only">Members</caption>
            <thead className="border-b border-line bg-canvas text-left text-[12px] font-semibold text-ink-2">
              <tr>
                <th scope="col" className="px-4 py-2.5">Name</th>
                <th scope="col" className="px-4 py-2.5">Email</th>
                <th scope="col" className="px-4 py-2.5">Courses</th>
                <th scope="col" className="px-4 py-2.5">Role</th>
                <th scope="col" className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">
                    {m.name}
                    {m.id === user.id && <span className="ml-2 rounded bg-black/[0.05] px-1.5 py-0.5 text-[11px] font-semibold text-ink-2">You</span>}
                  </td>
                  <td className="px-4 py-3 text-ink-2">{m.email}</td>
                  <td className="px-4 py-3 tabular-nums text-ink-2">{m._count.courses}</td>
                  <td className="px-4 py-3">
                    <form action={changeRoleAction} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={m.id} />
                      <select name="role" defaultValue={m.role} aria-label={`Role for ${m.name}`} className="h-8 rounded-md border border-line bg-white px-2 text-[13px]">
                        {(["OWNER", "EDITOR", "VIEWER"] as const).map((r) => (
                          <option key={r} value={r}>
                            {r[0] + r.slice(1).toLowerCase()} · {ROLE_HELP[r]}
                          </option>
                        ))}
                      </select>
                      <button className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]">Save</button>
                    </form>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {m.id !== user.id && (
                      <form action={removeMemberAction}>
                        <input type="hidden" name="id" value={m.id} />
                        <button className="btn-ghost h-8 px-2.5 text-[12.5px] text-red-700 hover:bg-red-50" aria-label={`Remove ${m.name}`}>
                          Remove
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[12.5px] text-ink-2">Removing a member moves their courses to you. Single sign-on (SAML/OIDC) is planned.</p>
      </main>
    </div>
  );
}
