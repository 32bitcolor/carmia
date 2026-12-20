import { recordAnswers } from "@/lib/live-packages";
import { linkRoute } from "@/lib/org-links";

/*
 * Public, called from the player inside an LMS (another origin) as a learner works through a
 * live package: anonymous knowledge-check and quiz answers ({session, answers}), batched. The token is the only
 * credential. Sent as text/plain so the browser doesn't need a preflight and sendBeacon works.
 */
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" };

async function POST_handler(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[\w-]{16,64}$/.test(token)) return new Response(null, { status: 404, headers: CORS });
  const text = await req.text();
  if (text.length > 200_000) return new Response(null, { status: 413, headers: CORS });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* rejected below */
  }
  try {
    const r = await recordAnswers(token, body, req.headers.get("cookie"));
    return new Response(null, { status: r.status, headers: { ...CORS, "cache-control": "no-store" } });
  } catch (e) {
    console.error("live answers failed", e);
    return new Response(null, { status: 500, headers: CORS });
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const POST = linkRoute("live", "token", POST_handler);
