import { courseAccess } from "@/lib/access";
import { currentUser } from "@/lib/auth";
import { questionCsv, questionResults } from "@/lib/question-results";

/** GET: how learners did on each question (from the course's share links and live packages) as CSV. ?link=<id> for one. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  if ((await courseAccess(user, id)) === "none") return new Response("Not found", { status: 404 });
  const link = new URL(req.url).searchParams.get("link") ?? undefined;
  return new Response(questionCsv(await questionResults(id, link)), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="question-results.csv"`, "cache-control": "no-store" } });
}
