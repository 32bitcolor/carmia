import { Y, readCourse } from "@courseforge/collab";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** Download the course document as JSON (the format the player and MCP tools use). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const row = await prisma.course.findUnique({ where: { id } });
  if (!row) return new Response("Not found", { status: 404 });
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(row.yjsState));
  const course = readCourse(doc);
  const slug = course.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "course";
  return new Response(JSON.stringify(course, null, 2), {
    headers: { "content-type": "application/json", "content-disposition": `attachment; filename="${slug}.courseforge.json"` },
  });
}
