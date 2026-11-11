import { z } from "zod";
import { setCommentFromTavoro } from "@/lib/tavoro-reviews";
import { suiteAuth, unauthorized } from "@/lib/suite-api";

// A reviewer comment's subtask was ticked or unticked in Tavoro (Tavoro docs/SUITE.md, step 4):
// resolve or re-open the comment here. Server to server, with the connection's client id and secret.
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const Body = z.object({ comment: z.string().min(1).max(100), resolved: z.boolean() });

export async function POST(req: Request) {
  if (!(await suiteAuth(req))) return unauthorized();
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return json({ error: "invalid_request" }, 400);
  const r = await setCommentFromTavoro(body.data.comment, body.data.resolved);
  return r === "ok" ? json({ ok: true }) : json({ error: "not_found" }, 404);
}
