import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { cookies } from "next/headers";
import { audit, type AuditAction } from "./audit";
import { hasSecondStep, mfaRequiredFor, revokeSessions, verifyPassword, type SessionUser } from "./auth";
import { rootPrisma } from "./db";
import { loginThrottle } from "./login-throttle";
import { emailConfigured, sendEmail } from "./notify";
import { orgSettingsFor, preSignInSettings } from "./org";
import { checkPasskey, passkeysAvailable, passkeyToAdd, passkeyToUse, savePasskey } from "./passkeys";
import { auditForUser } from "./password-reset";
import { SECURE } from "./public-url";
import { cleanRecoveryCode, newRecoveryCode, RECOVERY_CODES, recoveryHash } from "./recovery-codes";
import { sealer } from "./seal";
import { passwordAllowed } from "./sso";
import { cleanCode, matchStep, newTotpSecret } from "./totp";

/**
 * Two-factor sign-in (docs/research/mfa-design.md): after the right password, a passkey, a code from an authenticator
 * app, or a recovery code. Optional for each person. Single sign-on doesn't come here: the identity provider has its own.
 */

const { seal, open } = sealer("two-factor");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** The browser's half of a sign-in that still needs its second step. It opens nothing but /login/verify. */
const COOKIE = "cf_mfa";
const CHALLENGE_MS = 10 * 60_000;
/** Wrong tries before a sign-in must start over with the password. */
const PER_CHALLENGE = 5;
/** Wrong authenticator codes per person in the window, over all their sign-ins. Recovery codes can't be guessed, so they stay open. */
const PER_PERSON = 10;
const WINDOW_MS = 15 * 60_000;
/** A new app must be confirmed within this long of showing its key. */
const PENDING_MS = 15 * 60_000;

export class TwoFactorError extends Error {}

const TRY_LATER = "Too many wrong codes. Wait 15 minutes, or use a recovery code.";
const WRONG = "That code isn't right. Check your authenticator app for the current one.";

export type SecondStep = "app" | "recovery" | "passkey";
/** The second step as it arrives: something typed, or a passkey's answer. */
export type Proof = { code: string } | { passkey: AuthenticationResponseJSON };

export async function twoFactorStatus(userId: string) {
  const [totp, recoveryLeft, passkeys] = await Promise.all([
    rootPrisma.totpFactor.findUnique({ where: { userId }, select: { confirmedAt: true, lastUsedAt: true } }),
    rootPrisma.recoveryCode.count({ where: { userId, usedAt: null } }),
    rootPrisma.passkey.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, createdAt: true, lastUsedAt: true } }),
  ]);
  return { on: !!totp?.confirmedAt || passkeys.length > 0, appSince: totp?.confirmedAt ?? null, appUsedAt: totp?.lastUsedAt ?? null, passkeys, recoveryLeft };
}

export const hasTwoFactor = hasSecondStep;

/* ------------------------------------------------------------ checking a code */

/**
 * Whether this code is right, using it up if so. The try is written down before the code is looked at, so a burst of
 * requests at once can't get past the limit; a right code clears the count.
 */
async function useAppCode(userId: string, raw: string): Promise<boolean> {
  const code = cleanCode(raw);
  if (!code) return false;
  const since = new Date(Date.now() - WINDOW_MS);
  const mine = await rootPrisma.codeAttempt.create({ data: { userId } });
  if ((await rootPrisma.codeAttempt.count({ where: { userId, at: { gt: since } } })) > PER_PERSON) {
    // Tries that aren't looked at don't count, so whoever is guessing can't keep the person themselves waiting for good.
    await rootPrisma.codeAttempt.deleteMany({ where: { id: mine.id } });
    throw new TwoFactorError(TRY_LATER);
  }
  const f = await rootPrisma.totpFactor.findUnique({ where: { userId } });
  if (!f?.confirmedAt) return false;
  const secret = open<string>(f.secret);
  if (!secret) throw new TwoFactorError("This server can no longer read your authenticator's key (its secret changed). Use a recovery code, then set up your app again.");
  const step = matchStep(secret, code, f.lastStep);
  if (step === null) return false;
  // Only one request can move the step forward: the same code sent twice at once works once.
  const moved = await rootPrisma.totpFactor.updateMany({ where: { userId, lastStep: { lt: step } }, data: { lastStep: step, lastUsedAt: new Date() } });
  if (moved.count !== 1) return false;
  await rootPrisma.codeAttempt.deleteMany({ where: { userId } });
  return true;
}

