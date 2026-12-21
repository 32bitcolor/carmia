import { ConnectionError, liveFrame, liveInput } from "@/lib/app-connections";
import { currentUser } from "@/lib/auth";

/**
 * A live sign-in view's traffic (server recapture): POST { after } long-polls for the next frame; POST { events }
 * sends the person's mouse and keyboard. Only the person who started the view can use it.
 */
export async function POST(req: Request, { params }: { params: Promise<{ liveId: string }> }) {
  const user = await currentUser();
  if (!user || user.role === "VIEWER") return new Response("Sign in again.", { status: 401 });
  const { liveId } = await params;
  let body: { after?: number; events?: unknown };
  try {
    body = await req.json();
  } catch {
    return new Response("Bad request.", { status: 400 });
  }
  try {
    if (body.events !== undefined) {
      await liveInput(user, liveId, body.events);
      return Response.json({ ok: true });
    }
    return Response.json(await liveFrame(user, liveId, Number(body.after) || 0), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const msg = e instanceof ConnectionError ? e.message : "The live view stopped.";
    return new Response(msg, { status: /ended|Start again/.test(msg) ? 410 : 502 });
  }
}
