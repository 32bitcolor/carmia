import { agentAuthorized, agentReport, signupEnabled } from "@/lib/tenants";

/** The host agent reports progress: { status: PROVISIONING | READY | FAILED | REMOVED, error? }. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!signupEnabled() || !agentAuthorized(req)) return Response.json({ error: "Not found." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { status?: string; error?: string };
  try {
    await agentReport((await params).id, String(body.status ?? ""), body.error);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Bad request." }, { status: 409 });
  }
}
