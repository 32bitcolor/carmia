import { currentUser } from "@/lib/auth";
import { startUpload } from "@/lib/chunked-upload";
import { checkReviewUpload, fail } from "@/lib/file-review-http";

/**
 * Start a chunked upload for a file too big for one request (over 95 MB):
 *   POST /api/file-reviews/uploads { name, size } → { id, chunkBytes }
 * then PUT each chunk to /api/file-reviews/uploads/<id>?offset=N, then create the review (or a new version) with ?upload=<id>.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't share files for review." }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { name?: unknown; size?: unknown } | null;
  if (typeof b?.name !== "string" || typeof b.size !== "number") return Response.json({ error: "Send the file's name and size." }, { status: 400 });
  try {
    return Response.json(await startUpload(user.id, b.name, b.size, checkReviewUpload));
  } catch (e) {
    return fail(e, 422);
  }
}
