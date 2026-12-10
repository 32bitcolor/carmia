import { Link2, MessageSquareText } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { listedCourseIds } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { relative } from "@/lib/course-library";
import { prisma } from "@/lib/db";

export const metadata = { title: "In review" };

/**
 * Courses out for review: each with its open review links and unresolved
 * comments, newest feedback first. Opening one goes to the editor with the
 * comments panel open.
 */
export default async function ReviewPage() {
  const user = await requireUser();
  const now = new Date();
  const ids = await listedCourseIds(user);
  const rows = await prisma.course.findMany({
    where: {
      id: { in: ids },
      OR: [{ reviewLinks: { some: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } } }, { comments: { some: { status: "OPEN", parentId: null } } }],
    },
    select: {
      id: true,
      title: true,
      owner: { select: { id: true, name: true } },
      reviewLinks: { where: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, select: { id: true, title: true, expiresAt: true } },
      comments: { where: { status: "OPEN", parentId: null }, select: { authorName: true, body: true, createdAt: true }, orderBy: { createdAt: "desc" } },
      updatedAt: true,
    },
  });
  const items = rows
    .map((r) => ({ ...r, latest: r.comments[0]?.createdAt ?? null }))
    .sort((a, b) => +(b.latest ?? b.updatedAt) - +(a.latest ?? a.updatedAt));
  const open = items.reduce((n, i) => n + i.comments.length, 0);

  return (
    <AppShell user={user} active="review">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">In review</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            {items.length === 0
              ? "Courses you share for review appear here, with the comments reviewers leave."
              : `${items.length} course${items.length === 1 ? "" : "s"} in review · ${open} open comment${open === 1 ? "" : "s"}`}
          </p>
        </div>

        {items.length === 0 ? (
          <div className="card grid place-items-center gap-2 px-6 py-16 text-center">
            <MessageSquareText size={28} className="text-ink-3" aria-hidden />
            <p className="text-[15px] font-semibold">Nothing in review</p>
            <p className="max-w-md text-sm text-ink-2">
              In a course, select <strong>Share</strong> to create a review link. Reviewers can comment on any block without an account.{" "}
              <Link href="/help/preview-and-review" className="text-accent underline underline-offset-2">
                How review works
              </Link>
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {items.map((c) => (
              <li key={c.id}>
                <Link href={`/courses/${c.id}?comments=1`} className="card block p-4 transition hover:shadow-[0_10px_30px_-14px_rgb(0_0_0/0.2)]">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-[15.5px] font-semibold tracking-tight">{c.title}</h2>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-3">
                        <span className="inline-flex items-center gap-1">
                          <Link2 size={13} aria-hidden /> {c.reviewLinks.length ? `${c.reviewLinks.length} active review link${c.reviewLinks.length === 1 ? "" : "s"}` : "No active review link"}
                        </span>
                        <span>{c.owner.id === user.id ? "Your course" : c.owner.name}</span>
                        {c.latest && <span>Last comment {relative(c.latest)}</span>}
                      </p>
                    </div>
                    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold ${c.comments.length ? "bg-amber-100 text-amber-900" : "bg-black/[0.05] text-ink-2"}`}>
                      <MessageSquareText size={12} aria-hidden /> {c.comments.length} open
                    </span>
                  </div>
                  {c.comments[0] && (
                    <p className="mt-3 line-clamp-2 border-l-2 border-line pl-3 text-[13.5px] text-ink-2">
                      <strong className="font-semibold text-ink">{c.comments[0].authorName}:</strong> {c.comments[0].body}
                    </p>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </AppShell>
  );
}
