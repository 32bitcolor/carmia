import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { audit, type AuditAction } from "./audit";
import { revokeSessions, verifyPassword, type SessionUser } from "./auth";
import { rootPrisma } from "./db";
import { loginThrottle } from "./login-throttle";
import { emailConfigured, sendEmail } from "./notify";
import { preSignInSettings } from "./org";
import { auditForUser } from "./password-reset";
import { SECURE } from "./public-url";
import { cleanRecoveryCode, newRecoveryCode, RECOVERY_CODES, recoveryHash } from "./recovery-codes";
import { sealer } from "./seal";
import { cleanCode, matchStep, newTotpSecret } from "./totp";

/**
 * Two-factor sign-in (docs/research/mfa-design.md): after the right password, a code from an authenticator app or a
 * recovery code. Optional for each person. Single sign-on doesn't come here: the identity provider has its own.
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

export type SecondStep = "app" | "recovery";

export async function twoFactorStatus(userId: string) {
  const [totp, recoveryLeft] = await Promise.all([
    rootPrisma.totpFactor.findUnique({ where: { userId }, select: { confirmedAt: true, lastUsedAt: true } }),
    rootPrisma.recoveryCode.count({ where: { userId, usedAt: null } }),
  ]);
  return { on: !!totp?.confirmedAt, appSince: totp?.confirmedAt ?? null, appUsedAt: totp?.lastUsedAt ?? null, recoveryLeft };
}

export const hasTwoFactor = async (userId: string) => (await rootPrisma.totpFactor.count({ where: { userId, confirmedAt: { not: null } } })) > 0;

/* ------------------------------------------------------------ checking a code */

/**
 * Whether this code is right, using it up if so. The try is written down before the code is looked at, so a burst of
 * requests at once can't get past the limit; a right code clears the count.
 */
