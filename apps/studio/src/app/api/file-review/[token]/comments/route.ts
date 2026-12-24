import { addFileComment, currentFileReviewer, fileReviewByToken, listFileComments, type Anchor } from "@/lib/file-reviews";
import { linkRoute } from "@/lib/org-links";
import { errorText } from "@/lib/error-text";
import { readJson } from "@/lib/read-body";

async function session(token: string) {
  const r = await fileReviewByToken(token);
  if ("error" in r) return { error: Response.json({ error: r.error }, { status: 404 }) } as const;
  const reviewer = await currentFileReviewer(r.review.id);
  if (!reviewer) return { error: Response.json({ error: "Enter your name to comment." }, { status: 401 }) } as const;
  return { review: r.review, reviewer } as const;
}

/** Every thread on this file (every reviewer on the link sees them). */
async function GET_handler(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const s = await session((await params).token);
  if ("error" in s) return s.error;
  return Response.json({ comments: await listFileComments(s.review.id) });
}

/** { body, parentId?, version?, anchor? } */
async function POST_handler(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const s = await session((await params).token);
  if ("error" in s) return s.error;
  const b = ((await readJson(req, 200_000)) ?? {}) as { body?: string; parentId?: string; version?: number; anchor?: Anchor };
  try {
    return Response.json({ id: await addFileComment({ fileReviewId: s.review.id, version: b.version, parentId: b.parentId, anchor: b.anchor, body: b.body ?? "", author: { name: s.reviewer.name, email: s.reviewer.email } }) });
  } catch (e) {
    return Response.json({ error: errorText(e, "Couldn't post the comment.") }, { status: 400 });
  }
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const GET = linkRoute("file-review", "token", GET_handler);
export const POST = linkRoute("file-review", "token", POST_handler);
