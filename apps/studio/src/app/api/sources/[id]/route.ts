import { Readable } from "node:stream";
import { currentUser } from "@/lib/auth";
import { openSource } from "@/lib/source-content";

/** Download a source file's original (course collaborators only). Always an attachment, never inline. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const f = await openSource(user, (await params).id).catch(() => null);
  if (!f) return Response.json({ error: "Not found." }, { status: 404 });
  return new Response(Readable.toWeb(f.stream) as ReadableStream, {
    headers: {
      "content-type": "application/octet-stream",
      "content-length": String(f.size),
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
}
