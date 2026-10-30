import { prisma } from "@/lib/db";
import { ACCESS_TTL, CORS, REFRESH_TTL, json, oauthError, pkceS256, sha256 } from "@/lib/oauth";
import { hashToken, issueToken } from "@/lib/tokens";

async function params(req: Request): Promise<URLSearchParams> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) return new URLSearchParams((await req.json().catch(() => ({}))) as Record<string, string>);
  return new URLSearchParams(await req.text());
}

async function tokens(userId: string, clientId: string, name: string) {
  const access_token = await issueToken({ userId, clientId, name, kind: "OAUTH", ttlSeconds: ACCESS_TTL });
  const refresh_token = await issueToken({ userId, clientId, name, kind: "REFRESH", ttlSeconds: REFRESH_TTL });
  return json({ access_token, token_type: "Bearer", expires_in: ACCESS_TTL, refresh_token, scope: "courses" });
}

/** OAuth 2.1 token endpoint: authorization_code (PKCE S256 required) and refresh_token (rotated). */
export async function POST(req: Request) {
  const p = await params(req);
  const grant = p.get("grant_type");
  const clientId = p.get("client_id") ?? "";
  const client = clientId ? await prisma.oAuthClient.findUnique({ where: { id: clientId } }) : null;
  if (!client) return oauthError("invalid_client", "Unknown client_id.", 401);

  if (grant === "authorization_code") {
    const code = p.get("code") ?? "";
    const verifier = p.get("code_verifier") ?? "";
    const row = await prisma.oAuthCode.findUnique({ where: { codeHash: sha256(code) } });
    if (row) await prisma.oAuthCode.delete({ where: { codeHash: row.codeHash } }); // single use
    if (!row || row.clientId !== client.id || row.expiresAt < new Date()) return oauthError("invalid_grant", "The authorization code is invalid or expired.");
    if (row.redirectUri !== p.get("redirect_uri")) return oauthError("invalid_grant", "redirect_uri doesn't match the authorization request.");
    if (!verifier || pkceS256(verifier) !== row.codeChallenge) return oauthError("invalid_grant", "PKCE verification failed.");
    return tokens(row.userId, client.id, client.name);
  }

  if (grant === "refresh_token") {
    const row = await prisma.apiToken.findUnique({ where: { tokenHash: hashToken(p.get("refresh_token") ?? "") } });
    if (!row || row.kind !== "REFRESH" || row.clientId !== client.id || (row.expiresAt && row.expiresAt < new Date())) return oauthError("invalid_grant", "The refresh token is invalid or expired.");
    await prisma.apiToken.delete({ where: { id: row.id } }); // rotation
    return tokens(row.userId, client.id, client.name);
  }

  return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
}
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