async function useRecoveryCode(userId: string, raw: string): Promise<boolean> {
  const code = cleanRecoveryCode(raw);
  if (!code) return false;
  const used = await rootPrisma.recoveryCode.updateMany({ where: { userId, codeHash: recoveryHash(code), usedAt: null }, data: { usedAt: new Date() } });
  return used.count === 1;
}

/** One field takes either kind: they can't be mistaken for each other. */
async function useAnyCode(userId: string, raw: string): Promise<SecondStep | null> {
  if (cleanRecoveryCode(raw)) return (await useRecoveryCode(userId, raw)) ? "recovery" : null;
  return (await useAppCode(userId, raw)) ? "app" : null;
}

/* ----------------------------------------------------------------- signing in */

/** The password was right: remember that for ten minutes, and nothing more. No session exists yet. */
export async function beginChallenge(userId: string, next: string) {
  await rootPrisma.signInChallenge.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { userId, usedAt: { not: null } }] } });
  await rootPrisma.codeAttempt.deleteMany({ where: { at: { lt: new Date(Date.now() - WINDOW_MS) } } });
  const token = randomBytes(32).toString("base64url");
  await rootPrisma.signInChallenge.create({ data: { userId, tokenHash: sha(token), next, expiresAt: new Date(Date.now() + CHALLENGE_MS) } });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: SECURE, path: "/login", maxAge: CHALLENGE_MS / 1000 });
}

/** The sign-in this browser is in the middle of, if it can still be finished. */
export async function currentChallenge() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const c = await rootPrisma.signInChallenge.findUnique({ where: { tokenHash: sha(token) }, include: { user: { select: { id: true, name: true, email: true, disabledAt: true, mustChangePassword: true } } } });
  if (!c || c.usedAt || c.expiresAt < new Date() || c.attempts >= PER_CHALLENGE || c.user.disabledAt) return null;
  return c;
}

/** Ask the browser for a passkey, for the sign-in it's in the middle of. */
export async function challengePasskey() {
  const c = await currentChallenge();
  return c ? passkeyToUse(c.userId, `sign-in:${c.id}`) : null;
}

export type Passed = { user: { id: string; name: string; email: string; mustChangePassword: boolean }; next: string; via: SecondStep };

