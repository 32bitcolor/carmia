import { audienceState, findByCode, validVoter } from "@/lib/live-checkpoints";
import { stateStream } from "@/lib/live-checkpoints";
import { linkRoute } from "@/lib/org-links";

/** Public: what an audience member's phone shows, as Server-Sent Events. ?voter=<their random id>. */
async function GET_handler(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const p = await findByCode(code);
  if (!p) return new Response("Not found", { status: 404 });
  const v = new URL(req.url).searchParams.get("voter");
  const voter = validVoter(v) ? v : undefined;
  return stateStream(req.signal, p.id, ["state"], () => audienceState(code, voter));
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const GET = linkRoute("join", "code", GET_handler);
