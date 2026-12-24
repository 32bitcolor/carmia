import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cache } from "react";
import type { Role } from "@/generated/prisma/client";
import { clientIpFrom } from "./client-ip";
import { rootPrisma } from "./db";
import { setRequestOrgResolver } from "./org-context";
import { orgSettingsFor } from "./org";
import { SECURE } from "./public-url";
import { sessionKey } from "./session-secret";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const COOKIE = "cf_session";

function collabKey() {
  const v = process.env.COLLAB_SECRET ?? "";
  if (v.length < 32) throw new Error("COLLAB_SECRET must be set (32+ chars)");
  return new TextEncoder().encode(v);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

/**
 * The password of an account that hasn't chosen one yet (an organization's first owner, set up by the hosted
 * service): it matches nothing, and the owner's setup link replaces it.
 */
export const SETUP_PENDING = "setup$pending";

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, salt, hash] = stored.split("$");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await scrypt(password, Buffer.from(salt, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

type Entry = { orgId: string; role: Role; disabledAt: Date | null; org: { status: string } };

/** Whether a session may work in an organization (docs/research/hosted-orgs-plan.md §5). */
async function mayEnter(m: Entry | null | undefined, ssoOrgId: string | null): Promise<boolean> {
  if (!m || m.disabledAt || m.org.status !== "ACTIVE") return false;
  // A session an organization's single sign-on started stays in that organization.
  if (ssoOrgId && ssoOrgId !== m.orgId) return false;
  if (!ssoOrgId) {
    // An organization that signs people in with SSO only (owners excepted) can't be entered with a password.
    const s = await orgSettingsFor(m.orgId);
    const sso = s.ssoEnabled && s.ssoIssuer && s.ssoClientId && s.ssoClientSecret;
    if (sso && s.ssoPasswordSignIn === "owners" && m.role !== "OWNER") return false;
  }
  return true;
}

/**
 * The organization a session should work in: the preferred one if it may, otherwise the one this person used
 * last, otherwise their oldest membership. Null when they can't enter any.
 */
export async function pickOrg(userId: string, opts: { prefer?: string | null; ssoOrgId?: string | null } = {}): Promise<string | null> {
  const ms = await rootPrisma.membership.findMany({ where: { userId }, include: { org: { select: { status: true } } }, orderBy: { createdAt: "asc" } });
  const sso = opts.ssoOrgId ?? null;
  const prefer = opts.prefer ?? (await rootPrisma.session.findFirst({ where: { userId, orgId: { not: null } }, orderBy: { lastSeenAt: "desc" }, select: { orgId: true } }))?.orgId;
  const first = ms.find((m) => m.orgId === prefer);
  if (await mayEnter(first, sso)) return first!.orgId;
  for (const m of ms) if (await mayEnter(m, sso)) return m.orgId;
  return null;
}

/** The organizations a person can switch to from this session. */
export async function switchableOrgs(user: Pick<SessionUser, "id" | "ssoOrgId">) {
  const ms = await rootPrisma.membership.findMany({ where: { userId: user.id }, include: { org: { select: { id: true, name: true, status: true } } }, orderBy: { createdAt: "asc" } });
  const out: { id: string; name: string; role: Role }[] = [];
  for (const m of ms) if (await mayEnter(m, user.ssoOrgId ?? null)) out.push({ id: m.org.id, name: m.org.name, role: m.role });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Whether this account asks for a second step after the password. (Here, not in two-factor.ts, so startSession can hold the line itself.) */
export async function hasSecondStep(userId: string): Promise<boolean> {
  const [apps, keys] = await Promise.all([rootPrisma.totpFactor.count({ where: { userId, confirmedAt: { not: null } } }), rootPrisma.passkey.count({ where: { userId } })]);
  return apps + keys > 0;
}

/**
 * Start a session for this browser: a Session row (listable, revocable) whose id the cookie carries.
 * It works in the given organization (or the best one for this person); returns the organization, or null if they can't enter any.
 */
export async function startSession(userId: string, opts: { orgId?: string | null; ssoOrgId?: string | null; mfa?: boolean } = {}): Promise<string | null> {
  // Every way in ends here, so a sign-in path that forgets the second step fails instead of skipping it.
  if (!opts.ssoOrgId && !opts.mfa && (await hasSecondStep(userId))) throw new Error("This account needs its second step to sign in.");
  const orgId = await pickOrg(userId, { prefer: opts.orgId, ssoOrgId: opts.ssoOrgId });
  if (!orgId) return null;
  const days = Math.max(1, (await orgSettingsFor(orgId)).sessionDays);
  const h = await headers();
  const session = await rootPrisma.session.create({
    data: {
      userId,
      orgId,
      ssoOrgId: opts.ssoOrgId ?? null,
      mfaAt: opts.mfa ? new Date() : null,
      userAgent: (h.get("user-agent") ?? "").slice(0, 300),
      ip: clientIpFrom(h),
      expiresAt: new Date(Date.now() + days * 86_400_000),
    },
  });
  const token = await new SignJWT({ sid: session.id }).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime(`${days * 86_400}s`).sign(sessionKey());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: SECURE, path: "/", maxAge: days * 86_400 });
  await rootPrisma.user.update({ where: { id: userId }, data: { lastActiveAt: new Date() } });
  return orgId;
}

/** Switch this browser to another of the person's organizations. Returns false if they can't enter it. */
export async function switchOrg(user: SessionUser, orgId: string): Promise<boolean> {
  if (!user.sessionId) return false;
  const m = await rootPrisma.membership.findUnique({ where: { orgId_userId: { orgId, userId: user.id } }, include: { org: { select: { status: true } } } });
  if (!(await mayEnter(m, user.ssoOrgId ?? null))) return false;
  await rootPrisma.session.update({ where: { id: user.sessionId }, data: { orgId } });
  return true;
}

/**
 * Deep links: when something a person opened lives in another of their organizations, switch this browser to it
 * and reload the same address. Does nothing (and reveals nothing) if they can't enter that organization.
 */
export async function followToOrg(user: SessionUser, orgId: string | null, path: string) {
  if (!orgId || orgId === user.orgId) return;
  if (await switchOrg(user, orgId)) redirect(path);
}

/** Sign this browser out (the session is revoked, not just the cookie dropped). */
export async function endSession() {
  const u = (await sessionState())?.user;
  if (u?.sessionId) await rootPrisma.session.updateMany({ where: { id: u.sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  (await cookies()).delete(COOKIE);
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  /** The person's role in the active organization. */
  role: Role;
  /** The active organization. */
  orgId: string;
  /** Present for browser sessions (not for AI tokens). */
  sessionId?: string;
  /** Set when an organization's single sign-on started this session (it stays in that organization). */
  ssoOrgId?: string | null;
  mustChangePassword?: boolean;
}

const SEEN_EVERY = 5 * 60_000;

/** Whether an organization asks this role for two-factor sign-in. */
export const mfaRequiredFor = (s: { mfaRequired: string }, role: Role) => s.mfaRequired === "everyone" || (s.mfaRequired === "owners" && role === "OWNER");

/**
 * The signed-in user in their active organization, or null. Every page, action and API route asks this. Someone
 * whose organization requires two-factor sign-in and who hasn't passed it is null here too, so nothing opens for
 * them; only the set-up page and its actions use `sessionUser` to see who they are.
 */
export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const s = await sessionState();
  // A temporary password (an owner made it, and may know it) opens nothing but choosing your own: see requireUser.
  return s && !s.mustSetUp && !s.user.mustChangePassword ? s.user : null;
});

/** Who this browser belongs to, also when all they may do is set up two-factor. Never use this to open anything else. */
export async function sessionUser(): Promise<{ user: SessionUser; mustSetUp: boolean } | null> {
  return sessionState();
}

/**
 * Cached per request. Revoked, expired or idle sessions, suspended accounts, and people who can no longer enter any
 * organization are signed out.
 */
const sessionState = cache(async (): Promise<{ user: SessionUser; mustSetUp: boolean } | null> => {
  let token: string | undefined;
  try {
    token = (await cookies()).get(COOKIE)?.value;
  } catch {
    return null; // not in a request
  }
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionKey());
    if (typeof payload.sid !== "string") return null;
    const s = await rootPrisma.session.findUnique({ where: { id: payload.sid }, include: { user: { select: { id: true, email: true, name: true, disabledAt: true, mustChangePassword: true } } } });
    if (!s || s.revokedAt || s.expiresAt < new Date() || s.user.disabledAt || s.userId !== payload.sub) return null;
    // The active organization, or (if this person was removed from it, or it was suspended) another one.
    let m = s.orgId ? await rootPrisma.membership.findUnique({ where: { orgId_userId: { orgId: s.orgId, userId: s.userId } }, include: { org: { select: { status: true } } } }) : null;
    if (!(await mayEnter(m, s.ssoOrgId))) {
      const next = await pickOrg(s.userId, { ssoOrgId: s.ssoOrgId });
      if (!next) return null;
      await rootPrisma.session.update({ where: { id: s.id }, data: { orgId: next } });
      m = await rootPrisma.membership.findUnique({ where: { orgId_userId: { orgId: next, userId: s.userId } }, include: { org: { select: { status: true } } } });
      if (!m) return null;
    }
    const settings = await orgSettingsFor(m!.orgId);
    const idle = settings.idleTimeoutHours;
    if (idle > 0 && Date.now() - s.lastSeenAt.getTime() > idle * 3_600_000) {
      await rootPrisma.session.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
      return null;
    }
    if (Date.now() - s.lastSeenAt.getTime() > SEEN_EVERY) {
      const now = new Date();
      await rootPrisma.$transaction([rootPrisma.session.update({ where: { id: s.id }, data: { lastSeenAt: now } }), rootPrisma.user.update({ where: { id: s.userId }, data: { lastActiveAt: now } })]);
    }
    const { disabledAt: _d, ...user } = s.user;
    void _d;
    // Asked of the organization they're working in now, so switching to one that requires it asks then. Single
    // sign-on has its own two-factor.
    const mustSetUp = !s.mfaAt && !s.ssoOrgId && mfaRequiredFor(settings, m!.role);
    return { user: { ...user, role: m!.role, orgId: m!.orgId, sessionId: s.id, ssoOrgId: s.ssoOrgId }, mustSetUp };
  } catch {
    return null;
  }
});

