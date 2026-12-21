import { captureBlockedReason } from "@carmia/capture";
import { prisma } from "@/lib/db";
import { parseUpload, uploadPage } from "@/lib/capture-upload";
import { capturePolicy, captureCaller, describeElement, putHtml } from "@/lib/web-captures";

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
  const { url, title, viewport, click, clickCf, scroll, step } = u;
  const image = u.kind === "image";

  return c.run(async () => {
    const blocked = captureBlockedReason(url, await capturePolicy(c.user.orgId));
    if (blocked) return Response.json({ error: blocked, blocked: true }, { status: 403 });
    const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { id: true, viewportWidth: true, viewportHeight: true } });
    if (!col) return Response.json({ error: "That collection doesn't exist any more." }, { status: 404 });
    const html = await uploadPage(u);
    if (html instanceof Response) return html;
    const { key, bytes } = await putHtml(html);
    const result = await prisma.$transaction(async (tx) => {
      const last = await tx.webCapture.findFirst({ where: { collectionId: id }, orderBy: { position: "desc" }, select: { position: true } });
      const position = (last?.position ?? 0) + 1;
      const cap = await tx.webCapture.create({
        data: { collectionId: id, position, name: title || `Screen ${position}`, url, title, viewport, click: click ?? undefined, scroll, kind: image ? "image" : "web", ...step, createdById: c.user.id },
      });
      await tx.webCaptureVersion.create({ data: { captureId: cap.id, n: 1, htmlKey: key, bytes, source: "capture", createdById: c.user.id } });
      // A collection made without a screen size takes its first capture's.
      const size = col.viewportWidth && col.viewportHeight ? {} : { viewportWidth: viewport.width, viewportHeight: viewport.height };
      await tx.webCaptureCollection.update({ where: { id }, data: { updatedAt: new Date(), ...size } });
      const count = await tx.webCapture.count({ where: { collectionId: id } });
      return { id: cap.id, position, count };
    });
    // What was clicked, in words, so the bar can suggest the step ("Select the button “Add user”").
    const clicked = clickCf ? describeElement(html, clickCf) : null;
    return Response.json({ ...result, kind: image ? "image" : "web", clicked }, { status: 201 });
  });
}
