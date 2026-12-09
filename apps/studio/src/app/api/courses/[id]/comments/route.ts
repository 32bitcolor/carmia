import { courseAccess } from "@/lib/access";
import { currentUser } from "@/lib/auth";
import { readLiveCourse } from "@/lib/live-docs";
import { commentsCsv, listComments } from "@/lib/reviews";

/**
 * Every comment thread on the course (review links and team), for the editor's comments panel.
 * ?format=csv downloads them as a spreadsheet (Rise's "Export comments"); ?status=OPEN|RESOLVED filters.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await params;
  if ((await courseAccess(user, id)) === "none") return Response.json({ error: "Not found." }, { status: 404 });
  const q = new URL(req.url).searchParams;
  const s = q.get("status");
  const status = s === "OPEN" || s === "RESOLVED" ? s : undefined;
  if (q.get("format") === "csv") {
    const course = await readLiveCourse(id, user);
    if (!course) return Response.json({ error: "Not found." }, { status: 404 });
    const slug = course.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "course";
    return new Response(await commentsCsv(id, course, status), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${slug}-comments.csv"`, "cache-control": "no-store" },
    });
  }
  return Response.json({ comments: await listComments({ courseId: id, ...(status && { status }) }) });
}
