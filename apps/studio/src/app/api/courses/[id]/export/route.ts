import { jwtVerify } from "jose";
import { Y, readCourse } from "@courseforge/collab";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { buildWebExport } from "@/lib/export";

/**
 * Download the course:
 *   ?format=json (default)  the course document (the format the player and MCP tools use)
 *   ?format=web             a self-contained website (.zip) that opens offline
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Either a signed-in user, or a signed 1-hour link minted by the MCP export_course tool.
  const sig = new URL(req.url).searchParams.get("sig");
  const signed = sig
    ? await jwtVerify(sig, new TextEncoder().encode(process.env.SESSION_SECRET ?? ""), { audience: "export" }).then((r) => r.payload.course === id, () => false)
    : false;
  if (!signed && !(await currentUser())) return new Response("Unauthorized", { status: 401 });
  const row = await prisma.course.findUnique({ where: { id } });
  if (!row) return new Response("Not found", { status: 404 });
  const doc = new Y.Doc();
  Y.applyUpdate(doc, new Uint8Array(row.yjsState));
  const course = readCourse(doc);
  const slug = course.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "course";
  if (new URL(req.url).searchParams.get("format") === "web") {
    try {
      const { zip, missing } = await buildWebExport(course);
      return new Response(new Uint8Array(zip), {
        headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${slug}-website.zip"`, ...(missing.length ? { "x-courseforge-missing": String(missing.length) } : {}) },
      });
    } catch (e) {
      return Response.json({ error: e instanceof Error ? e.message : "Export failed." }, { status: 500 });
    }
  }
  return new Response(JSON.stringify(course, null, 2), {
    headers: { "content-type": "application/json", "content-disposition": `attachment; filename="${slug}.courseforge.json"` },
  });
}
