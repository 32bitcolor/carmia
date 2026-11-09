import { courseAccess } from "@/lib/access";
import { currentUser } from "@/lib/auth";
import { tavoroLinks } from "@/lib/suite-api";

/** The Tavoro cards this course is linked to (docs/TAVORO.md), for the editor's header. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  if ((await courseAccess(user, id)) === "none") return new Response("Not found", { status: 404 });
  return Response.json({ cards: await tavoroLinks(id) }, { headers: { "cache-control": "no-store" } });
}
