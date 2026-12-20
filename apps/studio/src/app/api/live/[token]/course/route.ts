import { liveLaunch } from "@/lib/live-packages";
import { linkRoute } from "@/lib/org-links";

/*
 * Public, called from inside an LMS (another origin) by a live package's shim.
 * The token is the credential. Share links with a password also need the cookie the /s/ page sets
 * (same-origin there; LMS packages never have a password, so their cross-origin calls need no cookie).
 */
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS", "access-control-max-age": "86400" };

async function GET_handler(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[\w-]{16,64}$/.test(token)) return Response.json({ error: "This course link doesn't exist. Ask your training team for help." }, { status: 404, headers: CORS });
  try {
    const r = await liveLaunch(token, req.headers.get("cookie"));
    return Response.json(r.body, { status: r.status, headers: { ...CORS, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  } catch (e) {
    console.error("live launch failed", e);
    return Response.json({ error: "The course server had a problem. Try again in a minute." }, { status: 500, headers: CORS });
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const GET = linkRoute("live", "token", GET_handler);
