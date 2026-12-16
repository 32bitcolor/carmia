import { currentUser } from "@/lib/auth";
import { fail } from "@/lib/file-review-http";
import { setFileCommentStatus } from "@/lib/file-reviews";

/** Resolve or reopen a thread: { status: "OPEN" | "RESOLVED" } */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; cid: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { status?: string };
  if (b.status !== "OPEN" && b.status !== "RESOLVED") return Response.json({ error: "status must be OPEN or RESOLVED" }, { status: 400 });
  try {
    await setFileCommentStatus(user, (await params).cid, b.status);
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e, 403);
  }
}
