import { recordLtiEvent } from "@/lib/lti";

/*
 * Progress from a learner's LTI launch (the player, posting text/plain so sendBeacon works). The credential is the
 * signed session token from the launch, in the body. Saves the learner's place and sends their grade to the LMS.
 */
export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > 250_000) return new Response(null, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  try {
    const r = await recordLtiEvent(body);
    return new Response(null, { status: r.status, headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("LTI event failed", e);
    return new Response(null, { status: 500 });
  }
}
