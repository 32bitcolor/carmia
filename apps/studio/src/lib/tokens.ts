import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { TokenKind } from "@/generated/prisma/client";
import type { SessionUser } from "./auth";
import { prisma } from "./db";
import { orgSettings } from "./org";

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

/** Resolve an Authorization: Bearer header to a user. Refresh tokens are never accepted here. */
export async function authenticateBearer(header: string | null): Promise<TokenAuth | null> {
  const m = header?.match(/^Bearer\s+(cf_[\w-]{20,})$/);
  if (!m) return null;
  const row = await prisma.apiToken.findUnique({ where: { tokenHash: hashToken(m[1]!) }, include: { user: true, client: true } });
  if (!row || row.kind === "REFRESH" || (row.expiresAt && row.expiresAt < new Date())) return null;
  // Suspended members' tokens stop working; owners can turn AI access off, or off for viewers.
  if (row.user.disabledAt) return null;
  const org = await orgSettings();
  if (!org.aiEnabled || (row.user.role === "VIEWER" && !org.aiViewerAccess)) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 5 * 60_000) {
    await prisma.apiToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }
  const { id, email, name, role } = row.user;
  return { user: { id, email, name, role }, agent: row.client?.name ?? row.name, tokenId: row.id };
}
