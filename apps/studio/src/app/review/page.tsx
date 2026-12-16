import { FileText, Film, Image as ImageIcon, Link2, MessageSquareText } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { ShareFileButton } from "@/components/review/FileReviewControls";
import { listFileReviews } from "@/lib/file-reviews";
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
  const files = await listFileReviews();
  const open = items.reduce((n, i) => n + i.comments.length, 0) + files.reduce((n, f) => n + f.open.length, 0);
  const total = items.length + files.length;

  return (
    <AppShell user={user} active="review">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-bold tracking-tight">In review</h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-2">
              {total === 0
                ? "Courses and files you share for review appear here, with the comments reviewers leave."
                : `${total} item${total === 1 ? "" : "s"} in review · ${open} open comment${open === 1 ? "" : "s"}`}
            </p>
          </div>
          {user.role !== "VIEWER" && <ShareFileButton />}
        </div>

        {files.length > 0 && (
          <section aria-labelledby="files-h" className="space-y-3">
            <h2 id="files-h" className="text-[13px] font-bold uppercase tracking-wide text-ink-3">
              Files
            </h2>
            <ul className="space-y-3">
              {files.map((f) => {
                const Icon = f.kind === "video" ? Film : f.kind === "pdf" ? FileText : ImageIcon;
                return (
                  <li key={f.id}>
                    <Link href={`/review/files/${f.id}`} className="card block p-4 transition hover:shadow-[0_10px_30px_-14px_rgb(0_0_0/0.2)]">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="flex items-center gap-2 truncate text-[15.5px] font-semibold tracking-tight">
                            <Icon size={16} className="shrink-0 text-ink-3" aria-hidden /> {f.title}
                          </h3>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-3">
                            <span>{f.kind === "pdf" ? "PDF" : f.kind === "video" ? "Video" : "Image"} · version {f.version}</span>
                            <span>{f.owner.id === user.id ? "Shared by you" : `Shared by ${f.owner.name}`}</span>
                            {(f.revoked || f.expired) && <span className="font-semibold text-red-800">{f.revoked ? "Link off" : "Link expired"}</span>}
                            {f.latest && <span>Last comment {relative(f.latest)}</span>}
                          </p>
                        </div>
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold ${f.open.length ? "bg-amber-100 text-amber-900" : "bg-black/[0.05] text-ink-2"}`}>
                          <MessageSquareText size={12} aria-hidden /> {f.open.length} open
                        </span>
                      </div>
                      {f.open[0] && (
                        <p className="mt-3 line-clamp-2 border-l-2 border-line pl-3 text-[13.5px] text-ink-2">
                          <strong className="font-semibold text-ink">{f.open[0].authorName}:</strong> {f.open[0].body}
                        </p>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {files.length > 0 && items.length > 0 && (
          <h2 className="text-[13px] font-bold uppercase tracking-wide text-ink-3">Courses</h2>
        )}
        {total === 0 ? (
          <div className="card grid place-items-center gap-2 px-6 py-16 text-center">
            <MessageSquareText size={28} className="text-ink-3" aria-hidden />
            <p className="text-[15px] font-semibold">Nothing in review</p>
            <p className="max-w-md text-sm text-ink-2">
              In a course, select <strong>Share</strong> to create a review link, or select <strong>Review a file</strong> to share a video, PDF or image. Reviewers comment without an account.{" "}
              <Link href="/help/preview-and-review" className="text-accent underline underline-offset-2">
                How review works
              </Link>
            </p>
          </div>
        ) : items.length === 0 ? null : (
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
