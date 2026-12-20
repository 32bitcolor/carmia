import { prisma } from "@/lib/db";
import { capturePolicy, captureCaller } from "@/lib/web-captures";

/**
 * The capture extension's connection check: who the token belongs to, in which organization, and that organization's
 * capture policy (sites people may and may not capture), which the extension applies to the session it starts.
 */
export async function GET(req: Request) {
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const org = await prisma.organization.findUnique({ where: { id: c.user.orgId }, select: { name: true } });
  return Response.json({ name: c.user.name, email: c.user.email, org: org?.name ?? "", policy: await c.run(() => capturePolicy(c.user.orgId)) });
}
