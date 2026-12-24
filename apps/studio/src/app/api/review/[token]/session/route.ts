import { startReview } from "@/lib/reviews";
import { linkRoute } from "@/lib/org-links";
import { errorText } from "@/lib/error-text";
import { readJson } from "@/lib/read-body";

/** Start reviewing: name (and the link's password, if it has one). Sets the reviewer cookie. */
async function POST_handler(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const body = ((await readJson(req, 20_000)) ?? {}) as { name?: string; email?: string; password?: string; invite?: string };
  try {
    await startReview(token, { name: body.name ?? "", email: body.email, password: body.password, invite: body.invite });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: errorText(e, "Couldn't start the review.") }, { status: 400 });
  }
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const POST = linkRoute("review", "token", POST_handler);
