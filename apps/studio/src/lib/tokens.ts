import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { TokenKind } from "@/generated/prisma/client";
import { hasSecondStep, mfaRequiredFor, type SessionUser } from "./auth";
import { prisma, rootPrisma } from "./db";
import { orgSettingsFor } from "./org";
import { PUBLIC_URL } from "./public-url";
import { passwordAllowed } from "./sso";

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Mint a token; only its hash is stored. The plaintext is returned once. */
export async function issueToken(opts: { userId: string; name: string; kind: TokenKind; clientId?: string; ttlSeconds?: number }) {
  const token = `cf_${randomBytes(32).toString("base64url")}`;
  await prisma.apiToken.create({
    data: {
      name: opts.name.slice(0, 100),
      tokenHash: hashToken(token),
      prefix: token.slice(0, 8),
      kind: opts.kind,
      userId: opts.userId,
      clientId: opts.clientId,
      expiresAt: opts.ttlSeconds ? new Date(Date.now() + opts.ttlSeconds * 1000) : null,
    },
  });
  return token;
}

export interface TokenAuth {
  user: SessionUser;
  /** Who is acting: the OAuth client's name (e.g. "Claude") or the personal token's name. */
  agent: string;
  tokenId: string;
}

/**
 * Resolve an Authorization: Bearer header to a user in the token's organization. Refresh tokens are never
 * accepted here. Callers run the request's work in withOrg(auth.user.orgId, …).
 */
export async function authenticateBearer(header: string | null): Promise<TokenAuth | null> {
  const r = await resolveBearer(header);
  return r && "user" in r ? r : null;
}

/** Why a token that would otherwise work doesn't right now, in words for the person using it. Null when it's simply not valid. */
export async function bearerProblem(header: string | null): Promise<string | null> {
  const r = await resolveBearer(header);
  return r && "paused" in r ? r.paused : null;
}

/**
 * A connection can't be a way around two-factor sign-in: while an organization requires it, the tokens of someone who
 * hasn't set it up wait. People who sign in to the organization with single sign-on have their provider's.
 */
async function waitsForTwoFactor(userId: string, orgId: string, role: SessionUser["role"], org: Parameters<typeof passwordAllowed>[0]): Promise<boolean> {
  if (!mfaRequiredFor(org, role) || !passwordAllowed(org, role) || (await hasSecondStep(userId))) return false;
  return !(await rootPrisma.session.findFirst({ where: { userId, ssoOrgId: orgId }, select: { id: true } }));
}

async function resolveBearer(header: string | null): Promise<TokenAuth | { paused: string } | null> {
  const m = header?.match(/^Bearer\s+(cf_[\w-]{20,})$/);
  if (!m) return null;
  // Looked up across organizations: the token itself says which one it acts in.
  const row = await rootPrisma.apiToken.findUnique({ where: { tokenHash: hashToken(m[1]!) }, include: { user: true, client: true, org: { select: { status: true } } } });
  if (!row || row.kind === "REFRESH" || (row.expiresAt && row.expiresAt < new Date())) return null;
  // Suspended accounts, members and organizations: their tokens stop working; owners can turn AI access off, or off for viewers.
  if (row.user.disabledAt || row.org.status !== "ACTIVE") return null;
  const member = await rootPrisma.membership.findUnique({ where: { orgId_userId: { orgId: row.orgId, userId: row.userId } } });
  if (!member || member.disabledAt) return null;
  const org = await orgSettingsFor(row.orgId);
  if (!org.aiEnabled || (member.role === "VIEWER" && !org.aiViewerAccess)) return null;
  if (await waitsForTwoFactor(row.userId, row.orgId, member.role, org)) return { paused: `${org.name} requires two-factor sign-in. Sign in at ${PUBLIC_URL} and set it up, then this connection works again.` };
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 5 * 60_000) {
    await rootPrisma.apiToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }
  const { id, email, name } = row.user;
  return { user: { id, email, name, role: member.role, orgId: row.orgId }, agent: row.client?.name ?? row.name, tokenId: row.id };
}
