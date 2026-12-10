import { prisma } from "@/lib/db";
import { markDone } from "@/lib/review-requests";
import { currentReviewer, linkByToken } from "@/lib/reviews";

/** An invited reviewer says they've finished (or takes it back): { done: boolean }. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await linkByToken((await params).token);
  if ("error" in r) return Response.json({ error: r.error }, { status: 404 });
  const reviewer = await currentReviewer(r.link.id);
  if (!reviewer?.invite) return Response.json({ error: "Only people invited by email can mark a review as done." }, { status: 403 });
  const request = await prisma.reviewRequest.findUnique({ where: { id: reviewer.invite }, select: { reviewLinkId: true } });
  if (request?.reviewLinkId !== r.link.id) return Response.json({ error: "That invite has been withdrawn." }, { status: 403 });
  const { done } = (await req.json().catch(() => ({}))) as { done?: boolean };
  await markDone(reviewer.invite, done !== false);
  return Response.json({ ok: true, done: done !== false });
}
