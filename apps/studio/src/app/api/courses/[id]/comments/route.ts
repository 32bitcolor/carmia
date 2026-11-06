import { courseAccess } from "@/lib/access";
import { currentUser } from "@/lib/auth";
import { listComments } from "@/lib/reviews";

/** Every comment thread on the course (review links and team), for the editor's comments panel. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  if ((await courseAccess(user, id)) === "none") return Response.json({ error: "Not found." }, { status: 404 });
  const status = new URL(req.url).searchParams.get("status");
  return Response.json({ comments: await listComments({ courseId: id, ...(status === "OPEN" || status === "RESOLVED" ? { status } : {}) }) });
}
