import Link from "next/link";
import { AdminShell, ago } from "@/components/admin/AdminShell";
import { CourseAdminRow } from "@/components/admin/CourseAdminRow";
import { requireOwner } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const metadata = { title: "Courses · Admin" };
const PAGE = 50;

export default async function CoursesAdmin({ searchParams }: { searchParams: Promise<{ q?: string; owner?: string; page?: string }> }) {
  const user = await requireOwner();
  const { q = "", owner = "", page = "1" } = await searchParams;
  const where = { deletedAt: null, ...(q && { title: { contains: q, mode: "insensitive" as const } }), ...(owner && { ownerId: owner }) };
  const total = await prisma.course.count({ where });
  // Deleting the last course on the last page leaves you on the one before it.
  const p = Math.min(Math.max(1, Math.floor(Number(page)) || 1), Math.max(1, Math.ceil(total / PAGE)));
  const [courses, members] = await Promise.all([
    prisma.course.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: PAGE,
      skip: (p - 1) * PAGE,
      select: { id: true, title: true, updatedAt: true, createdAt: true, owner: { select: { id: true, name: true, disabledAt: true, memberships: { where: { orgId: user.orgId }, select: { disabledAt: true } } } }, _count: { select: { reviewLinks: true, comments: true } } },
    }),
    prisma.user.findMany({ where: { disabledAt: null, memberships: { some: { orgId: user.orgId, disabledAt: null } } }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } }),
  ]);
  const to = (n: number) => `?${new URLSearchParams({ ...(q && { q }), ...(owner && { owner }), page: String(n) })}`;
  return (
    <AdminShell user={user} active="courses" title="Courses" intro="Every course in this Carmia, whoever owns it. Transfer ownership when someone moves on.">
      <form className="flex flex-wrap items-end gap-2" role="search">
        <div className="min-w-[240px] flex-1">
          <label className="label" htmlFor="c-q">
            Title contains
          </label>
          <input className="field" id="c-q" name="q" defaultValue={q} />
        </div>
        <div>
          <label className="label" htmlFor="c-owner">
            Owner
          </label>
          <select className="field" id="c-owner" name="owner" defaultValue={owner}>
            <option value="">Anyone</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <button className="btn-ghost h-10 border border-line px-3">Filter</button>
        {(q || owner) && (
          <Link href="/admin/courses" className="btn-ghost h-10 px-3">
            Clear
          </Link>
        )}
      </form>
      <div className="card relative overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Courses</caption>
          <thead className="border-b border-line bg-canvas text-left text-[12px] font-semibold text-ink-2">
            <tr>
              <th scope="col" className="px-4 py-2.5">Course</th>
              <th scope="col" className="px-4 py-2.5">Owner</th>
              <th scope="col" className="px-4 py-2.5">Last edited</th>
              <th scope="col" className="px-4 py-2.5 text-right">Review links</th>
              <th scope="col" className="px-4 py-2.5 text-right">Comments</th>
              <th scope="col" className="px-4 py-2.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {courses.map((c) => (
              <CourseAdminRow
                key={c.id}
                course={{ id: c.id, title: c.title, owner: c.owner.name, ownerId: c.owner.id, ownerSuspended: !!(c.owner.disabledAt || c.owner.memberships[0]?.disabledAt), edited: ago(c.updatedAt), links: c._count.reviewLinks, comments: c._count.comments }}
                members={members}
              />
            ))}
            {courses.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-ink-3">
                  No courses match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <nav aria-label="Pages" className="flex items-center justify-between text-sm text-ink-2">
        <span>
          {total > PAGE && `${(p - 1) * PAGE + 1}–${(p - 1) * PAGE + courses.length} of `}
          {total} course{total === 1 ? "" : "s"}
        </span>
        <span className="flex gap-1">
          {p > 1 && (
            <Link className="btn-ghost h-8 border border-line px-2.5" href={to(p - 1)}>
              Newer
            </Link>
          )}
          {p * PAGE < total && (
            <Link className="btn-ghost h-8 border border-line px-2.5" href={to(p + 1)}>
              Older
            </Link>
          )}
        </span>
      </nav>
    </AdminShell>
  );
}
