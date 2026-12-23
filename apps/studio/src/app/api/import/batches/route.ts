import { currentUser } from "@/lib/auth";
import { createBatch, ImportError, listBatches, type BatchInput } from "@/lib/import-queue";
import { errorText } from "@/lib/error-text";

/**
 * Bulk import batches (not behind proxy.ts, so auth is checked here).
 *   GET  /api/import/batches → { batches } (the ones still on show in the status panel)
 *   POST /api/import/batches { files: [{ name, size }], folderId?, brandKitId?, notes?, deck?, skipped? } → { batch }
 * After creating a batch, upload each job's file to /api/import/jobs/<id>/file.
 */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  return Response.json({ batches: await listBatches(user) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as BatchInput | null;
  if (!body) return Response.json({ error: "Send the files to import." }, { status: 400 });
  try {
    return Response.json({ batch: await createBatch(user, body) });
  } catch (e) {
    return Response.json({ error: errorText(e, "The import couldn't start.") }, { status: e instanceof ImportError ? e.status : 500 });
  }
}