async function useAppCode(userId: string, raw: string): Promise<boolean> {
  const code = cleanCode(raw);
  if (!code) return false;
  const since = new Date(Date.now() - WINDOW_MS);
  await rootPrisma.codeAttempt.create({ data: { userId } });
  if ((await rootPrisma.codeAttempt.count({ where: { userId, at: { gt: since } } })) > PER_PERSON) throw new TwoFactorError(TRY_LATER);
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

export type Passed = { user: { id: string; name: string; email: string; mustChangePassword: boolean }; next: string; via: SecondStep };

/** Check the second step. Returns the person once, and only once, per right answer; the caller starts their session. */
export async function passChallenge(raw: string): Promise<Passed | { error: string; restart?: boolean }> {
  const c = await currentChallenge();
  if (!c) return { error: "That sign-in ran out of time. Start again.", restart: true };
  if (!cleanCode(raw) && !cleanRecoveryCode(raw)) return { error: "Enter the 6-digit code from your authenticator app, or a recovery code." };
  // Counted before it's checked (see useAppCode), and the last try allowed is the fifth.
  const counted = await rootPrisma.signInChallenge.updateMany({ where: { id: c.id, usedAt: null, attempts: { lt: PER_CHALLENGE } }, data: { attempts: { increment: 1 } } });
  if (counted.count !== 1) return { error: "Too many wrong codes. Sign in again.", restart: true };
  let via: SecondStep | null;
  try {
    via = await useAnyCode(c.userId, raw);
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
      await tell(c.user, "Someone couldn't finish signing in as you", "Your password was entered correctly, but the two-factor code was wrong five times. If that was you, sign in again with a new code. If it wasn't, someone knows your password: change it now.");
      return { error: "Too many wrong codes. Sign in again.", restart: true };
    }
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
async function confirmIdentity(user: SessionUser, password: string, code: string) {
  const row = await rootPrisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  // Counted apart from sign-ins, so guessing here can't lock the person out of signing in.
  const key = `confirm:${user.id}`;
  if (loginThrottle.blocked(key, "", 10)) throw new TwoFactorError("Too many wrong passwords. Wait 15 minutes and try again.");
  if (!(await verifyPassword(password.slice(0, 200), row.passwordHash))) {
    loginThrottle.fail(key, "");
    throw new TwoFactorError("Your password is incorrect.");
  }
  loginThrottle.succeed(key);
  if ((await hasTwoFactor(user.id)) && !(await useAnyCode(user.id, code))) throw new TwoFactorError("That two-factor code isn't right, or it was already used. Enter the next one your app shows, or a recovery code.");
}

/** Start setting up an app: returns its key, which is shown once. Nothing changes until a code confirms it. */
export async function startApp(user: SessionUser, password: string, code: string): Promise<string> {
  await confirmIdentity(user, password, code);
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
  const first = !f.confirmedAt;
  const now = new Date();
  const saved = await rootPrisma.totpFactor.updateMany({ where: { id: f.id, pendingAt: f.pendingAt }, data: { secret: seal(secret), lastStep: step, confirmedAt: now, lastUsedAt: null, pendingSecret: null, pendingAt: null } });
  if (saved.count !== 1) throw new TwoFactorError("Setting up took too long. Start again.");
  await rootPrisma.codeAttempt.deleteMany({ where: { userId: user.id } });
  const recovery = first ? await replaceRecoveryCodes(user.id) : null;
  if (user.sessionId) await rootPrisma.session.update({ where: { id: user.sessionId }, data: { mfaAt: now } });
  // Browsers that got in with the password alone have to come back with a code.
  if (first) await revokeSessions(user.id, user.sessionId);
  await changed(user, first ? "two-factor.on" : "two-factor.app-replaced", first ? "Two-factor sign-in is on" : "Your authenticator app was changed", first ? "From now on, signing in with your password also needs a code from your authenticator app." : "Codes from the app you used before no longer work.");
  return { recovery };
}

async function replaceRecoveryCodes(userId: string): Promise<string[]> {
  const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
  await rootPrisma.$transaction([rootPrisma.recoveryCode.deleteMany({ where: { userId } }), rootPrisma.recoveryCode.createMany({ data: codes.map((c) => ({ userId, codeHash: recoveryHash(cleanRecoveryCode(c)!) })) })]);
  return codes;
}

export async function newRecoveryCodes(user: SessionUser, password: string, code: string): Promise<string[]> {
  if (!(await hasTwoFactor(user.id))) throw new TwoFactorError("Two-factor sign-in isn't on.");
  await confirmIdentity(user, password, code);
  const codes = await replaceRecoveryCodes(user.id);
  await changed(user, "two-factor.recovery-codes", "You have new recovery codes", "Your old recovery codes no longer work.");
  return codes;
}

export async function turnOff(user: SessionUser, password: string, code: string) {
  if (!(await hasTwoFactor(user.id))) return;
  await confirmIdentity(user, password, code);
  await removeTwoFactor(user.id);
  await changed(user, "two-factor.off", "Two-factor sign-in is off", "Your password alone is enough to sign in again.");
}

export async function removeTwoFactor(userId: string) {
  await rootPrisma.$transaction([
    rootPrisma.totpFactor.deleteMany({ where: { userId } }),
    rootPrisma.recoveryCode.deleteMany({ where: { userId } }),
    rootPrisma.signInChallenge.deleteMany({ where: { userId } }),
    rootPrisma.codeAttempt.deleteMany({ where: { userId } }),
  ]);
}

/* ---------------------------------------------------------------- telling people */

async function changed(user: SessionUser, action: AuditAction, title: string, body: string) {
  await audit(user, action, { type: "user", id: user.id, label: user.email });
  await tell(user, title, `${body} If you didn't do this, change your password and ask an owner for help.`);
}

/** A security email. These can't be turned off; a mail problem never stops the change itself. */
async function tell(to: { name: string; email: string }, title: string, body: string) {
  if (!emailConfigured().ok) return;
  const org = (await preSignInSettings())?.name || "Carmia";
  await sendEmail(to.email, { title, body, href: "/settings/account?tab=security" }, org, { action: "Open your sign-in settings", footer: "Carmia always sends emails about your account's security." }).catch((e) => console.error("[two-factor] email failed:", e instanceof Error ? e.message : e));
}
