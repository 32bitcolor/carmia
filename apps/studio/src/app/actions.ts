"use server";

import { atLeast, folderAccess } from "@/lib/access";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit, clientIp } from "@/lib/audit";
import { loginThrottle as throttle } from "@/lib/login-throttle";
import { TOO_MANY_WRONG, wrongPassword } from "@/lib/confirm-password";
import { endSession, switchOrg, hashPassword, ownerOrThrow, pickOrg, requireUser, revokeSessions, sessionUser, startSession, verifyPassword } from "@/lib/auth";
import { createCourse } from "@/lib/courses";
import { prisma, rootPrisma } from "@/lib/db";
import { accountIsOnlyHere, addMembership, memberOf, ONLY_HERE, otherOwners, setRole } from "@/lib/members";
import { withOrg } from "@/lib/org-context";
import { TEMPLATES, type TemplateId } from "@/lib/templates";
import { orgSettings, orgSettingsFor, preSignInSettings } from "@/lib/org";
import { passwordAllowed } from "@/lib/sso";
import { safeNext } from "@/lib/safe-next";
import { finishSignIn } from "@/lib/sign-in";
import { beginChallenge, hasTwoFactor, resetTwoFactor } from "@/lib/two-factor";
import { startingCourse } from "@/lib/format-presets";
import { isRole, type Role } from "@/lib/access-rules";

export type FormState = { error?: string } | undefined;

export async function setupAction(_: FormState, form: FormData): Promise<FormState> {
  // First-run only: the first account becomes the owner.
  if ((await rootPrisma.user.count()) > 0) return { error: "Setup is already complete. Sign in instead." };
  // On a public server, only someone holding SETUP_TOKEN (from the server's .env) can claim ownership.
  const required = process.env.SETUP_TOKEN;
  if (required && form.get("token") !== required) return { error: "This setup link is invalid. Use the link with the setup token." };
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!name || !email.includes("@")) return { error: "Enter your name and a valid email." };
  if (password.length < 10) return { error: "Use a password of at least 10 characters." };
  if (form.has("confirm") && form.get("confirm") !== password) return { error: "The passwords don't match." };
  const user = await rootPrisma.user.create({ data: { name, email, passwordHash: await hashPassword(password) } });
  // The first account owns the install's organization (created by the migration).
  const org = await rootPrisma.organization.findFirst({ orderBy: { createdAt: "asc" } });
  if (!org) return { error: "This install has no organization. Run the database migrations, then try again." };
  await rootPrisma.membership.create({ data: { orgId: org.id, userId: user.id, role: "OWNER" } });
  await startSession(user.id, { orgId: org.id });
  await withOrg(org.id, () => audit(user, "member.added", { type: "user", id: user.id, label: email }, { role: "OWNER", setup: true }));
  // Then the first-run setup: organization, email, team, and a first course.
  redirect("/welcome");
}

const g = globalThis as typeof globalThis & { __cfDummyHash?: string };
const dummyHash = async () => (g.__cfDummyHash ??= await hashPassword("not-a-real-password"));

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 320);
  const password = String(form.get("password") ?? "");
  const user = await rootPrisma.user.findUnique({ where: { email }, include: { memberships: { where: { org: { status: "ACTIVE" } }, select: { orgId: true, role: true, disabledAt: true } } } });
  // Lockout follows the person's organizations (the strictest one); unknown emails get the install's default.
  const limit = await lockoutLimit(user?.memberships.map((m) => m.orgId) ?? []);
  const ip = await clientIp();
  const attempt = throttle.attempt(email, ip, limit);
  if (attempt === "ip") return { error: "Too many failed sign-ins from your network. Wait 15 minutes and try again." };
  if (attempt === "email") return { error: "Too many attempts. Wait 15 minutes, or ask an owner to reset your password." };
  // Unknown emails still cost a password check, so response time doesn't reveal who has an account.
  const valid = await verifyPassword(password, user?.passwordHash ?? (await dummyHash()));
  if (!user || !valid) {
    const action = limit > 0 && attempt.failures >= limit ? "auth.locked" : "auth.sign-in-failed";
    const target = { type: "user", id: user?.id, label: email };
    // Recorded in each organization the person belongs to (their owners see it), else where audit() decides.
    const orgs = user?.memberships.map((m) => m.orgId) ?? [];
    if (orgs.length) for (const o of orgs) await withOrg(o, () => audit({ id: user!.id, name: user!.name }, action, target));
    else await audit(user ? { id: user.id, name: user.name } : null, action, target);
    return { error: "Email or password is incorrect." };
  }
  attempt.right();
  if (user.disabledAt) return { error: "This account is suspended. Ask an owner of this Carmia to reactivate it." };
  if (!(await pickOrg(user.id))) {
    // Suspended everywhere they belong, removed, or every organization signs people in with SSO only.
    const open = user.memberships.filter((m) => !m.disabledAt);
    if (!open.length && user.memberships.length) return { error: "This account is suspended. Ask an owner of your organization to reactivate it." };
    for (const m of open) if (!passwordAllowed(await orgSettingsFor(m.orgId), m.role)) return { error: "Your organization uses single sign-on. Use its sign-in button instead." };
    return { error: "Your account isn't part of an active organization. Ask an owner to add you." };
  }
  // Only same-site relative paths (prevents open redirects).
  const next = safeNext(String(form.get("next") ?? "/"));
  // With two-factor on, a right password starts no session and clears no failures: that waits for the second step.
  if (await hasTwoFactor(user.id)) {
    await beginChallenge(user.id, next);
    redirect("/login/verify");
  }
  return finishSignIn(user, next);
}

