import { completeReview, currentReviewer, linkByToken } from "@/lib/reviews";
import { linkRoute } from "@/lib/org-links";

/** A reviewer says they've finished reviewing (or takes it back): { done: boolean }. The course owner is notified. */
async function POST_handler(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await linkByToken((await params).token);
  if ("error" in r) return Response.json({ error: r.error }, { status: 404 });
  const reviewer = await currentReviewer(r.link.id);
  if (!reviewer) return Response.json({ error: "Start reviewing first." }, { status: 403 });
  const { done } = (await req.json().catch(() => ({}))) as { done?: boolean };
  await completeReview(reviewer, done !== false);
  return Response.json({ ok: true, done: done !== false });
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const POST = linkRoute("review", "token", POST_handler);
