import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { jwtVerify } from "jose";
import type { OrgSettings, Role } from "@/generated/prisma/client";
import { audit } from "./audit";
import { hashPassword, revokeSessions } from "./auth";
import { open } from "./capture";
import { prisma } from "./db";
import { orgSettings, updateOrgSettings } from "./org";

/**
 * Sign in with Tavoro (docs/TAVORO.md). Tavoro is the identity provider: an OpenID
 * Connect-style authorization code flow with PKCE, and an id_token signed HS256 with
 * this app's client secret. Every few minutes the scheduler reads Tavoro's member list
 * and suspends accounts Tavoro no longer lists as active (and lifts that suspension
 * when it does again).
 */

export interface TavoroConfig {
  url: string;
  clientId: string;
  secret: string;
  workspace: string | null;
}

export interface ConnectionKey {
  tavoro: string;
  clientId: string;
  secret: string;
}

/** Read the key Tavoro shows under Settings → Connected apps. */
export function parseConnectionKey(raw: string): ConnectionKey | null {
  const m = /^tavoro-connect:([A-Za-z0-9_-]+)$/.exec(raw.trim());
  if (!m) return null;
  try {
    const j = JSON.parse(Buffer.from(m[1]!, "base64url").toString("utf8")) as Record<string, unknown>;
    if (j.v !== 1 || typeof j.tavoro !== "string" || typeof j.client_id !== "string" || typeof j.client_secret !== "string") return null;
    const u = new URL(j.tavoro);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return { tavoro: j.tavoro.replace(/\/+$/, ""), clientId: j.client_id, secret: j.client_secret };
  } catch {
    return null;
  }
}

export function tavoroConfig(org: OrgSettings): TavoroConfig | null {
  if (!org.tavoroUrl || !org.tavoroClientId) return null;
  const secret = open<string>(org.tavoroSecret);
  return secret ? { url: org.tavoroUrl, clientId: org.tavoroClientId, secret, workspace: org.tavoroWorkspace } : null;
}

export function publicBase(): string {
  return (process.env.PUBLIC_URL ?? "http://localhost:3100").replace(/\/+$/, "");
}

export const callbackUrl = () => `${publicBase()}/auth/tavoro/callback`;

const basic = (c: { clientId: string; secret: string }) => `Basic ${Buffer.from(`${encodeURIComponent(c.clientId)}:${encodeURIComponent(c.secret)}`).toString("base64")}`;

export interface TavoroMember {
  sub: string;
  email: string;
  name: string;
  role: string;
  active: boolean;
}

