import { captureBlockedReason } from "@carmia/capture";
import { prisma } from "@/lib/db";
import { addCapture, parseUpload, uploadPage } from "@/lib/capture-upload";
import { capturePolicy, captureCaller, describeElement } from "@/lib/web-captures";

/**
 * Add a capture to the end of a collection: a web capture (cf-capture/1, optionally gzipped by the extension), or
 * a screenshot (kind "image": its picture already uploaded as a capture file). Refused for sites the organization's
 * capture policy doesn't allow.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const u = await parseUpload(req);
  if (u instanceof Response) return u;
  const { url, clickCf } = u;
  const image = u.kind === "image";

  return c.run(async () => {
    const blocked = captureBlockedReason(url, await capturePolicy(c.user.orgId));
    if (blocked) return Response.json({ error: blocked, blocked: true }, { status: 403 });
    const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { id: true, viewportWidth: true, viewportHeight: true } });
    if (!col) return Response.json({ error: "That collection doesn't exist any more." }, { status: 404 });
    const html = await uploadPage(u);
    if (html instanceof Response) return html;
    const result = await addCapture(c.user.id, col, u, html);
    // What was clicked, in words ("button “Add user”"), for the bar's captures list.
    const clicked = clickCf ? describeElement(html, clickCf) : null;
    return Response.json({ ...result, kind: image ? "image" : "web", clicked }, { status: 201 });
  });
}
