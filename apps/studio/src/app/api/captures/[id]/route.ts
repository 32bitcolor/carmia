import { prisma } from "@/lib/db";
import { captureCaller, stepFields } from "@/lib/web-captures";

/**
 * One capture, from the capture bar while capturing:
 *   PATCH { stepText?, stepType?, groupKey?, groupName?, name? }: write its step (anyone but a viewer);
 *   DELETE: remove it (owners, or whoever captured it), renumbering the screens after it.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Send the changes as JSON." }, { status: 400 });
  const data: Record<string, string> = stepFields(body);
  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 200);
  return c.run(async () => {
    const cap = await prisma.webCapture.findUnique({ where: { id }, select: { id: true } });
    if (!cap) return Response.json({ error: "That capture doesn't exist any more." }, { status: 404 });
    const row = await prisma.webCapture.update({ where: { id }, data, select: { id: true, position: true, name: true, stepText: true, stepType: true, groupKey: true, groupName: true } });
    return Response.json(row);
  });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  return c.run(async () => {
    const cap = await prisma.webCapture.findUnique({ where: { id }, select: { id: true, collectionId: true, position: true, createdById: true } });
    if (!cap) return Response.json({ error: "That capture doesn't exist any more." }, { status: 404 });
    if (c.user.role !== "OWNER" && cap.createdById !== c.user.id) return Response.json({ error: "Only an owner, or whoever captured it, can delete this capture." }, { status: 403 });
    const count = await prisma.$transaction(async (tx) => {
      await tx.webCapture.delete({ where: { id } });
      await tx.webCapture.updateMany({ where: { collectionId: cap.collectionId, position: { gt: cap.position } }, data: { position: { decrement: 1 } } });
      return tx.webCapture.count({ where: { collectionId: cap.collectionId } });
    });
    return Response.json({ ok: true, count });
  });
}
