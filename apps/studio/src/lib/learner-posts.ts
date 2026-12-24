import { linkRoute } from "./org-links";
import { readText } from "./read-body";

/*
 * What the player posts as a learner works through a published course. It's sent as text/plain, so the browser doesn't
 * need a preflight and sendBeacon works.
 */
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" };
type Result = Promise<{ status: number }>;

/** The body as JSON, "too-long" past `max` characters, or undefined when it isn't JSON. */
async function readBody(req: Request, max: number): Promise<{ body?: unknown; tooLong?: true }> {
  // `max` counts characters, and one can take four bytes.
  const text = await readText(req, max * 4);
  if (text === null || text.length > max) return { tooLong: true };
  try {
    return { body: JSON.parse(text) };
  } catch {
    return {};
  }
}

/**
 * Public, called from the player inside an LMS (another origin) for a live package. The token in the address is the only
 * credential. Runs in the organization the link belongs to (lib/org-links.ts).
 */
export function livePost(what: string, max: number, record: (token: string, body: unknown, cookie: string | null) => Result) {
  return linkRoute("live", "token", async (req: Request, { params }: { params: Promise<{ token: string }> }) => {
    const { token } = await params;
    if (!/^[\w-]{16,64}$/.test(token)) return new Response(null, { status: 404, headers: CORS });
    const { body, tooLong } = await readBody(req, max);
    if (tooLong) return new Response(null, { status: 413, headers: CORS });
    try {
      const r = await record(token, body ?? null, req.headers.get("cookie"));
      return new Response(null, { status: r.status, headers: { ...CORS, "cache-control": "no-store" } });
    } catch (e) {
      console.error(`live ${what} failed`, e);
      return new Response(null, { status: 500, headers: CORS });
    }
  });
}

export const livePreflight = () => new Response(null, { status: 204, headers: CORS });

/** From an LTI launch: the credential is the signed session token from the launch, in the body. */
export function ltiPost(what: string, max: number, record: (body: unknown) => Result) {
  return async (req: Request) => {
    const { body, tooLong } = await readBody(req, max);
    if (tooLong) return new Response(null, { status: 413 });
    if (body === undefined) return new Response(null, { status: 400 });
    const r = await record(body).catch((e) => (console.error(`LTI ${what} failed`, e), { status: 500 }));
    return new Response(null, { status: r.status, headers: { "cache-control": "no-store" } });
  };
}
