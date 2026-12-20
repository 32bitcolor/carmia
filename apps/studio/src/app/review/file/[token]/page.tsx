import { connection } from "next/server";
import { Logo } from "@/components/AuthCard";
import { FileReviewRoom } from "@/components/review/FileReviewRoom";
import { ReviewGate } from "@/components/review/ReviewRoom";
import { currentFileReviewer, fileReviewByToken } from "@/lib/file-reviews";
import { prisma } from "@/lib/db";
import { inLinkOrg } from "@/lib/org-links";

export const metadata = { title: "File review", robots: { index: false } };

/** A reviewer's view of a shared file: name (and password) first, then the file beside the conversation. */
async function ReviewFilePageInner({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const r = await fileReviewByToken(token);
  if ("error" in r)
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <div className="card max-w-sm p-6 text-center">
          <Logo />
          <h1 className="mt-3 text-lg font-bold">Review unavailable</h1>
          <p className="mt-1 text-sm text-ink-2">{r.error} Ask the person who shared it for a new link.</p>
        </div>
      </main>
    );
  const reviewer = await currentFileReviewer(r.review.id);
  if (!reviewer) return <ReviewGate token={token} title={r.review.title} courseTitle={r.review.title} needsPassword={!!r.review.passwordHash} endpoint={`/api/file-review/${token}/session`} team="team that shared it" />;
  const versions = await prisma.fileReviewVersion.findMany({ where: { fileReviewId: r.review.id }, orderBy: { number: "asc" }, select: { number: true, name: true, createdAt: true } });
  return (
    <div className="grid h-[100dvh] grid-rows-[52px_1fr] bg-canvas">
      <header className="flex items-center gap-3 border-b border-line bg-white px-4">
        <Logo />
        <p className="min-w-0 truncate text-sm font-semibold">{r.review.title}</p>
        <p className="ml-auto shrink-0 text-[12.5px] text-ink-3">
          Commenting as <strong className="text-ink-2">{reviewer.name}</strong>
        </p>
      </header>
      <div className="min-h-0">
        <FileReviewRoom
          api={`/api/file-review/${token}`}
          kind={r.review.kind as "video" | "pdf" | "image"}
          versions={versions.map((v) => ({ number: v.number, name: v.name, createdAt: v.createdAt.toISOString(), src: `/api/file-review/${token}/file?v=${v.number}` }))}
          currentVersion={r.review.version}
          canComment={!r.review.commentsOff}
          closedNote="Comments are turned off for this review. You can still look at the file and read the conversation."
          canResolve={false}
        />
      </div>
    </div>
  );
}

/** Renders in the organization the link belongs to (lib/org-links.ts). */
export default async function ReviewFilePage(props: { params: Promise<{ token: string }> }) {
  return inLinkOrg("file-review", (await props.params).token, () => ReviewFilePageInner(props));
}
