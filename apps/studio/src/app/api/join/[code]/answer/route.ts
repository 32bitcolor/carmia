import { answerCheckpoint } from "@/lib/live-checkpoints";
import { linkRoute } from "@/lib/org-links";

/** Public: an audience member's answer to the open checkpoint: { voter, blockId, choiceIds }. */
async function POST_handler(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const text = await req.text();
  if (text.length > 10_000) return new Response(null, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const r = await answerCheckpoint(code, body).catch((e) => (console.error("checkpoint answer failed", e), { status: 500, error: undefined }));
  return r.error ? Response.json({ error: r.error }, { status: r.status }) : new Response(null, { status: r.status });
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const POST = linkRoute("join", "code", POST_handler);
