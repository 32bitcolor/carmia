import { rm } from "node:fs/promises";
import { currentUser } from "@/lib/auth";
import { fail, receiveUpload } from "@/lib/file-review-http";
import { createFileReview } from "@/lib/file-reviews";

/**
 * Share a file for review (raw request body, streamed to disk):
 *   POST /api/file-reviews?name=<filename>[&title=…][&password=…][&expiresDays=N]
 * Not behind proxy.ts (it would buffer the body), so auth is checked here, as in every /api/file-reviews route.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't share files for review." }, { status: 403 });
  const up = await receiveUpload(req, user.id);
  if (up instanceof Response) return up;
  const q = new URL(req.url).searchParams;
  try {
    return Response.json(await createFileReview(user, up, { title: q.get("title") ?? undefined, password: q.get("password") || undefined, expiresDays: Number(q.get("expiresDays")) || undefined }));
  } catch (e) {
    return fail(e, 422);
  } finally {
    await rm(up.tmp, { force: true });
  }
}
