import { currentUser } from "@/lib/auth";
import { cancelJob, ImportError, reportProgress, retryJob, uploadFailed } from "@/lib/import-queue";
import { errorText } from "@/lib/error-text";

/**
 * Actions on one file of a bulk import:
 *   POST /api/import/jobs/<id> { action: "progress", uploaded: 0–1 }   upload progress (keeps the upload alive)
 *   POST … { action: "failed", error }   the browser couldn't send the file
 *   POST … { action: "cancel" }          cancel a file that's uploading or waiting
 *   POST … { action: "retry" }           try a failed file again → { job, needsFile }
 */
export async function POST(req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { jobId } = await params;
  const b = (await req.json().catch(() => null)) as { action?: string; uploaded?: number; error?: string } | null;
  try {
    switch (b?.action) {
      case "progress":
        await reportProgress(user, jobId, Number(b.uploaded));
        return new Response(null, { status: 204 });
      case "failed":
        await uploadFailed(user, jobId, String(b.error ?? ""));
        return new Response(null, { status: 204 });
      case "cancel":
        return Response.json({ job: await cancelJob(user, jobId) });
      case "retry":
        return Response.json(await retryJob(user, jobId));
      default:
        return Response.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch (e) {
    return Response.json({ error: errorText(e, "That didn't work.") }, { status: e instanceof ImportError ? e.status : 500 });
  }
}
