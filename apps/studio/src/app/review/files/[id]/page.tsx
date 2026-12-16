import { ArrowLeft, Clock, Lock, MessageSquareOff, Power } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { FileReviewRoom } from "@/components/review/FileReviewRoom";
import { FileReviewToolbar } from "@/components/review/FileReviewControls";
import { requireUser } from "@/lib/auth";
import { getFileReview } from "@/lib/file-reviews";

export const metadata = { title: "File review" };

const KIND = { video: "Video", pdf: "PDF", image: "Image" } as const;

/** The team's view of a file in review: the file, its versions and every comment, with the link's controls. */
export default async function FileReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const fr = await getFileReview(user, (await params).id);
  if (!fr) notFound();
  const chip = "inline-flex items-center gap-1 rounded-full bg-black/[0.05] px-2 py-0.5 text-[11.5px] font-semibold text-ink-2";
  return (
    <AppShell user={user} active="review">
      <main className="flex h-[100dvh] min-h-0 flex-col">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-white px-4 py-3">
          <Link href="/review" className="btn-ghost h-8 px-2" aria-label="Back to In review">
            <ArrowLeft size={16} />
          </Link>
          <h1 className="min-w-0 truncate text-[17px] font-bold tracking-tight">{fr.title}</h1>
          <span className={chip}>{KIND[fr.kind]}</span>
          <span className="text-[12.5px] text-ink-3">Shared by {fr.owner.id === user.id ? "you" : fr.owner.name}</span>
          {fr.revoked && (
            <span className={`${chip} bg-red-50 text-red-800`}>
              <Power size={11} aria-hidden /> Link off
            </span>
          )}
          {fr.commentsOff && (
            <span className={chip}>
              <MessageSquareOff size={11} aria-hidden /> Comments off
            </span>
          )}
          {fr.hasPassword && (
            <span className={chip}>
              <Lock size={11} aria-hidden /> Password
            </span>
          )}
          {fr.expiresAt && (
            <span className={chip}>
              <Clock size={11} aria-hidden /> {new Date(fr.expiresAt) < new Date() ? "Expired" : `Expires ${new Date(fr.expiresAt).toLocaleDateString()}`}
            </span>
          )}
        </div>
        <div className="min-h-0 flex-1">
          <FileReviewRoom
            api={`/api/file-reviews/${fr.id}`}
            kind={fr.kind}
            versions={fr.versions}
            currentVersion={fr.version}
            canComment={fr.canComment}
            closedNote="Viewers can read the conversation but not add to it."
            canResolve={fr.canComment}
            toolbar={<FileReviewToolbar fr={fr} />}
          />
        </div>
      </main>
    </AppShell>
  );
}
