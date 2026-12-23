import { currentUser } from "@/lib/auth";
import { cancelUpload, putChunk } from "@/lib/chunked-upload";
import { errorText } from "@/lib/error-text";

/**
 * One chunk of a chunked asset upload, as the raw body: PUT /api/assets/uploads/<id>?offset=N → { received, size }.
 * A wrong offset (a retry after a dropped connection) writes nothing and answers 409 with what the server has.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ uploadId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const offset = Number(new URL(req.url).searchParams.get("offset"));
  if (!Number.isSafeInteger(offset) || offset < 0 || !req.body) return Response.json({ error: "Send the chunk and its offset." }, { status: 400 });
  try {
    const r = await putChunk(user.id, (await params).uploadId, offset, req.body);
    return Response.json({ received: r.received, size: r.size }, { status: r.ok ? 200 : 409 });
  } catch (e) {
    return Response.json({ error: errorText(e, "Upload failed.") }, { status: 400 });
  }
}

/** Abandon a chunked upload. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ uploadId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    await cancelUpload(user.id, (await params).uploadId);
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 404 });
  }
}
