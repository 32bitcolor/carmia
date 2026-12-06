import { courseAccess } from "@/lib/access";
import { currentUser } from "@/lib/auth";
import { surveyCsv, surveyResults } from "@/lib/surveys";

/** GET: the course's survey results (from its live packages) as CSV. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  if ((await courseAccess(user, id)) === "none") return new Response("Not found", { status: 404 });
  return new Response(surveyCsv(await surveyResults(id)), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="survey-results.csv"`, "cache-control": "no-store" } });
}
