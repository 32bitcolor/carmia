import { addComment, currentReviewer, linkByToken, linkCourse, listComments } from "@/lib/reviews";
import { linkRoute } from "@/lib/org-links";
import { errorText } from "@/lib/error-text";
import { readJson } from "@/lib/read-body";

async function session(token: string) {
  const r = await linkByToken(token);
  if ("error" in r) return { error: Response.json({ error: r.error }, { status: 404 }) } as const;
  const reviewer = await currentReviewer(r.link.id);
  if (!reviewer) return { error: Response.json({ error: "Enter your name to comment." }, { status: 401 }) } as const;
  return { link: r.link, reviewer } as const;
}

/** This link's comment threads (every reviewer on the link sees them). */
async function GET_handler(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const s = await session((await params).token);
  if ("error" in s) return s.error;
  return Response.json({ comments: await listComments({ courseId: s.link.courseId, linkId: s.link.id }) });
}

async function POST_handler(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const s = await session((await params).token);
  if ("error" in s) return s.error;
  const b = ((await readJson(req, 200_000)) ?? {}) as { lessonId?: string; blockId?: string; parentId?: string; body?: string; suggest?: { unit?: unknown; text?: unknown } };
  const suggest = b.suggest && typeof b.suggest.unit === "string" && typeof b.suggest.text === "string" ? { unit: b.suggest.unit, text: b.suggest.text } : undefined;
  const snapshot = await linkCourse(s.link.id);
  if (b.blockId && !snapshot.lessons.some((l) => l.blocks.some((x) => x.id === b.blockId))) return Response.json({ error: "That block isn't in this review." }, { status: 400 });
  try {
    const id = await addComment({ courseId: s.link.courseId, linkId: s.link.id, lessonId: b.lessonId, blockId: b.blockId, parentId: b.parentId, body: b.body ?? "", author: { name: s.reviewer.name, email: s.reviewer.email }, snapshot, version: s.link.version, suggest });
    return Response.json({ id });
  } catch (e) {
    return Response.json({ error: errorText(e, "Couldn't post the comment.") }, { status: 400 });
  }
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const GET = linkRoute("review", "token", GET_handler);
export const POST = linkRoute("review", "token", POST_handler);
