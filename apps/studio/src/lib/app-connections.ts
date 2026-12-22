/**
 * Server recapture, phase 1: app connections. An app connection is an app Carmia's server browser can sign in to.
 * The person signs in themselves through a live view (the renderer streams a real browser page; their clicks and
 * keys go back to it), however the app asks: single sign-on, password, push approval, authenticator code. Carmia
 * keeps only the session it ends with, sealed. Never a password or an authenticator secret.
 *
 * Live views are kept in memory (one per person); the renderer closes any left idle for 10 minutes.
 */
import { randomUUID } from "node:crypto";
import { captureBlockedReason, parseDomains } from "@carmia/capture";
import type { SessionUser } from "./auth";
import { open, seal } from "./capture";
import { prisma } from "./db";
import { activeOrgId } from "./org-context";
import { capturePolicy } from "./web-captures";

const RENDERER_URL = process.env.RENDERER_URL ?? "http://localhost:3300";
/** How often a signed-in connection's session is checked (and, for apps whose sessions slide, kept alive). */
export const CHECK_EVERY_MS = 20 * 3_600_000;

/** The operator's kill switch (server environment): SERVER_RECAPTURE=off hides the feature for every organization. */
export const serverRecaptureAvailable = () => (process.env.SERVER_RECAPTURE ?? "").toLowerCase() !== "off";

/** Whether the active organization has server recapture on (and the operator hasn't turned it off). */
export async function serverRecaptureOn(): Promise<boolean> {
  if (!serverRecaptureAvailable()) return false;
  const s = await prisma.orgSettings.findUnique({ where: { id: await activeOrgId() }, select: { serverRecapture: true } });
  return !!s?.serverRecapture;
}

export type Session = { cookies: unknown[]; origins: unknown[] };
export type ConnectionStatus = "new" | "connected" | "expired";

export class ConnectionError extends Error {}

async function renderer<T>(path: string, body: unknown, timeoutMs = 45_000): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${RENDERER_URL}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ConnectionError("Carmia's browser service isn't answering. Try again in a minute; if it keeps happening, ask whoever runs this Carmia to check the renderer.");
  }
  const text = await r.text();
  if (!r.ok) throw new ConnectionError(text.slice(0, 400) || `The browser service answered ${r.status}.`);
  return JSON.parse(text) as T;
}

/** Tidy and check a connection's address and hosts against the organization's capture policy. */
export async function vetConnection(startUrl: string, hosts: string): Promise<{ startUrl: string; allowedHosts: string[] }> {
  let u: URL;
  try {
    u = new URL(startUrl.trim());
  } catch {
    throw new ConnectionError("Enter the app's full address, starting with https://.");
  }
  if (u.protocol !== "https:" && !(process.env.CAPTURE_ALLOW_PRIVATE === "1" && u.protocol === "http:")) throw new ConnectionError("The app's address must start with https://.");
  const allowedHosts = parseDomains(hosts);
  if (!allowedHosts.length) allowedHosts.push(u.hostname.toLowerCase());
  const policy = await capturePolicy(await activeOrgId());
  for (const h of [u.hostname, ...allowedHosts]) {
    const why = captureBlockedReason(`https://${h}/`, policy);
    if (why) throw new ConnectionError(`${h}: ${why}`);
  }
  return { startUrl: u.toString(), allowedHosts };
}

/** Who may change or connect a connection: owners, and editors who made it. Anyone but viewers may use one. */
export const mayManage = (user: Pick<SessionUser, "id" | "role">, c: { createdById: string }) => user.role === "OWNER" || (user.role !== "VIEWER" && c.createdById === user.id);

// ---- Live sign-in ----------------------------------------------------------------------------------------------

type Live = { id: string; connectionId: string; userId: string; orgId: string; startedAt: number };
const g = globalThis as { __cfLive?: Map<string, Live> };
const lives = (g.__cfLive ??= new Map());

function liveFor(user: Pick<SessionUser, "id" | "orgId">, liveId: string): Live {
  const l = lives.get(liveId);
  if (!l || l.userId !== user.id || l.orgId !== user.orgId) throw new ConnectionError("This sign-in has ended. Start again.");
  return l;
}

/** Open a live view at the connection's start page; one per person (starting another closes the last). */
export async function startLive(user: SessionUser, connectionId: string): Promise<{ liveId: string; width: number; height: number }> {
  if (!(await serverRecaptureOn())) throw new ConnectionError("Server recapture is off for this organization.");
  const c = await prisma.appConnection.findUnique({ where: { id: connectionId } });
  if (!c) throw new ConnectionError("That app connection no longer exists.");
  if (!mayManage(user, c)) throw new ConnectionError("Only an owner or whoever added this app can sign it in.");
  await vetConnection(c.startUrl, c.allowedHosts.join(","));
  for (const l of lives.values()) if (l.userId === user.id) await cancelLive(user, l.id);
  const liveId = randomUUID();
  await renderer("/live/start", { id: liveId, startUrl: c.startUrl, allowedHosts: c.allowedHosts, viewport: { width: c.viewportWidth, height: c.viewportHeight } });
  lives.set(liveId, { id: liveId, connectionId, userId: user.id, orgId: user.orgId, startedAt: Date.now() });
  return { liveId, width: c.viewportWidth, height: c.viewportHeight };
}

export type Frame = { seq: number; image: string | null; url: string; title: string; popup: boolean };

