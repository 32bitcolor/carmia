import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { presenterState, setCheckpoint, stateStream } from "@/lib/live-checkpoints";

/*
 * Live checkpoints for a deck being presented (only by the person presenting it).
 * POST { open: blockId } | { reveal: boolean } | { close: true } → the presenter's state.
 * GET → a Server-Sent Events stream of that state: the join code and the answers coming in.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id, pid } = await params;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = typeof b?.open === "string" && /^[\w-]{1,64}$/.test(b.open) ? { open: b.open } : typeof b?.reveal === "boolean" ? { reveal: b.reveal } : b?.close === true ? { close: true as const } : null;
  if (!action) return Response.json({ error: "Send open, reveal or close." }, { status: 400 });
  try {
    return Response.json(await setCheckpoint(user, id, pid, action));
  } catch (e) {
    const status = (e as { status?: number }).status ?? 500;
    if (status === 500) console.error("checkpoint failed", e);
    return Response.json({ error: status === 500 ? "Something went wrong." : (e as Error).message }, { status });
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id, pid } = await params;
  if (!(await prisma.deckPresentation.findFirst({ where: { id: pid, courseId: id, userId: user.id }, select: { id: true } }))) return new Response("Not found", { status: 404 });
  return stateStream(req.signal, pid, ["state", "answers"], () => presenterState(pid));
}
