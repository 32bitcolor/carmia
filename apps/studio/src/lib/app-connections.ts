/**
 * Server recapture, phase 1: app connections. An app connection is an app Carmia's server browser can sign in to.
 * The person signs in themselves through a live view (the renderer streams a real browser page; their clicks and
 * keys go back to it), however the app asks: single sign-on, password, push approval, authenticator code. Carmia
 * keeps only the session it ends with, sealed.
 *
 * Optionally (an owner's second switch, off by default), a connection can also keep a sign-in: username, password and
 * authenticator secret, sealed and write-only (never sent back to a browser or an AI assistant). Carmia then signs in
 * again by itself when the session ends, typing only into https pages on the app's own sites; anything else (single
 * sign-on elsewhere, push approval, a CAPTCHA) still needs live sign-in. Every automatic sign-in is audited.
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

/** Whether connections may keep a saved sign-in (server recapture on, and the owner's second switch). */
export async function savedSignInAllowed(): Promise<boolean> {
  if (!(await serverRecaptureOn())) return false;
  const s = await prisma.orgSettings.findUnique({ where: { id: await activeOrgId() }, select: { serverRecaptureSignIn: true } });
  return !!s?.serverRecaptureSignIn;
}

export type Credentials = { username: string; password: string; totp: string };

/**
 * An authenticator secret as base32: accepts the secret itself (spaces and dashes allowed) or the otpauth:// link
 * a setup QR code holds. Only 30-second, 6-digit SHA-1 codes (what nearly every app uses) are supported.
 */
export function parseTotpSecret(raw: string): string {
  let v = raw.trim();
  if (!v) return "";
  if (/^otpauth:/i.test(v)) {
    let u: URL;
    try {
      u = new URL(v);
    } catch {
      throw new ConnectionError("That authenticator link isn't valid.");
    }
    if (u.host.toLowerCase() !== "totp") throw new ConnectionError("Only time-based (TOTP) authenticator codes are supported.");
    const alg = (u.searchParams.get("algorithm") ?? "SHA1").toUpperCase();
    const digits = u.searchParams.get("digits") ?? "6";
    const period = u.searchParams.get("period") ?? "30";
    if (alg !== "SHA1" || digits !== "6" || period !== "30") throw new ConnectionError("Only 6-digit, 30-second SHA-1 authenticator codes are supported.");
    v = u.searchParams.get("secret") ?? "";
  }
  v = v.replace(/[\s-]/g, "").replace(/=+$/, "").toUpperCase();
  if (!/^[A-Z2-7]{16,128}$/.test(v)) throw new ConnectionError("That doesn't look like an authenticator secret: it's 16 or more letters A–Z and digits 2–7 (or the otpauth:// link from the setup QR code).");
  return v;
}

/** One at a time per connection: two sign-ins at once would use the same one-time code, and can end each other's session. */
const locks = ((globalThis as { __cfConnLocks?: Map<string, Promise<unknown>> }).__cfConnLocks ??= new Map<string, Promise<unknown>>());
async function oneAtATime<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const before = locks.get(id) ?? Promise.resolve();
  const mine = before.catch(() => {}).then(fn);
  locks.set(id, mine);
  try {
    return await mine;
  } finally {
    if (locks.get(id) === mine) locks.delete(id);
  }
}

/**
 * Save or replace a connection's sign-in. For whoever saved it, a blank field keeps the saved value ("-" as the
 * secret removes it). Anyone else starts over: they can't build on, or take over, someone else's password.
 */
export async function saveCredentials(user: SessionUser, id: string, input: { username: string; password: string; totp: string }): Promise<void> {
  if (!(await savedSignInAllowed())) throw new ConnectionError("Saved sign-ins are off for this organization. An owner can allow them in Admin → Settings.");
  const c = await prisma.appConnection.findUnique({ where: { id }, select: { id: true, name: true, createdById: true, credentials: true, credentialsById: true } });
  if (!c) throw new ConnectionError("That app connection no longer exists.");
  if (!mayManage(user, c)) throw new ConnectionError("Only an owner or whoever added this app can change its sign-in.");
  const old = c.credentialsById === user.id ? open<Credentials>(c.credentials) : null;
  const username = input.username.trim().slice(0, 320) || (old?.username ?? "");
  const password = input.password ? input.password.slice(0, 500) : (old?.password ?? "");
  const totp = input.totp.trim() === "-" ? "" : input.totp.trim() ? parseTotpSecret(input.totp) : (old?.totp ?? "");
  if (!username) throw new ConnectionError("Enter the username or email.");
  if (!password) throw new ConnectionError("Enter the password.");
  await prisma.appConnection.update({ where: { id }, data: { credentials: seal({ username, password, totp } satisfies Credentials), credentialsAt: new Date(), credentialsById: user.id, signInFailedAt: null } });
  const { audit } = await import("./audit");
  // What changed, never the values.
  await audit(user, "connection.sign-in-saved", { type: "connection", id, label: c.name }, { usernameChanged: !!input.username.trim(), passwordChanged: !!input.password || !old, authenticator: !!totp });
}