// Pages, actions and routes with a browser session work in its active organization (lib/org-context.ts).
// Memoized per request (the cookies object is per request), so a page's many queries resolve it once.
const orgMemo = new WeakMap<object, Promise<string | null>>();
setRequestOrgResolver(async () => {
  let jar: object;
  try {
    jar = await cookies();
  } catch {
    return null;
  }
  let p = orgMemo.get(jar);
  if (!p) {
    p = sessionState().then((s) => s?.user.orgId ?? null);
    orgMemo.set(jar, p);
  }
  return p;
});

/** `choosingPassword`: only for the action that replaces a temporary password. */
export async function requireUser(opts: { choosingPassword?: boolean } = {}): Promise<SessionUser> {
  const s = await sessionState();
  const u = s && !s.mustSetUp ? s.user : null;
  if (!u) {
    const path = (await headers()).get("x-cf-path") ?? "/";
    redirect(s?.mustSetUp ? `/two-factor?next=${encodeURIComponent(path)}` : "/login");
  }
  // After an owner resets their password, a member must choose a new one before anything else.
  if (u.mustChangePassword) {
    const h = await headers();
    // Their account page shows, but its other actions (and any action sent to that address) wait too.
    const page = (h.get("x-cf-path") ?? "").startsWith("/settings/account") && !h.has("next-action");
    if (!page && !opts.choosingPassword) redirect("/settings/account?tab=security&required=1");
  }
  return u;
}

export async function requireOwner(): Promise<SessionUser> {
  const u = await requireUser();
  if (u.role !== "OWNER") redirect("/");
  return u;
}

/** For server actions: the signed-in owner, or an error with this message (pages use requireOwner, which redirects). */
export async function ownerOrThrow(message = "Only an owner can do that."): Promise<SessionUser> {
  const u = await requireUser();
  if (u.role !== "OWNER") throw new Error(message);
  return u;
}

/** Sign a member out everywhere (optionally keeping one session, e.g. the current browser). */
export async function revokeSessions(userId: string, keep?: string) {
  // Sign-ins waiting for their second step count too: a new password must stop one that began with the old password.
  await rootPrisma.signInChallenge.deleteMany({ where: { userId } });
  await rootPrisma.session.updateMany({ where: { userId, revokedAt: null, ...(keep && { id: { not: keep } }) }, data: { revokedAt: new Date() } });
}

/** Short-lived token the browser presents to the collab server for one course. */
export async function mintCollabToken(user: Pick<SessionUser, "id" | "role" | "name">, courseId: string): Promise<string> {
  return new SignJWT({ course: courseId, role: user.role, name: user.name })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer("studio")
    .setAudience("collab")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(collabKey());
}
