import { currentUser } from "@/lib/auth";
import { dismissBatch, getBatch, ImportError } from "@/lib/import-queue";

/** GET one batch; DELETE dismisses it from the status panel (the imported courses stay). */
export async function GET(_req: Request, { params }: { params: Promise<{ batchId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    return Response.json({ batch: await getBatch(user, (await params).batchId) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Not found." }, { status: e instanceof ImportError ? e.status : 500 });
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ batchId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    await dismissBatch(user, (await params).batchId);
    return new Response(null, { status: 204 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Couldn't dismiss it." }, { status: e instanceof ImportError ? e.status : 500 });
  }
}
