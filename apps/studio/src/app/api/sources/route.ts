import { receive } from "@/lib/assets";
import { currentUser } from "@/lib/auth";
import { addSourceFile, SOURCE_MAX } from "@/lib/source-content";
import { errorText } from "@/lib/error-text";

/**
 * Add a source file to a course (raw request body, streamed to disk):
 *   POST /api/sources?course=<id>&name=<filename>
 * Not behind proxy.ts (it would buffer the body), so auth is checked here.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const url = new URL(req.url);
  const courseId = url.searchParams.get("course") ?? "";
  const name = (url.searchParams.get("name") ?? "upload").slice(0, 200);
  const big = `That file is too large (max ${Math.round(SOURCE_MAX / 1048576)} MB).`;
  if (Number(req.headers.get("content-length") ?? 0) > SOURCE_MAX || !req.body) return Response.json({ error: big }, { status: 413 });
  let upload;
  try {
    upload = await receive(req.body, SOURCE_MAX);
  } catch (e) {
    const tooBig = e instanceof Error && e.message === "TOO_LARGE";
    return Response.json({ error: tooBig ? big : "Upload interrupted." }, { status: tooBig ? 413 : 400 });
  }
  try {
    return Response.json(await addSourceFile(user, courseId, name, upload.tmp));
  } catch (e) {
    return Response.json({ error: errorText(e, "The file couldn't be added.") }, { status: 422 });
  }
}