/** Delete a connection's saved sign-in (its session stays). */
export async function removeCredentials(user: SessionUser, id: string): Promise<void> {
  const c = await prisma.appConnection.findUnique({ where: { id }, select: { id: true, name: true, createdById: true } });
  if (!c) throw new ConnectionError("That app connection no longer exists.");
  if (!mayManage(user, c)) throw new ConnectionError("Only an owner or whoever added this app can change its sign-in.");
  await prisma.appConnection.update({ where: { id }, data: { credentials: null, credentialsAt: null, credentialsById: null, signInFailedAt: null } });
  const { audit } = await import("./audit");
  await audit(user, "connection.sign-in-removed", { type: "connection", id, label: c.name });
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

/** What a live view opened as. "clean": a sign-in page (nothing saved to use, or it isn't this person's to use). */
export type LiveOpened = { signedIn: boolean; autoSignedIn: boolean; note: string };

/**
 * Open a live view at the connection's start page; one per person (starting another closes the last). It opens
 * signed in when it can: with the saved session, or by signing in with the saved sign-in first. Both only for the
 * person they belong to: driving the app as someone else's account needs that person's say-so, not just the right
 * to manage the connection. `clean` starts signed out (to use another account).
 */
export async function startLive(user: SessionUser, connectionId: string, clean = false): Promise<{ liveId: string; width: number; height: number } & LiveOpened> {
  return oneAtATime(connectionId, () => openLive(user, connectionId, clean));
}
async function openLive(user: SessionUser, connectionId: string, clean: boolean): Promise<{ liveId: string; width: number; height: number } & LiveOpened> {
  if (!(await serverRecaptureOn())) throw new ConnectionError("Server recapture is off for this organization.");
  const c = await prisma.appConnection.findUnique({ where: { id: connectionId } });
  if (!c) throw new ConnectionError("That app connection no longer exists.");
  if (!mayManage(user, c)) throw new ConnectionError("Only an owner or whoever added this app can sign it in.");
  await vetConnection(c.startUrl, c.allowedHosts.join(","));
  for (const l of lives.values()) if (l.userId === user.id) await cancelLive(user, l.id);
  const liveId = randomUUID();
  const session = !clean && c.connectedById === user.id ? open<Session>(c.session) : null;
  const saved = !clean && c.credentials && (await savedSignInAllowed()) ? open<Credentials>(c.credentials) : null;
  const credentials = c.credentialsById === user.id && !c.signInFailedAt ? saved : null;
  const r = await renderer<{ signedIn?: boolean; autoSignedIn?: boolean; signInNote?: string; session?: Session | null }>(
    "/live/start",
    { id: liveId, startUrl: c.startUrl, allowedHosts: c.allowedHosts, viewport: { width: c.viewportWidth, height: c.viewportHeight }, session: session ?? undefined, credentials: credentials ?? undefined },
    session || credentials ? 95_000 : 45_000,
  );
  const now = new Date();
  if (r.autoSignedIn && r.session) await savedSignInWorked(c, r.session, now);
  else if (r.session) await prisma.appConnection.update({ where: { id: c.id }, data: { session: seal(r.session), status: "connected", checkedAt: now, checkNote: "", remindedAt: null } });
  else if (credentials) await prisma.appConnection.update({ where: { id: c.id }, data: { signInFailedAt: now, status: "expired", checkedAt: now, checkNote: `The saved sign-in didn't work${r.signInNote ? ` (${r.signInNote})` : ""}.`.slice(0, 600) } });
  const note = r.signedIn
    ? ""
    : credentials
      ? `The saved sign-in didn't work${r.signInNote ? ` (${r.signInNote})` : ""}. Sign in here yourself.`
      : saved && c.credentialsById === user.id
        ? "The saved sign-in didn't work last time, so it wasn't tried again (that could lock the account). Sign in here yourself, or save it again below."
        : saved || (!clean && c.session && c.connectedById !== user.id)
          ? "Someone else's account is signed in to this connection. Carmia can use it for recaptures, but only they can open the app as that account. Signing in here replaces it with yours."
          : "";
  lives.set(liveId, { id: liveId, connectionId, userId: user.id, orgId: user.orgId, startedAt: Date.now() });
  return { liveId, width: c.viewportWidth, height: c.viewportHeight, signedIn: !!r.signedIn, autoSignedIn: !!r.autoSignedIn, note };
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

/** The page the live view shows, as a capture (or signedIn false: it's a sign-in page). For lib/server-recapture.ts. */
export async function renderLive<T>(user: SessionUser, liveId: string): Promise<{ connectionId: string; rendered: T }> {
  const l = liveFor(user, liveId);
  return { connectionId: l.connectionId, rendered: await renderer<T>("/live/capture", { id: liveId }, 90_000) };
}

export async function cancelLive(user: SessionUser, liveId: string): Promise<void> {
  const l = lives.get(liveId);
  if (!l || l.userId !== user.id) return;
  lives.delete(liveId);
  await renderer("/live/close", { id: liveId }).catch(() => {});
}

// ---- Session health ----------------------------------------------------------------------------------------

/** The saved sign-in worked: keep the session. It belongs to whoever saved the sign-in, as if they'd signed in. */
async function savedSignInWorked(c: { id: string; name: string; credentialsById: string | null }, session: Session, now: Date) {
  await prisma.appConnection.update({
    where: { id: c.id },
    data: { session: seal(session), status: "connected", checkedAt: now, checkNote: "", remindedAt: null, signInFailedAt: null, autoSignedInAt: now, connectedAt: now, connectedById: c.credentialsById },
  });
  const { audit } = await import("./audit");
  await audit({ id: null, name: "Carmia (saved sign-in)" }, "connection.auto-signed-in", { type: "connection", id: c.id, label: c.name });
}

type Checked = { status: ConnectionStatus; note: string; autoSignedIn?: boolean; triedSavedSignIn?: boolean };

/**
 * Open the start page with the saved session: still signed in? Saves the refreshed session (sliding sessions stay
 * alive). Signed out, it tries the saved sign-in, unless that failed last time and nobody asked (`retry`).
 */
export async function checkConnection(id: string, now = new Date(), retry = true): Promise<Checked> {
  return oneAtATime(id, () => check(id, now, retry));
}
async function check(id: string, now: Date, retry: boolean): Promise<Checked> {
  const c = await prisma.appConnection.findUnique({ where: { id } });
  if (!c) throw new ConnectionError("That app connection no longer exists.");
  const session = open<Session>(c.session);
  // A saved sign-in (when allowed) lets a check sign in again by itself, even with no session yet.
  const credentials = c.credentials && (retry || !c.signInFailedAt) && (await savedSignInAllowed()) ? open<Credentials>(c.credentials) : null;
  if (!session && !credentials) return { status: "new", note: "" };
  let r: { signedIn: boolean; autoSignedIn?: boolean; signInNote?: string; url: string; title: string; session: Session | null };
  try {
    r = await renderer("/session/check", { startUrl: c.startUrl, allowedHosts: c.allowedHosts, session: session ?? undefined, credentials: credentials ?? undefined, viewport: { width: c.viewportWidth, height: c.viewportHeight } }, 120_000);
  } catch (e) {
    // Couldn't check (app or renderer down): keep the status, note why.
    const note = `Couldn't check: ${e instanceof Error ? e.message : String(e)}`.slice(0, 400);
    await prisma.appConnection.update({ where: { id }, data: { checkedAt: now, checkNote: note } });
    return { status: c.status as ConnectionStatus, note };
  }
  if (r.signedIn) {
    if (r.autoSignedIn && r.session) await savedSignInWorked(c, r.session, now);
    else await prisma.appConnection.update({ where: { id }, data: { status: "connected", checkedAt: now, checkNote: "", remindedAt: null, ...(r.session && { session: seal(r.session) }) } });
    return { status: "connected", note: "", autoSignedIn: !!r.autoSignedIn };
  }
  let where = r.url;
  try {
    const u = new URL(r.url);
    where = u.host + u.pathname;
  } catch {}
  const note = `Signed out: the app showed a sign-in page (${where}).${credentials ? ` The saved sign-in didn't work${r.signInNote ? ` (${r.signInNote})` : ""}.` : ""}`.slice(0, 600);
  await prisma.appConnection.update({ where: { id }, data: { status: "expired", checkedAt: now, checkNote: note, ...(credentials && { signInFailedAt: now }) } });
  if (c.status !== "expired" || !c.remindedAt) await remindReconnect(id, now);
  return { status: "expired", note, triedSavedSignIn: !!credentials };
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
  // Signed-out connections with a saved sign-in are retried too (once per period, so a wrong password can't lock the account).
  const saved = await savedSignInAllowed();
  const due = await prisma.appConnection.findMany({
    where: {
      OR: [{ status: "connected" }, ...(saved ? [{ status: "expired", credentials: { not: null } }] : [])],
      AND: [{ OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(now.getTime() - CHECK_EVERY_MS) } }] }],
    },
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
