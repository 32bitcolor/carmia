import { startFileReview } from "@/lib/file-reviews";
import { linkRoute } from "@/lib/org-links";
import { errorText } from "@/lib/error-text";
import { readJson } from "@/lib/read-body";

/** Start reviewing a file: name, optional email, and the link's password if it has one. Sets the reviewer cookie. */
async function POST_handler(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const b = ((await readJson(req, 20_000)) ?? {}) as { name?: string; email?: string; password?: string };
  try {
    await startFileReview((await params).token, { name: b.name ?? "", email: b.email, password: b.password });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: errorText(e, "Couldn't start the review.") }, { status: 400 });
  }
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const POST = linkRoute("file-review", "token", POST_handler);