export async function liveFrame(user: SessionUser, liveId: string, after: number): Promise<Frame> {
  liveFor(user, liveId);
  return renderer<Frame>("/live/frame", { id: liveId, after, wait: 15_000 }, 30_000);
}

const EVENT_TYPES = new Set(["move", "down", "up", "wheel", "keydown", "keyup", "text", "back", "reload", "home"]);
export async function liveInput(user: SessionUser, liveId: string, events: unknown): Promise<void> {
  liveFor(user, liveId);
  const list = (Array.isArray(events) ? events : []).filter((e): e is { t: string } => !!e && typeof e === "object" && EVENT_TYPES.has((e as { t?: string }).t ?? "")).slice(0, 200);
  if (list.length) await renderer("/live/input", { id: liveId, events: list });
}

/** "I'm signed in": keep the session, if the page is past sign-in (or force). Returns whether it saved. */
export async function finishLive(user: SessionUser, liveId: string, force = false): Promise<{ saved: boolean; url: string; connectionId: string }> {
  const l = liveFor(user, liveId);
  const r = await renderer<{ session: Session | null; url: string; signedIn: boolean }>("/live/finish", { id: liveId, force }, 60_000);
  if (!r.session) return { saved: false, url: r.url, connectionId: l.connectionId };
  lives.delete(liveId);
  const now = new Date();
  await prisma.appConnection.update({
    where: { id: l.connectionId },
    data: { session: seal(r.session), status: r.signedIn ? "connected" : "expired", connectedAt: now, connectedById: user.id, checkedAt: now, checkNote: r.signedIn ? "" : "Saved while a sign-in page was still showing.", remindedAt: null },
  });
  return { saved: true, url: r.url, connectionId: l.connectionId };
}

export async function cancelLive(user: SessionUser, liveId: string): Promise<void> {
  const l = lives.get(liveId);
  if (!l || l.userId !== user.id) return;
  lives.delete(liveId);
  await renderer("/live/close", { id: liveId }).catch(() => {});
}

// ---- Session health ----------------------------------------------------------------------------------------

/** Open the start page with the saved session: still signed in? Saves the refreshed session (sliding sessions stay alive). */
export async function checkConnection(id: string, now = new Date()): Promise<{ status: ConnectionStatus; note: string }> {
  const c = await prisma.appConnection.findUnique({ where: { id } });
  if (!c) throw new ConnectionError("That app connection no longer exists.");
  const session = open<Session>(c.session);
  if (!session) return { status: "new", note: "" };
  let r: { signedIn: boolean; url: string; title: string; session: Session | null };
  try {
    r = await renderer("/session/check", { startUrl: c.startUrl, allowedHosts: c.allowedHosts, session, viewport: { width: c.viewportWidth, height: c.viewportHeight } }, 60_000);
  } catch (e) {
    // Couldn't check (app or renderer down): keep the status, note why.
    const note = `Couldn't check: ${e instanceof Error ? e.message : String(e)}`.slice(0, 400);
    await prisma.appConnection.update({ where: { id }, data: { checkedAt: now, checkNote: note } });
    return { status: c.status as ConnectionStatus, note };
  }
  if (r.signedIn) {
    await prisma.appConnection.update({ where: { id }, data: { status: "connected", checkedAt: now, checkNote: "", remindedAt: null, ...(r.session && { session: seal(r.session) }) } });
    return { status: "connected", note: "" };
  }
  let where = r.url;
  try {
    const u = new URL(r.url);
    where = u.host + u.pathname;
  } catch {}
  const note = `Signed out: the app showed a sign-in page (${where}).`;
  await prisma.appConnection.update({ where: { id }, data: { status: "expired", checkedAt: now, checkNote: note } });
  if (c.status !== "expired" || !c.remindedAt) await remindReconnect(id, now);
  return { status: "expired", note };
}

/** Tell whoever added the connection, and the owners, once per expiry. */
export async function remindReconnect(id: string, now: Date) {
  const claimed = await prisma.appConnection.updateMany({ where: { id, remindedAt: null }, data: { remindedAt: now } });
  if (claimed.count !== 1) return;
  const c = await prisma.appConnection.findUnique({ where: { id }, select: { name: true, createdById: true, connectedById: true } });
  if (!c) return;
  const { notify, ownerIds } = await import("./notify");
  await notify(new Set([c.createdById, ...(c.connectedById ? [c.connectedById] : []), ...(await ownerIds())]), {
    kind: "reconnect",
    title: `Reconnect to ${c.name}`,
    body: "Carmia's server browser was signed out of this app, so server recaptures for it are paused. Sign in again to carry on.",
    href: `/captures/connections/${id}?connect=1`,
  });
}

/** Scheduler: check every signed-in connection about once a day (with server recapture on). */
export async function connectionHealthTick(now = new Date()): Promise<number> {
  if (!(await serverRecaptureOn())) return 0;
  const due = await prisma.appConnection.findMany({
    where: { status: "connected", OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(now.getTime() - CHECK_EVERY_MS) } }] },
    select: { id: true },
    take: 50,
  });
  for (const c of due) await checkConnection(c.id, now).catch((e) => console.error("[connection-check]", e instanceof Error ? e.message : e));
  return due.length;
}

/** How a connection's state reads in lists. */
export function connectionState(c: { status: string }): { label: string; tone: "ok" | "warn" | "off" } {
  if (c.status === "connected") return { label: "Signed in", tone: "ok" };
  if (c.status === "expired") return { label: "Signed out", tone: "warn" };
  return { label: "Not signed in yet", tone: "off" };
}