/** Check the second step. Returns the person once, and only once, per right answer; the caller starts their session. */
export async function passChallenge(proof: Proof): Promise<Passed | { error: string; restart?: boolean }> {
  const raw = "code" in proof ? proof.code : "";
  const c = await currentChallenge();
  if (!c) return { error: "That sign-in ran out of time. Start again.", restart: true };
  if ("code" in proof && !cleanCode(raw) && !cleanRecoveryCode(raw)) return { error: "Enter the 6-digit code from your authenticator app, or a recovery code." };
  // Counted before it's checked (see useAppCode), and the last try allowed is the fifth.
  const counted = await rootPrisma.signInChallenge.updateMany({ where: { id: c.id, usedAt: null, attempts: { lt: PER_CHALLENGE } }, data: { attempts: { increment: 1 } } });
  if (counted.count !== 1) return { error: "Too many wrong codes. Sign in again.", restart: true };
  let via: SecondStep | null;
  try {
    via = "passkey" in proof ? ((await checkPasskey(c.userId, `sign-in:${c.id}`, proof.passkey)) ? "passkey" : null) : await useAnyCode(c.userId, raw);
  } catch (e) {
    if (e instanceof TwoFactorError) return { error: e.message };
    throw e;
  }
  const actor = { id: c.user.id, name: c.user.name };
  const target = { type: "user", id: c.user.id, label: c.user.email };
  if (!via) {
    const last = c.attempts + 1 >= PER_CHALLENGE;
    await auditForUser(c.userId, actor, last ? "auth.second-step-locked" : "auth.second-step-failed", target);
    if (last) {
      // Whoever this is knows the password. If it isn't them, they need to hear about it.
      if (notLately(c.userId)) await tell(c.user, "Someone couldn't finish signing in as you", "Your password was entered correctly, but the second step was wrong five times. If that was you, sign in again. If it wasn't, someone knows your password: change it now.");
      return { error: "Too many wrong codes. Sign in again.", restart: true };
    }
    if ("passkey" in proof) return { error: "That passkey didn't work. Try again, or use another way to sign in." };
    return { error: cleanRecoveryCode(raw) ? "That recovery code isn't right, or it was already used." : WRONG };
  }
  const claimed = await rootPrisma.signInChallenge.updateMany({ where: { id: c.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
  if (claimed.count !== 1) return { error: "That sign-in ran out of time. Start again.", restart: true };
  (await cookies()).delete({ name: COOKIE, path: "/login" });
  if (via === "recovery") {
    const left = await rootPrisma.recoveryCode.count({ where: { userId: c.userId, usedAt: null } });
    await tell(c.user, "A recovery code was used to sign in", `Someone signed in as you with a recovery code. You have ${left} left. If it wasn't you, change your password and make new recovery codes.`);
  }
  const { disabledAt: _d, ...user } = c.user;
  void _d;
  return { user, next: c.next, via };
}

/* --------------------------------------------------- Account → Password and sign-in */

/** Changing two-factor needs the password again, and the second step when there is one: an unlocked laptop isn't enough. */
export type Identity = { password: string; proof: Proof };
async function confirmIdentity(user: SessionUser, { password, proof }: Identity) {
  const row = await rootPrisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  // Counted apart from sign-ins, so guessing here can't lock the person out of signing in.
  const key = `confirm:${user.id}`;
  if (loginThrottle.blocked(key, "", 10)) throw new TwoFactorError("Too many wrong passwords. Wait 15 minutes and try again.");
  if (!(await verifyPassword(password.slice(0, 200), row.passwordHash))) {
    loginThrottle.fail(key, "");
    throw new TwoFactorError("Your password is incorrect.");
  }
  loginThrottle.succeed(key);
  if (!(await hasTwoFactor(user.id))) return;
  if ("passkey" in proof) {
    if (!(await checkPasskey(user.id, "confirm", proof.passkey))) throw new TwoFactorError("That passkey didn't work. Try again, or use a code.");
  } else if (!(await useAnyCode(user.id, proof.code))) throw new TwoFactorError("That two-factor code isn't right, or it was already used. Enter the next one your app shows, or a recovery code.");
}

/** Start setting up an app: returns its key, which is shown once. Nothing changes until a code confirms it. */
export async function startApp(user: SessionUser, who: Identity): Promise<string> {
  await confirmIdentity(user, who);
  const secret = newTotpSecret();
  const pending = { pendingSecret: seal(secret), pendingAt: new Date() };
  await rootPrisma.totpFactor.upsert({ where: { userId: user.id }, create: { userId: user.id, ...pending }, update: pending });
  return secret;
}

/** Finish it with a code from the app. The first app turns two-factor on and returns the recovery codes, shown once. */
export async function confirmApp(user: SessionUser, raw: string): Promise<{ recovery: string[] | null }> {
  const code = cleanCode(raw);
  if (!code) throw new TwoFactorError("Enter the 6-digit code from your app.");
  const f = await rootPrisma.totpFactor.findUnique({ where: { userId: user.id } });
  const secret = f?.pendingAt && Date.now() - f.pendingAt.getTime() < PENDING_MS ? open<string>(f.pendingSecret) : null;
  if (!f || !secret) throw new TwoFactorError("Setting up took too long. Start again.");
  const step = matchStep(secret, code);
  if (step === null) throw new TwoFactorError("That code isn't right. If your app shows a different one now, try that. If it keeps failing, check that your phone sets its time automatically.");
  const first = !(await hasTwoFactor(user.id));
  const replaced = !!f.confirmedAt;
  const now = new Date();
  const saved = await rootPrisma.totpFactor.updateMany({ where: { id: f.id, pendingAt: f.pendingAt }, data: { secret: seal(secret), lastStep: step, confirmedAt: now, lastUsedAt: null, pendingSecret: null, pendingAt: null } });
  if (saved.count !== 1) throw new TwoFactorError("Setting up took too long. Start again.");
  await rootPrisma.codeAttempt.deleteMany({ where: { userId: user.id } });
  if (first) return { recovery: await turnedOn(user) };
  if (replaced) await changed(user, "two-factor.app-replaced", "Your authenticator app was changed", "Codes from the app you used before no longer work.");
  else await changed(user, "two-factor.app-added", "You added an authenticator app", "You can now finish signing in with a code from it.");
  return { recovery: null };
}

/** The first second step: recovery codes, and every browser that got in with the password alone has to come back. */
async function turnedOn(user: SessionUser): Promise<string[]> {
  const codes = await replaceRecoveryCodes(user.id);
  if (user.sessionId) await rootPrisma.session.update({ where: { id: user.sessionId }, data: { mfaAt: new Date() } });
  await revokeSessions(user.id, user.sessionId);
  await changed(user, "two-factor.on", "Two-factor sign-in is on", "From now on, signing in with your password also needs a second step.");
  return codes;
}

/* passkeys */

/** Which passkey to ask for when changing these settings. */
export const confirmPasskey = (user: SessionUser) => passkeyToUse(user.id, "confirm");

const MAX_PASSKEYS = 20;
/** Start adding a passkey: what the browser needs to make one. */
export async function startPasskey(user: SessionUser, who: Identity, orgName: string) {
  await confirmIdentity(user, who);
  if ((await rootPrisma.passkey.count({ where: { userId: user.id } })) >= MAX_PASSKEYS) throw new TwoFactorError(`You can have up to ${MAX_PASSKEYS} passkeys. Remove one you don't use first.`);
  const options = await passkeyToAdd(user, orgName);
  if (!options) throw new TwoFactorError("Passkeys need this Carmia to have an https:// address with a name.");
  return options;
}

const cleanName = (raw: string) => raw.replace(/\s+/g, " ").trim().slice(0, 60) || "Passkey";

export async function finishPasskey(user: SessionUser, response: RegistrationResponseJSON, name: string): Promise<{ recovery: string[] | null }> {
  const first = !(await hasTwoFactor(user.id));
  if (!(await savePasskey(user.id, response, cleanName(name)))) throw new TwoFactorError("That passkey couldn't be added. Start again.");
  if (first) return { recovery: await turnedOn(user) };
  await changed(user, "two-factor.passkey-added", "You added a passkey", `You can now finish signing in with “${cleanName(name)}”.`);
  return { recovery: null };
}

export async function renamePasskey(user: SessionUser, id: string, name: string) {
  await rootPrisma.passkey.updateMany({ where: { id, userId: user.id }, data: { name: cleanName(name) } });
}

/** Remove one way to sign in. Removing the last one turns two-factor off. */
export async function removeStep(user: SessionUser, who: Identity, what: { app: true } | { passkey: string }): Promise<{ off: boolean }> {
  await confirmIdentity(user, who);
  const s = await twoFactorStatus(user.id);
  if ((s.appSince ? 1 : 0) + s.passkeys.length <= 1) {
    await mayTurnOff(user.id);
    await removeTwoFactor(user.id);
    await changed(user, "two-factor.off", "Two-factor sign-in is off", "Your password alone is enough to sign in again.");
    return { off: true };
  }
  if ("app" in what) {
    await rootPrisma.totpFactor.deleteMany({ where: { userId: user.id } });
    await changed(user, "two-factor.app-removed", "Your authenticator app was removed", "Its codes no longer work.");
  } else {
    const key = s.passkeys.find((k) => k.id === what.passkey);
    if (!key) throw new TwoFactorError("That passkey is already gone.");
    await rootPrisma.passkey.deleteMany({ where: { id: key.id, userId: user.id } });
    await changed(user, "two-factor.passkey-removed", "A passkey was removed", `“${key.name}” no longer signs you in.`);
  }
  return { off: false };
}

export { passkeysAvailable };

async function replaceRecoveryCodes(userId: string): Promise<string[]> {
  const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
  await rootPrisma.$transaction([rootPrisma.recoveryCode.deleteMany({ where: { userId } }), rootPrisma.recoveryCode.createMany({ data: codes.map((c) => ({ userId, codeHash: recoveryHash(cleanRecoveryCode(c)!) })) })]);
  return codes;
}

export async function newRecoveryCodes(user: SessionUser, who: Identity): Promise<string[]> {
  if (!(await hasTwoFactor(user.id))) throw new TwoFactorError("Two-factor sign-in isn't on.");
  await confirmIdentity(user, who);
  const codes = await replaceRecoveryCodes(user.id);
  await changed(user, "two-factor.recovery-codes", "You have new recovery codes", "Your old recovery codes no longer work.");
  return codes;
}

/** The organization that requires this person to have two-factor sign-in, if one does (any they can enter with a password). */
export async function requiredBy(userId: string): Promise<string | null> {
  const ms = await rootPrisma.membership.findMany({ where: { userId, disabledAt: null, org: { status: "ACTIVE" } }, select: { orgId: true, role: true, org: { select: { name: true } } } });
  for (const m of ms) {
    const s = await orgSettingsFor(m.orgId);
    if (mfaRequiredFor(s, m.role) && passwordAllowed(s, m.role)) return m.org.name;
  }
  return null;
}
async function mayTurnOff(userId: string) {
  const org = await requiredBy(userId);
  if (org) throw new TwoFactorError(`${org} requires two-factor sign-in, so it can't be turned off. Add another passkey or app first if you want to replace this one.`);
}

/** An owner's reset: every second step gone, every browser signed out, and the person told. Returns their email. */
export async function resetTwoFactor(userId: string, by: string): Promise<string> {
  const to = await rootPrisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true } });
  await removeTwoFactor(userId);
  await revokeSessions(userId);
  await tell(to, "Your two-factor sign-in was reset", `${by} removed your passkeys, authenticator app and recovery codes from your account, and signed you out. Sign in with your password, then set two-factor up again. If you didn't ask for this, talk to them.`);
  return to.email;
}

