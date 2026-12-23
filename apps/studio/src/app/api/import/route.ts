import { rm } from "node:fs/promises";
import { readFile } from "node:fs/promises";
import { receive } from "@/lib/assets";
import { currentUser } from "@/lib/auth";
import { IMPORT_MAX, importCourse } from "@/lib/course-import";
import { errorText } from "@/lib/error-text";

/**
 * Import a file as a new course. The file is the raw request body:
 *   POST /api/import?name=<filename>[&notes=1][&deck=1]
 * Markdown, HTML, Word (.docx), PowerPoint (.pptx), PDF, or a Rise 360 export (.zip).
 * Not behind proxy.ts (it would buffer the body), so auth is checked here.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't create courses." }, { status: 403 });
  const url = new URL(req.url);
  const name = (url.searchParams.get("name") ?? "upload").slice(0, 200);
  if (Number(req.headers.get("content-length") ?? 0) > IMPORT_MAX || !req.body) return Response.json({ error: "That file is too large (max 100 MB)." }, { status: 413 });
  let upload;
  try {
    upload = await receive(req.body, IMPORT_MAX);
  } catch (e) {
    const big = e instanceof Error && e.message === "TOO_LARGE";
    return Response.json({ error: big ? "That file is too large (max 100 MB)." : "Upload interrupted." }, { status: big ? 413 : 400 });
  }
  try {
    const data = new Uint8Array(await readFile(upload.tmp));
    const result = await importCourse(user, name, data, { notes: url.searchParams.get("notes") === "1", deck: url.searchParams.get("deck") === "1" });
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: errorText(e, "The file couldn't be imported.") }, { status: 422 });
  } finally {
    await rm(upload.tmp, { force: true });
  }
}
