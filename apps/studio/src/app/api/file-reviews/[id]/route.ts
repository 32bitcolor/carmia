import { currentUser } from "@/lib/auth";
import { fail } from "@/lib/file-review-http";
import { deleteFileReview, getFileReview, updateFileReview } from "@/lib/file-reviews";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const fr = await getFileReview(user, (await params).id);
  return fr ? Response.json(fr) : Response.json({ error: "That file review doesn't exist." }, { status: 404 });
}

/** Change settings: { title?, password? (string, or null to remove), expiresDays? (number, or null for never), commentsOff?, on? } */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    await updateFileReview(user, (await params).id, {
      ...(typeof b.title === "string" && { title: b.title }),
      ...((typeof b.password === "string" || b.password === null) && { password: b.password as string | null }),
      ...((typeof b.expiresDays === "number" || b.expiresDays === null) && { expiresDays: b.expiresDays as number | null }),
      ...(typeof b.commentsOff === "boolean" && { commentsOff: b.commentsOff }),
      ...(typeof b.on === "boolean" && { on: b.on }),
    });
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e, 403);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    await deleteFileReview(user, (await params).id);
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e, 403);
  }
}