/** Failed attempts before an email is locked for 15 minutes: the strictest of these organizations (0 = off). */
async function lockoutLimit(orgIds: string[]): Promise<number> {
  if (!orgIds.length) return (await preSignInSettings())?.lockoutAttempts ?? 10;
  const limits = await Promise.all(orgIds.map(async (o) => (await orgSettingsFor(o)).lockoutAttempts));
  const on = limits.filter((n) => n > 0);
  return on.length ? Math.min(...on) : 0;
}

export async function logoutAction() {
  const u = (await sessionUser())?.user;
  if (u) await audit(u, "auth.sign-out", { type: "user", id: u.id, label: u.email });
  await endSession();
  redirect("/login");
}

/** Switch this browser to another of your organizations (the account menu's switcher). */
export async function switchOrgAction(form: FormData) {
  const user = await requireUser();
  const orgId = String(form.get("orgId") ?? "");
  if (orgId && orgId !== user.orgId && (await switchOrg(user, orgId))) redirect("/");
}

export async function createCourseAction(form: FormData) {
  const user = await requireUser();
  if (user.role === "VIEWER") throw new Error("Viewers can't create courses");
  const template = (String(form.get("template") ?? "blank") as TemplateId) in TEMPLATES ? (String(form.get("template")) as TemplateId) : "blank";
  const title = String(form.get("title") ?? "").trim() || "Untitled course";
  // New content starts from the format's preset, then the organization's default brand kit.
  const input = await startingCourse(TEMPLATES[template].build(title));
  // Created inside the folder being browsed, when the person may add to it.
  const folderId = String(form.get("folderId") ?? "") || null;
  const id = await createCourse(user.id, input, { folderId: folderId && atLeast(await folderAccess(user, folderId), "edit") ? folderId : null });
  await audit(user, "course.created", { type: "course", id, label: title });
  redirect(`/courses/${id}`);
}

/* ------------------------------------------------------------------ members */


const requireOwnerAction = () => ownerOrThrow("Only owners can manage members.");
const temporaryPassword = async () => (await import("node:crypto")).randomBytes(12).toString("base64url");

export type MemberState = { error?: string; created?: { name: string; email: string; password: string }; joined?: { name: string; email: string } } | undefined;

/** Owner adds a member; a one-time password is generated and shown once (they choose their own at first sign-in). */
export async function addMemberAction(_: MemberState, form: FormData): Promise<MemberState> {
  const me = await requireOwnerAction();
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const role = String(form.get("role") ?? "EDITOR") as Role;
  if (!name || !email.includes("@")) return { error: "Enter a name and a valid email." };
  if (!isRole(role)) return { error: "Choose a role." };
  const existing = await rootPrisma.user.findUnique({ where: { email } });
  if (existing) {
    // One account, many organizations: someone who already has a Carmia account joins with it.
    if (await memberOf(existing.id)) return { error: "Someone with that email is already a member." };
    await addMembership(existing.id, role);
    await audit(me, "member.added", { type: "user", id: existing.id, label: email }, { role, existingAccount: true });
    revalidatePath("/admin/members");
    return { joined: { name: existing.name, email } };
  }
  const password = await temporaryPassword();
  const user = await prisma.user.create({ data: { name, email, passwordHash: await hashPassword(password), mustChangePassword: true } });
  await addMembership(user.id, role);
  await audit(me, "member.added", { type: "user", id: user.id, label: email }, { role });
  revalidatePath("/admin/members");
  return { created: { name, email, password } };
}

