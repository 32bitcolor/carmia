import type { Course } from "@courseforge/schema";
import { connection } from "next/server";
import { Logo } from "@/components/AuthCard";
import { ReviewGate, ReviewRoom } from "@/components/review/ReviewRoom";
import { currentReviewer, linkByToken } from "@/lib/reviews";

export const metadata = { title: "Course review", robots: { index: false } };

export default async function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const r = await linkByToken(token);
  if ("error" in r)
    return (
      <main className="grid min-h-screen place-items-center p-6">
        <div className="card max-w-sm p-6 text-center">
          <Logo />
          <h1 className="mt-3 text-lg font-bold">Review unavailable</h1>
          <p className="mt-1 text-sm text-ink-2">{r.error} Ask the person who shared it for a new link.</p>
        </div>
      </main>
    );
  const reviewer = await currentReviewer(r.link.id);
  const course = r.link.snapshot as unknown as Course;
  if (!reviewer) return <ReviewGate token={token} title={r.link.title} courseTitle={course.title} needsPassword={!!r.link.passwordHash} />;
  return <ReviewRoom token={token} title={r.link.title} course={course} reviewer={reviewer.name} commentsOff={r.link.commentsOff} />;
}
