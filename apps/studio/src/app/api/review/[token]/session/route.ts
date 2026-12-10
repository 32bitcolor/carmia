import { startReview } from "@/lib/reviews";

/** Start reviewing: name (and the link's password, if it has one). Sets the reviewer cookie. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const body = (await req.json().catch(() => ({}))) as { name?: string; email?: string; password?: string; invite?: string };
  try {
    await startReview(token, { name: body.name ?? "", email: body.email, password: body.password, invite: body.invite });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Couldn't start the review." }, { status: 400 });
  }
}
