import "server-only";
import { clientIp } from "@/lib/audit";
import { internalAuthorized, OrgError } from "@/lib/orgs";

/**
 * The only door to creating and managing organizations: the hosted service's private operator app
 * (apps/operator) calls it with INTERNAL_SECRET. The edge refuses /api/internal/ from the internet
 * (deploy/edge.nginx.conf), and a request without the secret gets a plain 404, as if nothing were here.
 * Changes are recorded in the organization's audit log (as "Carmia service") and on the server console.
 */
export async function internal(req: Request, what: string, fn: () => Promise<unknown>, status = 200): Promise<Response> {
  if (!internalAuthorized(req)) return Response.json({ error: "Not found." }, { status: 404 });
  try {
    const body = await fn();
    if (req.method !== "GET") console.info(`[internal/orgs] ${what} (from ${await clientIp().catch(() => "?")})`);
    return Response.json(body, { status, headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof OrgError) return Response.json({ error: e.message }, { status: e.status });
    console.error(`[internal/orgs] ${what} failed:`, e);
    return Response.json({ error: "Something went wrong on the server." }, { status: 500 });
  }
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new OrgError("Send a JSON object.");
  return body as Record<string, unknown>;
}

export const str = (v: unknown) => (typeof v === "string" ? v : undefined);
