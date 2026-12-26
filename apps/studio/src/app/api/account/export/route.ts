import { currentUser } from "@/lib/auth";
import { prisma, rootPrisma } from "@/lib/db";
import { accountLimitedTo } from "@/lib/members";
import { twoFactorStatus } from "@/lib/two-factor";

/** "Download my data": your profile, sessions, AI tokens (metadata only), courses, uploads, comments and audit entries. */
export async function GET() {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  // Signed in through one organization's single sign-on: only what belongs to it (see accountLimitedTo).
  const limited = await accountLimitedTo(user);
  const [profile, sessions, tokens, courses, assets, comments, events, twoFactor] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, name: true, email: true, createdAt: true, lastActiveAt: true, preferences: true } }),
    rootPrisma.session.findMany({ where: { userId: user.id, ...(limited && { ssoOrgId: limited }) }, select: { createdAt: true, lastSeenAt: true, expiresAt: true, revokedAt: true, userAgent: true, ip: true, mfaAt: true }, orderBy: { createdAt: "desc" } }),
    prisma.apiToken.findMany({ where: { userId: user.id, kind: { not: "REFRESH" } }, select: { name: true, prefix: true, kind: true, createdAt: true, lastUsedAt: true, expiresAt: true } }),
    prisma.course.findMany({ where: { ownerId: user.id }, select: { id: true, title: true, createdAt: true, updatedAt: true } }),
    prisma.asset.findMany({ where: { uploaderId: user.id }, select: { key: true, name: true, mime: true, bytes: true, createdAt: true } }),
    prisma.comment.findMany({ where: { userId: user.id }, select: { courseId: true, body: true, createdAt: true, status: true } }),
    prisma.auditEvent.findMany({ where: { actorId: user.id }, orderBy: { at: "desc" }, take: 5000, select: { at: true, action: true, targetLabel: true, ip: true } }),
    limited ? undefined : twoFactorStatus(user.id),
  ]);
  const body = JSON.stringify({ exportedAt: new Date().toISOString(), profile: limited ? { ...profile, lastActiveAt: undefined } : profile, twoFactor, sessions, aiTokens: tokens, courses, uploads: assets, comments, activity: events, note: "Course content: open a course and use Export → Course data (JSON)." }, null, 2);
  return new Response(body, { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="courseforge-my-data-${new Date().toISOString().slice(0, 10)}.json"` } });
}
