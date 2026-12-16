import { addFileComment, currentFileReviewer, fileReviewByToken, listFileComments, type Anchor } from "@/lib/file-reviews";

async function session(token: string) {
  const r = await fileReviewByToken(token);
  if ("error" in r) return { error: Response.json({ error: r.error }, { status: 404 }) } as const;
  const reviewer = await currentFileReviewer(r.review.id);
  if (!reviewer) return { error: Response.json({ error: "Enter your name to comment." }, { status: 401 }) } as const;
  return { review: r.review, reviewer } as const;
}

/** Every thread on this file (every reviewer on the link sees them). */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const s = await session((await params).token);
  if ("error" in s) return s.error;
  return Response.json({ comments: await listFileComments(s.review.id) });
}

/** { body, parentId?, version?, anchor? } */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const s = await session((await params).token);
  if ("error" in s) return s.error;
  const b = (await req.json().catch(() => ({}))) as { body?: string; parentId?: string; version?: number; anchor?: Anchor };
  try {
    return Response.json({ id: await addFileComment({ fileReviewId: s.review.id, version: b.version, parentId: b.parentId, anchor: b.anchor, body: b.body ?? "", author: { name: s.reviewer.name, email: s.reviewer.email } }) });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Couldn't post the comment." }, { status: 400 });
  }
}
