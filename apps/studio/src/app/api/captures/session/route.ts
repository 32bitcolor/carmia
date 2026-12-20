import { prisma } from "@/lib/db";
import { captureCaller } from "@/lib/web-captures";

/** The capture extension's connection check: who the token belongs to, and in which organization. */
export async function GET(req: Request) {
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const org = await prisma.organization.findUnique({ where: { id: c.user.orgId }, select: { name: true } });
  return Response.json({ name: c.user.name, email: c.user.email, org: org?.name ?? "" });
}
