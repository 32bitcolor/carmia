import { prisma } from "@/lib/db";
import { clientIpFrom, networkOf } from "@/lib/client-ip";
import { limits } from "@/lib/rate-limit";
import { CORS, json, oauthError, validRedirect } from "@/lib/oauth";
import { readJson } from "@/lib/read-body";

/** RFC 7591 dynamic client registration (public clients with PKCE). */
export async function POST(req: Request) {
  // Anyone may register (that's how AI apps connect), so one network can't do it without end.
  if (!limits.register.take(networkOf(clientIpFrom(req.headers)))) return oauthError("temporarily_unavailable", "Too many apps registered from your network. Try again in an hour.", 429);
  const body = (await readJson(req, 100_000)) as { client_name?: string; redirect_uris?: unknown } | null;
  const uris = Array.isArray(body?.redirect_uris) ? (body!.redirect_uris as unknown[]).filter((u): u is string => typeof u === "string") : [];
  if (uris.length === 0 || uris.length > 10 || !uris.every((u) => u.length <= 2000 && validRedirect(u))) return oauthError("invalid_redirect_uri", "Provide 1–10 redirect_uris using https (or http on localhost).");
  const name = (body?.client_name ?? "MCP client").toString().slice(0, 100);
  const client = await prisma.oAuthClient.create({ data: { name, redirectUris: uris } });
  return json(
    {
      client_id: client.id,
      client_name: name,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
    },
    201,
  );
}
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
