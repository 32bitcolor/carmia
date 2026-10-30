import { currentUser } from "@/lib/auth";
import { listComments } from "@/lib/reviews";

/** Every comment thread on the course (review links and team), for the editor's comments panel. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const status = new URL(req.url).searchParams.get("status");
  return Response.json({ comments: await listComments({ courseId: (await params).id, ...(status === "OPEN" || status === "RESOLVED" ? { status } : {}) }) });
}
