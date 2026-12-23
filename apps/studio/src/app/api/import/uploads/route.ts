import { currentUser } from "@/lib/auth";
import { startUpload } from "@/lib/chunked-upload";
import { fileProblem } from "@/lib/import-jobs";
import { errorText } from "@/lib/error-text";

/**
 * Start a chunked upload of a file to import that's too big for one request (big Rise exports):
 *   POST /api/import/uploads { name, size } → { id, chunkBytes }
 * then PUT each chunk to /api/import/uploads/<id>?offset=N, then POST /api/import/jobs/<job>/file?upload=<id>.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't create courses." }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { name?: unknown; size?: unknown } | null;
  if (typeof b?.name !== "string" || typeof b.size !== "number") return Response.json({ error: "Send the file's name and size." }, { status: 400 });
  try {
    return Response.json(
      await startUpload(user.id, b.name, b.size, (name, size) => {
        const problem = fileProblem(name, size);
        if (problem) throw new Error(problem);
      }),
    );
  } catch (e) {
    return Response.json({ error: errorText(e, "Couldn't start the upload.") }, { status: 422 });
  }
}
