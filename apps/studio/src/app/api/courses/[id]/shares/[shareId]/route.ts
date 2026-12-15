import { currentUser } from "@/lib/auth";
import { shareCsv, shareResults } from "@/lib/share-links";

/** GET: a share link's results as CSV (guest emails only for owners and the link's creator). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; shareId: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id, shareId } = await params;
  const r = await shareResults(user, shareId).catch(() => null);
  if (!r || r.courseId !== id) return new Response("Not found", { status: 404 });
  return new Response(shareCsv(r), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="share-link-results.csv"`, "cache-control": "no-store" } });
}
