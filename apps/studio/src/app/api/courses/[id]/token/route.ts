import { currentUser, mintCollabToken } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** Short-lived collab token for this course (the provider refetches it on reconnect). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  if (!(await prisma.course.findUnique({ where: { id }, select: { id: true } }))) return new Response("Not found", { status: 404 });
  return Response.json({ token: await mintCollabToken(user, id) });
}
