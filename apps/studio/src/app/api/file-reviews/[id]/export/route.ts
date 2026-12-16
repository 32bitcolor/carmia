import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fileCommentsCsv } from "@/lib/file-reviews";

/** Every comment as CSV. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return new Response("Sign in first.", { status: 401 });
  const id = (await params).id;
  const fr = await prisma.fileReview.findFirst({ where: { id, deletedAt: null }, select: { title: true } });
  if (!fr) return new Response("Not found", { status: 404 });
  const name = `${fr.title.replace(/[^\w\- ]+/g, "").trim() || "file-review"} comments.csv`;
  return new Response(await fileCommentsCsv(id), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
}
