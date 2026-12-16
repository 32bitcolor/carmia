import { startFileReview } from "@/lib/file-reviews";

/** Start reviewing a file: name, optional email, and the link's password if it has one. Sets the reviewer cookie. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const b = (await req.json().catch(() => ({}))) as { name?: string; email?: string; password?: string };
  try {
    await startFileReview((await params).token, { name: b.name ?? "", email: b.email, password: b.password });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Couldn't start the review." }, { status: 400 });
  }
}