export async function turnOff(user: SessionUser, who: Identity) {
  if (!(await hasTwoFactor(user.id))) return;
  await mayTurnOff(user.id);
  await confirmIdentity(user, who);
  await removeTwoFactor(user.id);
  await changed(user, "two-factor.off", "Two-factor sign-in is off", "Your password alone is enough to sign in again.");
}

export async function removeTwoFactor(userId: string) {
  await rootPrisma.$transaction([
    rootPrisma.totpFactor.deleteMany({ where: { userId } }),
    rootPrisma.passkey.deleteMany({ where: { userId } }),
    rootPrisma.passkeyChallenge.deleteMany({ where: { userId } }),
    rootPrisma.recoveryCode.deleteMany({ where: { userId } }),
    rootPrisma.signInChallenge.deleteMany({ where: { userId } }),
    rootPrisma.codeAttempt.deleteMany({ where: { userId } }),
  ]);
}

/** For owners: which of these people have a second step. */
export async function whoHasTwoFactor(ids: string[]): Promise<Set<string>> {
  const [apps, keys] = await Promise.all([
    rootPrisma.totpFactor.findMany({ where: { userId: { in: ids }, confirmedAt: { not: null } }, select: { userId: true } }),
    rootPrisma.passkey.findMany({ where: { userId: { in: ids } }, select: { userId: true }, distinct: ["userId"] }),
  ]);
  return new Set([...apps, ...keys].map((x) => x.userId));
}

