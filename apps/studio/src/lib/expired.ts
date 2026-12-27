import type { Prisma } from "@/generated/prisma/client";

const DAY = 86_400_000;

/**
 * Delete credentials that stopped working a while ago. They're refused from the moment they expire whether they're
 * deleted or not; this keeps the tables from growing forever (a connected assistant makes two tokens an hour).
 *
 * What still means something stays: each app's newest token per person and organization is how the AI connections
 * page and the AI access page know it's connected, and how the sweep of never-connected apps (scheduler.ts) knows to
 * leave it alone, so an app that comes back after months can sign in again without being set up from scratch.
 */
export async function deleteExpired(db: Pick<Prisma.TransactionClient, "$executeRaw">, now = Date.now()) {
  const yesterday = new Date(now - DAY);
  const monthAgo = new Date(now - 30 * DAY);
  return {
    refreshTokens: await db.$executeRaw`
      DELETE FROM "ApiToken" t WHERE t.kind = 'REFRESH' AND t."expiresAt" < ${yesterday}
        AND EXISTS (SELECT 1 FROM "ApiToken" n WHERE n.kind = 'OAUTH' AND n."userId" = t."userId" AND n."clientId" = t."clientId" AND n."orgId" = t."orgId")`,
    accessTokens: await db.$executeRaw`
      DELETE FROM "ApiToken" t WHERE t.kind = 'OAUTH' AND t."expiresAt" < ${yesterday}
        AND EXISTS (SELECT 1 FROM "ApiToken" n WHERE n.kind = 'OAUTH' AND n."userId" = t."userId" AND n."clientId" = t."clientId" AND n."orgId" = t."orgId" AND n."createdAt" > t."createdAt")`,
    codes: await db.$executeRaw`DELETE FROM "OAuthCode" WHERE "expiresAt" < ${yesterday}`,
    passwordLinks: await db.$executeRaw`DELETE FROM "PasswordReset" WHERE "expiresAt" < ${monthAgo}`,
    lmsLinks: await db.$executeRaw`DELETE FROM "LtiRegistration" WHERE "expiresAt" < ${monthAgo}`,
  };
}
