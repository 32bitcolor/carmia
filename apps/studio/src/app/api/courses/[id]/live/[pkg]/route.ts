import { atLeast, courseAccess } from "@/lib/access";
import { currentUser } from "@/lib/auth";
import { buildLivePackage } from "@/lib/live-packages";
import { jwtVerify } from "jose";
import { NO_ORG, orgOfCourse } from "@/lib/org-links";
import { withOrg } from "@/lib/org-context";
import { errorText } from "@/lib/error-text";
import { sessionKey } from "@/lib/session-secret";

/** Download a live package's zip (again): a signed-in user, or a signed 1-hour link from the MCP tools. */
async function handle(req: Request, { params }: { params: Promise<{ id: string; pkg: string }> }) {
  const { id, pkg } = await params;
  const sig = new URL(req.url).searchParams.get("sig");
  const signed = sig ? await jwtVerify(sig, sessionKey(), { audience: "live-package" }).then((r) => r.payload.pkg === pkg, () => false) : false;
  const user = signed ? null : await currentUser();
  if (!signed && !user) return new Response("Unauthorized", { status: 401 });
  if (user && !atLeast(await courseAccess(user, id), "edit")) return new Response("Not found", { status: 404 });
  try {
    const p = await buildLivePackage(pkg);
    if (p.courseId !== id) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(p.zip), { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${p.filename}"` } });
  } catch (e) {
    return Response.json({ error: errorText(e, "Not found") }, { status: 404 });
  }
}

/** A signed link (no session) runs in the course's organization; everything else in the session's. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; pkg: string }> }) {
  const params = await ctx.params;
  const run = () => handle(req, { params: Promise.resolve(params) });
  if (!new URL(req.url).searchParams.has("sig")) return run();
  const orgId = await orgOfCourse(params.id);
  return withOrg(orgId ?? NO_ORG, run);
}
