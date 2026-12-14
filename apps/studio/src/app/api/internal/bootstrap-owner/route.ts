import { timingSafeEqual } from "node:crypto";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";

/**
 * Hosted sign-up (deploy/tenants/agent.py): create this install's first owner from the name, email and password
 * hash the requester gave at sign-up, so they can sign in straight away. Only on an install with no accounts
 * yet, and only with this install's INTERNAL_SECRET (which the agent wrote into its settings).
 */
export async function POST(req: Request) {
  const want = process.env.INTERNAL_SECRET ?? "";
  const got = req.headers.get("x-internal-secret") ?? "";
  if (want.length < 16 || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) return Response.json({ error: "Not found." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { name?: unknown; email?: unknown; password_hash?: unknown };
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 200) : "";
  const hash = typeof body.password_hash === "string" ? body.password_hash : "";
  if (!name || !email.includes("@") || !/^scrypt\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/.test(hash)) return Response.json({ error: "Bad request." }, { status: 400 });
  if ((await prisma.user.count()) > 0) {
    // Already done (the agent retrying after a hiccup) is fine; anyone else is not.
    const same = await prisma.user.findUnique({ where: { email }, select: { role: true } });
    return same?.role === "OWNER" ? Response.json({ ok: true, existed: true }) : Response.json({ error: "This install is already set up." }, { status: 409 });
  }
  const user = await prisma.user.create({ data: { name, email, passwordHash: hash, role: "OWNER" } });
  await audit(user, "member.added", { type: "user", id: user.id, label: email }, { role: "OWNER", signup: true });
  return Response.json({ ok: true });
}
