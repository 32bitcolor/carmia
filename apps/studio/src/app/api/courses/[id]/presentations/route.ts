import { courseAccess } from "@/lib/access";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

/**
 * A Training Deck presented live from the studio's Present button: POST /api/courses/<id>/presentations → { id }.
 * The deck then reports to /api/courses/<id>/presentations/<pid> as slides change (Analytics → Presented live).
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  if ((await courseAccess(user, id)) === "none") return Response.json({ error: "Not found." }, { status: 404 });
  const p = await prisma.deckPresentation.create({ data: { courseId: id, userId: user.id }, select: { id: true } });
  return Response.json(p);
}