/** Tavoro's member list for the connected workspace (also proves a connection key works). */
export async function fetchMembers(c: { url: string; clientId: string; secret: string }) {
  const res = await fetch(`${c.url}/api/suite/members`, { headers: { authorization: basic(c), accept: "application/json" }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (res.status === 401) throw new Error("Tavoro didn’t accept this key. The app may have been disconnected there; connect it again and paste the new key.");
  if (!res.ok) throw new Error(`Tavoro answered ${res.status}.`);
  const j = (await res.json()) as { workspace: { id: string; name: string }; members: TavoroMember[] };
  if (!j.workspace || !Array.isArray(j.members)) throw new Error("That address doesn’t look like Tavoro.");
  return j;
}

/* ------------------------------------------------------------------ sign-in */

export interface PendingSignIn {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
}

export function newPending(next: string): PendingSignIn & { challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  return { state: randomUUID(), nonce: randomBytes(16).toString("base64url"), verifier, next, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function authorizeUrl(c: TavoroConfig, p: { state: string; nonce: string; challenge: string }) {
  const u = new URL(`${c.url}/suite/authorize`);
  u.search = new URLSearchParams({ response_type: "code", client_id: c.clientId, redirect_uri: callbackUrl(), state: p.state, nonce: p.nonce, code_challenge: p.challenge, code_challenge_method: "S256" }).toString();
  return u.toString();
}

export interface TavoroIdentity {
  sub: string;
  email: string;
  name: string;
  role: string;
  workspace: { id: string; name: string };
}

/** Trade the code for an id_token and check it: signature, issuer, audience, nonce, expiry. */
export async function redeemCode(c: TavoroConfig, code: string, p: PendingSignIn): Promise<TavoroIdentity> {
  const res = await fetch(`${c.url}/api/suite/token`, {
    method: "POST",
    headers: { authorization: basic(c), "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: p.verifier, redirect_uri: callbackUrl() }),
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as { id_token?: string; error_description?: string };
  if (!res.ok || !j.id_token) throw new Error(j.error_description ?? `Tavoro answered ${res.status}.`);
  const { payload } = await jwtVerify(j.id_token, new TextEncoder().encode(c.secret), { algorithms: ["HS256"], issuer: c.url, audience: c.clientId });
  if (payload.nonce !== p.nonce) throw new Error("The sign-in reply didn’t match this browser’s request.");
  const ws = payload.workspace as { id?: unknown; name?: unknown } | undefined;
  if (typeof payload.sub !== "string" || typeof payload.email !== "string" || typeof ws?.id !== "string") throw new Error("Tavoro’s reply was missing who you are.");
  return { sub: payload.sub, email: payload.email.toLowerCase(), name: typeof payload.name === "string" ? payload.name : payload.email, role: String(payload.role ?? "MEMBER"), workspace: { id: ws.id, name: String(ws.name ?? "") } };
}

export class SignInRefused extends Error {}

/** The CourseForge account for a Tavoro identity: linked, matched by email, or created. */
export async function accountFor(id: TavoroIdentity, org: OrgSettings) {
  let user = await prisma.user.findUnique({ where: { tavoroSub: id.sub } });
  if (!user) {
    const byEmail = await prisma.user.findUnique({ where: { email: id.email } });
    if (byEmail && byEmail.tavoroSub && byEmail.tavoroSub !== id.sub) throw new SignInRefused(`${id.email} is already linked to a different Tavoro account.`);
    if (byEmail) user = await prisma.user.update({ where: { id: byEmail.id }, data: { tavoroSub: id.sub } });
  }
  if (!user) {
    if (!org.tavoroCreateUsers) throw new SignInRefused(`There’s no CourseForge account for ${id.email}. Ask an owner to add you.`);
    // A random password nobody knows: this account signs in with Tavoro (an owner can reset it).
    user = await prisma.user.create({ data: { email: id.email, name: id.name.slice(0, 120) || id.email, role: org.tavoroNewRole as Role, tavoroSub: id.sub, passwordHash: await hashPassword(randomBytes(32).toString("base64url")) } });
    await audit({ id: user.id, name: user.name }, "member.added", { type: "user", id: user.id, label: user.email }, { via: "tavoro", role: user.role });
  }
  if (user.tavoroSuspended) user = await prisma.user.update({ where: { id: user.id }, data: { tavoroSuspended: false, disabledAt: null } });
  if (user.disabledAt) throw new SignInRefused("This CourseForge account is suspended. Ask an owner to reactivate it.");
  if (user.name !== id.name && id.name) user = await prisma.user.update({ where: { id: user.id }, data: { name: id.name.slice(0, 120) } });
  return user;
}

/* --------------------------------------------------------------------- sync */

const SYNC_EVERY_MS = Number(process.env.TAVORO_SYNC_MS) || 5 * 60_000;

/** Suspend linked accounts Tavoro no longer lists as active; lift suspensions it caused. */
export async function syncTavoro(force = false): Promise<{ suspended: string[]; restored: string[] } | null> {
  const org = await orgSettings();
  const c = tavoroConfig(org);
  if (!c) return null;
  if (!force && org.tavoroSyncedAt && Date.now() - org.tavoroSyncedAt.getTime() < SYNC_EVERY_MS) return null;
  let list: Awaited<ReturnType<typeof fetchMembers>>;
  try {
    list = await fetchMembers(c);
  } catch (e) {
    await updateOrgSettings({ tavoroSyncedAt: new Date(), tavoroSyncError: e instanceof Error ? e.message : "Couldn’t reach Tavoro." });
    return null;
  }
  const active = new Map(list.members.filter((m) => m.active).map((m) => [m.sub, m]));
  const linked = await prisma.user.findMany({ where: { tavoroSub: { not: null } } });
  const suspended: string[] = [];
  const restored: string[] = [];
  for (const u of linked) {
    const m = active.get(u.tavoroSub!);
    // Owners are never suspended from here: they're the way back in if Tavoro is wrong.
    if (!m && !u.disabledAt && u.role !== "OWNER") {
      await prisma.user.update({ where: { id: u.id }, data: { disabledAt: new Date(), tavoroSuspended: true } });
      await revokeSessions(u.id);
      await audit(null, "member.suspended", { type: "user", id: u.id, label: u.email }, { via: "tavoro" });
      suspended.push(u.email);
    } else if (m && u.tavoroSuspended) {
      await prisma.user.update({ where: { id: u.id }, data: { disabledAt: null, tavoroSuspended: false } });
      await audit(null, "member.reactivated", { type: "user", id: u.id, label: u.email }, { via: "tavoro" });
      restored.push(u.email);
    } else if (m && m.name && m.name !== u.name) {
      await prisma.user.update({ where: { id: u.id }, data: { name: m.name.slice(0, 120) } });
    }
  }
  await updateOrgSettings({ tavoroSyncedAt: new Date(), tavoroSyncError: null, tavoroWorkspace: list.workspace.name });
  if (suspended.length || restored.length) console.log(`[tavoro] sync: suspended ${suspended.length}, restored ${restored.length}`);
  return { suspended, restored };
}