export async function changeRoleAction(form: FormData) {
  const me = await requireOwnerAction();
  const id = String(form.get("id"));
  const role = String(form.get("role")) as Role;
  if (!isRole(role)) return;
  const target = await memberOf(id);
  if (!target || target.role === role) return;
  if (target.role === "OWNER" && (await otherOwners(id)) === 0) return; // keep at least one active owner
  await setRole(id, role);
  await audit(me, "member.role-changed", { type: "user", id, label: target.email }, { from: target.role, to: role });
  revalidatePath("/admin/members");
}

export async function updateMemberAction(form: FormData) {
  const me = await requireOwnerAction();
  const id = String(form.get("id"));
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!name || !email.includes("@")) return;
  if (!(await memberOf(id)) || !(await accountIsOnlyHere(id))) return;
  const clash = await rootPrisma.user.findUnique({ where: { email } });
  if (clash && clash.id !== id) return;
  const before = await prisma.user.update({ where: { id }, data: { name, email } });
  await audit(me, "member.updated", { type: "user", id, label: before.email });
  revalidatePath("/admin/members");
}

/** Suspend: can't sign in; sessions end and AI tokens stop working. Courses stay put. */
export async function suspendMemberAction(form: FormData) {
  const me = await requireOwnerAction();
  const id = String(form.get("id"));
  if (id === me.id) return;
  const target = await memberOf(id);
  if (!target || target.memberDisabledAt) return;
  if (target.role === "OWNER" && (await otherOwners(id)) === 0) return;
  // Suspended in this organization: they can't enter it and their tokens for it stop working. If it's their
  // only organization, their sessions end too.
  await prisma.membership.updateMany({ where: { userId: id }, data: { disabledAt: new Date() } });
  if (await accountIsOnlyHere(id)) await revokeSessions(id);
  await audit(me, "member.suspended", { type: "user", id, label: target.email });
  revalidatePath("/admin/members");
}

export async function reactivateMemberAction(form: FormData) {
  const me = await requireOwnerAction();
  const id = String(form.get("id"));
  const target = await memberOf(id);
  if (!target) return;
  await prisma.membership.updateMany({ where: { userId: id }, data: { disabledAt: null } });
  await audit(me, "member.reactivated", { type: "user", id, label: target.email });
  revalidatePath("/admin/members");
}

export type ResetState = { error?: string; password?: string; email?: string } | undefined;

/** A new one-time password (shown once); the member must change it at sign-in. Their sessions end. */
export async function resetPasswordAction(_: ResetState, form: FormData): Promise<ResetState> {
  const me = await requireOwnerAction();
  const id = String(form.get("id"));
  if (id === me.id) return { error: "Change your own password on your account page." };
  if (!(await memberOf(id))) return { error: "No such member." };
  if (!(await accountIsOnlyHere(id))) return { error: ONLY_HERE };
  const password = await temporaryPassword();
  const target = await prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true } });
  await revokeSessions(id);
  await audit(me, "member.password-reset", { type: "user", id, label: target.email });
  return { password, email: target.email };
}

/** For someone who lost their phone and their recovery codes: they sign in with the password alone, once more. */
export async function resetTwoFactorAction(_: ResetState, form: FormData): Promise<ResetState> {
  const me = await requireOwnerAction();
  const id = String(form.get("id"));
  if (id === me.id) return { error: "Change your own two-factor sign-in on your account page." };
  if (!(await memberOf(id))) return { error: "No such member." };
  if (!(await accountIsOnlyHere(id))) return { error: ONLY_HERE };
  const email = await resetTwoFactor(id, me.name);
  await audit(me, "member.two-factor-reset", { type: "user", id, label: email });
  revalidatePath("/admin/members");
  return { email };
}

