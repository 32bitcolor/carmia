import { currentUser } from "@/lib/auth";
import { fail } from "@/lib/file-review-http";
import { addFileComment, listFileComments, type Anchor } from "@/lib/file-reviews";
import { prisma } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const id = (await params).id;
  if (!(await prisma.fileReview.count({ where: { id, deletedAt: null } }))) return Response.json({ error: "That file review doesn't exist." }, { status: 404 });
  return Response.json({ comments: await listFileComments(id) });
}

/** A team comment or reply: { body, parentId?, version?, anchor? } */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't comment." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { body?: string; parentId?: string; version?: number; anchor?: Anchor };
  try {
    return Response.json({ id: await addFileComment({ fileReviewId: (await params).id, version: b.version, parentId: b.parentId, anchor: b.anchor, body: b.body ?? "", author: { name: user.name, email: user.email, userId: user.id } }) });
  } catch (e) {
    return fail(e);
  }
}
