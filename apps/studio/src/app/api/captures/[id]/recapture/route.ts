import { captureBlockedReason } from "@carmia/capture";
import { audit } from "@/lib/audit";
import { editErrorResponse } from "@/lib/capture-edits";
import { createRecapture, discardRecapture, pendingOf, recaptureSummary } from "@/lib/capture-recapture";
import { parseUpload, uploadPage } from "@/lib/capture-upload";
import { prisma } from "@/lib/db";
import { capturePolicy, captureCaller } from "@/lib/web-captures";

/**
 * A capture's recapture (docs/capture/PLAN.md, Phase 2):
 *   POST    a new screen from Carmia Capture (the same upload as a new capture): its edits are carried over and it
 *           waits to be compared → { waiting, edits: { total, carried, lost }, compareUrl }
 *   GET     the one waiting, or { waiting: false }
 *   DELETE  discard it
 * POST /api/captures/<id>/recapture/keep makes it the next version.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const u = await parseUpload(req);
  if (u instanceof Response) return u;
  return c.run(async () => {
    const blocked = captureBlockedReason(u.url, await capturePolicy(c.user.orgId));
    if (blocked) return Response.json({ error: blocked, blocked: true }, { status: 403 });
    const cap = await prisma.webCapture.findUnique({ where: { id }, select: { collectionId: true, position: true } });
    if (!cap) return Response.json({ error: "That screen isn't in Carmia any more." }, { status: 404 });
    const page = await uploadPage(u);
    if (page instanceof Response) return page;
    try {
      const p = await createRecapture({ id: c.user.id, name: c.user.name ?? c.user.email ?? "" }, id, u, page);
      await audit(c.user, "webcapture.recaptured", { type: "capture", id }, { carried: p.ops.length, lost: p.lost.length });
      return Response.json({ ...recaptureSummary(p), id, position: cap.position, compareUrl: `/captures/${cap.collectionId}/${id}/recapture` }, { status: 201 });
    } catch (e) {
      return editErrorResponse(e);
    }
  });
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req);
  if (c instanceof Response) return c;
  return c.run(async () => {
    const cap = await prisma.webCapture.findUnique({ where: { id }, select: { recapture: true } });
    if (!cap) return Response.json({ error: "That screen isn't in Carmia any more." }, { status: 404 });
    const p = pendingOf(cap.recapture);
    return Response.json(p ? recaptureSummary(p) : { waiting: false });
  });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  return c.run(async () => Response.json({ discarded: await discardRecapture(id) }));
}