export async function signOutMemberAction(form: FormData) {
  const me = await requireOwnerAction();
  const id = String(form.get("id"));
  const target = await prisma.user.findUniqueOrThrow({ where: { id } });
  if (id !== me.id && !(await accountIsOnlyHere(id))) return;
  await revokeSessions(id, id === me.id ? me.sessionId : undefined);
  await audit(me, "auth.sessions-revoked", { type: "user", id, label: target.email });
  revalidatePath("/admin/members");
}

/** Remove a member; their courses, uploads, kits and templates move to the chosen member (default: you). */
export async function removeMemberAction(form: FormData) {
  const me = await requireOwnerAction();
  const id = String(form.get("id"));
  if (id === me.id) return; // owners can't remove themselves
  const to = String(form.get("transferTo") || me.id);
  const target = await memberOf(id);
  if (!target || to === id || !(await memberOf(to))) return;
  if (target.role === "OWNER" && (await otherOwners(id)) === 0) return;
  // Their account goes too only if this was their only organization.
  const onlyHere = await accountIsOnlyHere(id);
  const moved = await prisma.course.count({ where: { ownerId: id } });
  await prisma.$transaction([
    prisma.course.updateMany({ where: { ownerId: id }, data: { ownerId: to } }),
    prisma.asset.updateMany({ where: { uploaderId: id }, data: { uploaderId: to } }),
    prisma.brandKit.updateMany({ where: { createdById: id }, data: { createdById: to } }),
    prisma.fontFamily.updateMany({ where: { createdById: id }, data: { createdById: to } }),
    prisma.blockTemplate.updateMany({ where: { createdById: id }, data: { createdById: to } }),
    prisma.libraryBank.updateMany({ where: { createdById: id }, data: { createdById: to } }),
    prisma.reviewLink.updateMany({ where: { createdById: id }, data: { createdById: to } }),
    prisma.folderMember.deleteMany({ where: { userId: id } }),
    prisma.courseShare.deleteMany({ where: { userId: id } }),
    prisma.shortcut.deleteMany({ where: { userId: id } }),
    prisma.apiToken.deleteMany({ where: { userId: id } }),
    prisma.membership.deleteMany({ where: { userId: id } }),
  ]);
  if (onlyHere) await rootPrisma.user.delete({ where: { id } });
  await audit(me, "member.removed", { type: "user", id, label: target.email }, { coursesMovedTo: to, courses: moved });
  revalidatePath("/admin/members");
}

export async function changePasswordAction(_: FormState, form: FormData): Promise<FormState & { ok?: boolean }> {
  const user = await requireUser({ choosingPassword: true });
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  const min = Math.max(8, (await orgSettings()).minPasswordLength);
  const wrong = await wrongPassword(user.id, current, row.passwordHash);
  if (wrong) return { error: wrong === "wait" ? TOO_MANY_WRONG : "Your current password is incorrect." };
  if (next.length < min) return { error: `Use a new password of at least ${min} characters.` };
  if (next === current) return { error: "Choose a password different from the current one." };
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next), mustChangePassword: false } });
  // A new password signs out every other browser.
  await revokeSessions(user.id, user.sessionId);
  await audit(user, "auth.password-changed", { type: "user", id: user.id, label: user.email });
  return { ok: true };
}

/* ------------------------------------------------------------ AI connections */

export type TokenState = { error?: string; token?: string; name?: string } | undefined;

export async function createTokenAction(_: TokenState, form: FormData): Promise<TokenState> {
  const user = await requireUser();
  const name = String(form.get("name") ?? "").trim() || "Claude Code";
  const { issueToken } = await import("@/lib/tokens");
  const token = await issueToken({ userId: user.id, name, kind: "PERSONAL" });
  await audit(user, "token.created", { type: "token", label: name });
  revalidatePath("/settings/connections");
  return { token, name };
}

export async function revokeTokenAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id"));
  const row = await prisma.apiToken.findUnique({ where: { id } });
  if (!row || (row.userId !== user.id && user.role !== "OWNER")) return;
  // Revoking an OAuth connection also revokes its refresh tokens.
  if (row.clientId) await prisma.apiToken.deleteMany({ where: { userId: row.userId, clientId: row.clientId } });
  else await prisma.apiToken.delete({ where: { id } });
  await audit(user, "token.revoked", { type: "token", id, label: row.name }, row.userId !== user.id ? { owner: row.userId } : undefined);
  revalidatePath("/settings/connections");
  revalidatePath("/admin/ai");
}
