import "server-only";
import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { audit } from "./audit";
import { hashPassword, revokeSessions } from "./auth";
import { rootPrisma } from "./db";
import { withOrg } from "./org-context";
import { emailConfigured, mailer } from "./notify";
import { orgSettingsFor, preSignInSettings } from "./org";
import { passwordAllowed } from "./sso";
import { PUBLIC_URL } from "./public-url";
import { limits } from "./rate-limit";
import { networkOf } from "./client-ip";
import { sha256 } from "./hash";
import { escapeAttr } from "./escape";

/**
 * "Forgot password?": a member asks for a link by email, then chooses a new password. The link works once and
 * for an hour; only its hash is stored. Asking never reveals whether an account exists. Using the link signs
 * the member out everywhere and clears any "must change password" flag (they just chose one).
 */

const TTL_MS = 60 * 60_000;
/** A new organization's first owner gets a week to choose a password. */
const SETUP_TTL_MS = 7 * 24 * 60 * 60_000;
const resetUrl = (token: string) => `${PUBLIC_URL}/reset/${token}`;
export const resetAvailable = () => emailConfigured().ok;


/**
 * Email a reset link if the address belongs to an active member who can use a password. Always "succeeds", and just as
 * fast: whatever depends on the account happens after the answer has gone, so its timing says nothing either.
 */
export async function requestPasswordReset(rawEmail: string, ip: string): Promise<void> {
  if (!resetAvailable()) throw new Error("Email isn't set up on this Carmia. Ask an owner to reset your password in Admin → Members.");
  const email = rawEmail.trim().toLowerCase().slice(0, 320);
  if (!email.includes("@")) throw new Error("Enter your email address.");
  // Every request counts, whether or not the account exists, so the limit reveals nothing.
  if (!limits.forgot.take(networkOf(ip))) throw new Error("Too many requests from your network. Try again in an hour.");
  after(() => sendReset(email, ip).catch((e) => console.error("[reset]", e instanceof Error ? e.message : e)));
}

async function sendReset(email: string, ip: string): Promise<void> {
  const hour = new Date(Date.now() - 3_600_000);
  const user = await rootPrisma.user.findUnique({ where: { email } });
  if (!user || user.disabledAt) return;
  // Members who sign in with SSO only (in every organization they belong to) don't get a password to reset
  // (silently, like an unknown address).
  const ms = await rootPrisma.membership.findMany({ where: { userId: user.id, disabledAt: null }, select: { orgId: true, role: true } });
  let usable = false;
  for (const m of ms) if (passwordAllowed(await orgSettingsFor(m.orgId), m.role)) usable = true;
  if (!usable) return;
  // Three links an hour for one person.
  if ((await rootPrisma.passwordReset.count({ where: { userId: user.id, createdAt: { gt: hour } } })) >= 3) return;
  const token = randomBytes(32).toString("base64url");
  await rootPrisma.passwordReset.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + TTL_MS), ip } });
  await auditForUser(user.id, { id: user.id, name: user.name }, "auth.password-reset-requested", { type: "user", id: user.id, label: email });
  const link = resetUrl(token);
  const name = (await preSignInSettings())?.name || "Carmia";
  await mailer()
    .sendMail({
      from: process.env.MAIL_FROM,
      to: email,
      subject: `Reset your ${name} password`,
      text: `Hi ${user.name}, someone (hopefully you) asked to reset your password for ${name}.\n\nChoose a new password: ${link}\n\nThe link works once, for an hour. If you didn't ask, ignore this email: your password stays the same.\n\n— ${name} (Carmia)`,
      html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1d22;max-width:560px">
<p style="font-size:17px;font-weight:600;margin:0 0 8px">Reset your password</p>
<p style="margin:0 0 12px">Hi ${escapeAttr(user.name)}, someone (hopefully you) asked to reset your password for ${escapeAttr(name)}.</p>
<p style="margin:16px 0"><a href="${escapeAttr(link)}" style="display:inline-block;background:#1f4fd8;color:#fff;text-decoration:none;padding:9px 16px;border-radius:8px;font-weight:600">Choose a new password</a></p>
<p style="margin:0 0 12px">The link works once, for an hour. If you didn't ask, ignore this email: your password stays the same.</p>
<p style="font-size:12.5px;color:#5c5f6a;margin:16px 0 0">${escapeAttr(name)} · Carmia</p></div>`,
    })
    .catch((e) => console.error("[reset] email failed:", e instanceof Error ? e.message : e));
}

/**
 * A link for an account that has no password yet (an organization's first owner, made by the hosted service's
 * operator app) to choose one. Works once, for a week; issuing a new one retires the older ones.
 */
export async function issueSetupLink(userId: string): Promise<string> {
  await rootPrisma.passwordReset.updateMany({ where: { userId, kind: "setup", usedAt: null }, data: { usedAt: new Date() } });
  const token = randomBytes(32).toString("base64url");
  await rootPrisma.passwordReset.create({ data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + SETUP_TTL_MS), kind: "setup" } });
  return resetUrl(token);
}

/** The longest minimum password length among the organizations this person belongs to (one password for all). */
export async function minPasswordFor(userId: string): Promise<number> {
  const ms = await rootPrisma.membership.findMany({ where: { userId }, select: { orgId: true } });
  let min = (await preSignInSettings())?.minPasswordLength ?? 10;
  for (const m of ms) min = Math.max(min, (await orgSettingsFor(m.orgId)).minPasswordLength);
  return min;
}

/** Record an account event in each organization the person belongs to. */
export async function auditForUser(userId: string, ...args: Parameters<typeof audit>) {
  const ms = await rootPrisma.membership.findMany({ where: { userId }, select: { orgId: true } });
  for (const m of ms) await withOrg(m.orgId, () => audit(...args));
}

/** The reset a link points at, if it's still usable. */
export async function findReset(token: string) {
  if (!/^[A-Za-z0-9_-]{30,64}$/.test(token)) return null;
  const r = await rootPrisma.passwordReset.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { select: { id: true, name: true, email: true, disabledAt: true } } } });
  if (!r || r.usedAt || r.expiresAt < new Date() || r.user.disabledAt) return null;
  return r;
}

/** Set the new password from a reset link. */
export async function completePasswordReset(token: string, password: string, confirm: string): Promise<{ email: string; kind: string }> {
  const r = await findReset(token);
  if (!r) throw new Error("This link has expired or was already used. Ask for a new one.");
  const min = await minPasswordFor(r.userId);
  if (password.length < min) throw new Error(`Use a password of at least ${min} characters.`);
  if (password.length > 200) throw new Error("Use a password of at most 200 characters.");
  if (password !== confirm) throw new Error("The passwords don't match.");
  // Claim the link first, so two submissions can't both use it.
  const claimed = await rootPrisma.passwordReset.updateMany({ where: { id: r.id, usedAt: null }, data: { usedAt: new Date() } });
  if (claimed.count !== 1) throw new Error("This link has expired or was already used. Ask for a new one.");
  await rootPrisma.user.update({ where: { id: r.userId }, data: { passwordHash: await hashPassword(password), mustChangePassword: false } });
  // Any other links still out there stop working, and every signed-in browser is signed out.
  await rootPrisma.passwordReset.updateMany({ where: { userId: r.userId, usedAt: null }, data: { usedAt: new Date() } });
  await revokeSessions(r.userId);
  await auditForUser(r.userId, { id: r.user.id, name: r.user.name }, "auth.password-reset", { type: "user", id: r.user.id, label: r.user.email });
  return { email: r.user.email, kind: r.kind };
}
