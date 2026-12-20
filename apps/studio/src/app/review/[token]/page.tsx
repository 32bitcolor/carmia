import type { Course } from "@carmia/schema";
import { connection } from "next/server";
import { Logo } from "@/components/AuthCard";
import { ReviewGate, ReviewRoom } from "@/components/review/ReviewRoom";
import { prisma } from "@/lib/db";
import { currentReviewer, linkByToken, listReviewVersions, reviewVersionSnapshot, reviewDone } from "@/lib/reviews";
import { inLinkOrg } from "@/lib/org-links";

export const metadata = { title: "Course review", robots: { index: false } };

async function ReviewPageInner({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ v?: string; invite?: string }> }) {
  await connection();
  const { token } = await params;
  const r = await linkByToken(token);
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
  const reviewer = await currentReviewer(r.link.id);
  const current = r.link.snapshot as unknown as Course;
  const sp = await searchParams;
  // An emailed invite (?invite=…) names the person; a session without it starts again so it's linked.
  const { requestByInvite } = await import("@/lib/review-requests");
  const invited = await requestByInvite(r.link.id, sp.invite);
  if (!reviewer || (invited && reviewer.invite !== invited.id))
    return (
      <ReviewGate
        token={token}
        title={r.link.title}
        courseTitle={current.title}
        needsPassword={!!r.link.passwordHash}
        invite={invited ? { token: sp.invite!, email: invited.email, message: invited.message, dueAt: invited.dueAt?.toISOString() ?? null } : undefined}
      />
    );
  const request = reviewer.invite ? await prisma.reviewRequest.findUnique({ where: { id: reviewer.invite }, select: { reviewLinkId: true, doneAt: true, dueAt: true } }) : null;
  const mine = request?.reviewLinkId === r.link.id ? request : null;
  // ?v=N opens an earlier version (read only); anything else is the current one.
  const asked = Number(sp.v);
  const older = Number.isInteger(asked) && asked > 0 && asked < r.link.version ? await reviewVersionSnapshot(r.link.id, asked) : null;
  const versions = (await listReviewVersions(r.link.id)).map((v) => ({ number: v.number, createdAt: v.createdAt.toISOString() }));
  return (
    <ReviewRoom
      key={older ? asked : r.link.version}
      token={token}
      title={r.link.title}
      course={older ?? current}
      reviewer={reviewer.name}
      commentsOff={r.link.commentsOff}
      version={older ? asked : r.link.version}
      currentVersion={r.link.version}
      versions={versions}
      done={mine ? !!mine.doneAt : await reviewDone(reviewer, r.link.version)}
      dueAt={mine?.dueAt?.toISOString() ?? null}
    />
  );
}

/** Renders in the organization the link belongs to (lib/org-links.ts). */
export default async function ReviewPage(props: { params: Promise<{ token: string }>; searchParams: Promise<{ v?: string; invite?: string }> }) {
  return inLinkOrg("review", (await props.params).token, () => ReviewPageInner(props));
}
