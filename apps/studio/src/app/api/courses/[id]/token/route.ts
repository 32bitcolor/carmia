import { asLevel, courseAccess } from "@/lib/access";
import { currentUser, mintCollabToken } from "@/lib/auth";

/** Short-lived collab token for this course (the provider refetches it on reconnect). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const level = await courseAccess(user, id);
  if (level === "none") return new Response("Not found", { status: 404 });
  // View-only access gets a read-only connection.
  return Response.json({ token: await mintCollabToken(asLevel(user, level), id), level });
}
