import { checkChunkedAsset } from "@/lib/assets";
import { currentUser } from "@/lib/auth";
import { startUpload } from "@/lib/chunked-upload";
import { errorText } from "@/lib/error-text";

/**
 * Start a chunked upload of a video or audio file too big for one request:
 *   POST /api/assets/uploads { name, size } → { id, chunkBytes }
 * then PUT each chunk to /api/assets/uploads/<id>?offset=N, then POST /api/assets?name=…&upload=<id> to store it.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't upload." }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { name?: unknown; size?: unknown } | null;
  if (typeof b?.name !== "string" || typeof b.size !== "number") return Response.json({ error: "Send the file's name and size." }, { status: 400 });
  try {
    return Response.json(await startUpload(user.id, b.name, b.size, checkChunkedAsset));
  } catch (e) {
    return Response.json({ error: errorText(e, "Couldn't start the upload.") }, { status: 422 });
  }
}