/** How many active members a requirement would ask to set it up. */
export async function membersWithout(orgId: string) {
  const ms = await rootPrisma.membership.findMany({ where: { orgId, disabledAt: null, user: { disabledAt: null } }, select: { userId: true, role: true } });
  const have = await whoHasTwoFactor(ms.map((m) => m.userId));
  const not = ms.filter((m) => !have.has(m.userId));
  return { total: ms.length, everyone: not.length, owners: not.filter((m) => m.role === "OWNER").length };
}

/* ---------------------------------------------------------------- telling people */

async function changed(user: SessionUser, action: AuditAction, title: string, body: string) {
  await audit(user, action, { type: "user", id: user.id, label: user.email });
  await tell(user, title, `${body} If you didn't do this, change your password and ask an owner for help.`);
}

/** Once an hour per person is enough to warn them; more would let whoever is guessing flood their mailbox. */
const warned = ((globalThis as { __cfWarned?: Map<string, number> }).__cfWarned ??= new Map<string, number>());
function notLately(userId: string, now = Date.now()): boolean {
  for (const [k, t] of warned) if (now - t > 3_600_000) warned.delete(k);
  if (warned.has(userId)) return false;
  warned.set(userId, now);
  return true;
}

/** A security email. These can't be turned off; a mail problem never stops the change itself. */
async function tell(to: { name: string; email: string }, title: string, body: string) {
  if (!emailConfigured().ok) return;
  const org = (await preSignInSettings())?.name || "Carmia";
  await sendEmail(to.email, { title, body, href: "/settings/account?tab=security" }, org, { action: "Open your sign-in settings", footer: "Carmia always sends emails about your account's security." }).catch((e) => console.error("[two-factor] email failed:", e instanceof Error ? e.message : e));
}
