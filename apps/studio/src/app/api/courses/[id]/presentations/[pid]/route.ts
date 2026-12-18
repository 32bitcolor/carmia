import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { endPresentation } from "@/lib/live-checkpoints";

const MAX_HOURS = 12;

/**
 * A heartbeat from a deck being presented: POST { slide, slides, presenter } (also by navigator.sendBeacon when the tab closes).
 * Only the person presenting can update their session, and only for a few hours.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id, pid } = await params;
  const b = (await req.text().then(JSON.parse).catch(() => null)) as { slide?: unknown; slides?: unknown; presenter?: unknown; end?: unknown } | null;
  const int = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 2000 ? (v as number) : null);
  const slide = int(b?.slide);
  const slides = int(b?.slides);
  if (!slide || !slides || slide > slides) return Response.json({ error: "Send the slide and the number of slides." }, { status: 400 });
  const p = await prisma.deckPresentation.findFirst({ where: { id: pid, courseId: id, userId: user.id }, select: { startedAt: true, endedAt: true } });
  if (!p) return Response.json({ error: "Not found." }, { status: 404 });
  if (Date.now() - p.startedAt.getTime() > MAX_HOURS * 3600_000) return Response.json({ error: "That presentation has ended." }, { status: 410 });
  // The deck's tab closing: its join code stops working (live checkpoints).
  if (b?.end === true) await endPresentation(pid);
  // One statement, so reports sent close together (quick slide changes) can't overwrite each other.
  await prisma.$executeRaw`update "DeckPresentation" set "slides" = ${slides}, "lastSeenAt" = now(),
    "presenterView" = "presenterView" or ${b?.presenter === true},
    "seen" = case when ${slide}::int = any("seen") then "seen" else (select array_agg(x order by x) from unnest("seen" || ${slide}::int) x) end
    where "id" = ${pid}`;
  return new Response(null, { status: 204 });
}
