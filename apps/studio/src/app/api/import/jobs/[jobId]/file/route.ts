import { rm } from "node:fs/promises";
import { receive } from "@/lib/assets";
import { currentUser } from "@/lib/auth";
import { takeUpload } from "@/lib/chunked-upload";
import { BULK_LIMITS } from "@/lib/import-jobs";
import { assertAwaitingFile, ImportError, receiveFile, uploadFailed } from "@/lib/import-queue";
import { errorText } from "@/lib/error-text";

/**
 * The file for one job of a bulk import, as the raw request body (streamed to disk), or a finished chunked
 * upload from /api/import/uploads: POST /api/import/jobs/<id>/file[?upload=<uploadId>] → { job }.
 * Not behind proxy.ts (it would buffer the body), so auth is checked here.
 */
export async function POST(req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't create courses." }, { status: 403 });
  const { jobId } = await params;
  // Someone else's job, or one that isn't waiting for a file: refuse before reading a byte.
  try {
    await assertAwaitingFile(user, jobId);
  } catch (e) {
    return Response.json({ error: errorText(e, "That import doesn't exist.") }, { status: e instanceof ImportError ? e.status : 500 });
  }
  const uploadId = new URL(req.url).searchParams.get("upload");
  let upload: { tmp: string; bytes: number };
  try {
    if (uploadId) upload = await takeUpload(user.id, uploadId);
    else {
      if (!req.body) return Response.json({ error: "Send the file." }, { status: 400 });
      if (Number(req.headers.get("content-length") ?? 0) > BULK_LIMITS.fileBytes) throw new Error("TOO_LARGE");
      upload = await receive(req.body, BULK_LIMITS.fileBytes);
    }
  } catch (e) {
    const big = e instanceof Error && e.message === "TOO_LARGE";
    const msg = big ? "The file is too large to import." : e instanceof Error && uploadId ? e.message : "The upload was interrupted. Check your connection and retry.";
    await uploadFailed(user, jobId, msg).catch(() => {});
    return Response.json({ error: msg }, { status: big ? 413 : 400 });
  }
  try {
    return Response.json({ job: await receiveFile(user, jobId, upload.tmp, upload.bytes) });
  } catch (e) {
    await rm(upload.tmp, { force: true });
    return Response.json({ error: errorText(e, "The file couldn't be received.") }, { status: e instanceof ImportError ? e.status : 500 });
  }
}
