"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { endSession, hashPassword, requireUser, startSession, verifyPassword } from "@/lib/auth";
import { defaultKit, kitStart } from "@/lib/brand-kits";
import { createCourse } from "@/lib/courses";
import { prisma } from "@/lib/db";
import { TEMPLATES, type TemplateId } from "@/lib/templates";

export type FormState = { error?: string } | undefined;

export async function setupAction(_: FormState, form: FormData): Promise<FormState> {
  // First-run only: the first account becomes the owner.
  if ((await prisma.user.count()) > 0) return { error: "Setup is already complete. Sign in instead." };
  // On a public server, only someone holding SETUP_TOKEN (from the server's .env) can claim ownership.
  const required = process.env.SETUP_TOKEN;
  if (required && form.get("token") !== required) return { error: "This setup link is invalid. Use the link with the setup token." };
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!name || !email.includes("@")) return { error: "Enter your name and a valid email." };
  if (password.length < 10) return { error: "Use a password of at least 10 characters." };
  const user = await prisma.user.create({ data: { name, email, passwordHash: await hashPassword(password), role: "OWNER" } });
  await startSession(user.id);
  redirect("/");
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) return { error: "Email or password is incorrect." };
  await startSession(user.id);
  // Only same-site relative paths (prevents open redirects).
  const next = String(form.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}

export async function createCourseAction(form: FormData) {
  const user = await requireUser();
  if (user.role === "VIEWER") throw new Error("Viewers can't create courses");
  const template = (String(form.get("template") ?? "blank") as TemplateId) in TEMPLATES ? (String(form.get("template")) as TemplateId) : "blank";
  const title = String(form.get("title") ?? "").trim() || "Untitled course";
  const input = TEMPLATES[template].build(title);
  // New courses start in the organisation's default brand kit, if there is one.
  const kit = await defaultKit();
  if (kit) {
    const start = kitStart(kit);
    input.theme = start.theme;
    if (start.logo) input.cover = { ...input.cover, logo: start.logo } as typeof input.cover;
  }
  const id = await createCourse(user.id, input);
  redirect(`/courses/${id}`);
}

export async function deleteCourseAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id"));
  const course = await prisma.course.findUnique({ where: { id } });
  if (!course) return;
  if (user.role !== "OWNER" && course.ownerId !== user.id) throw new Error("Not allowed");
  await prisma.course.delete({ where: { id } });
  redirect("/");
}

/* ------------------------------------------------------------------ members */

const ROLES = ["OWNER", "EDITOR", "VIEWER"] as const;
type RoleName = (typeof ROLES)[number];

async function requireOwner() {
  const user = await requireUser();
  if (user.role !== "OWNER") throw new Error("Only owners can manage members.");
  return user;
}

export type MemberState = { error?: string; created?: { name: string; email: string; password: string } } | undefined;

/** Owner adds a member; a one-time password is generated and shown once. */
export async function addMemberAction(_: MemberState, form: FormData): Promise<MemberState> {
  await requireOwner();
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const role = String(form.get("role") ?? "EDITOR") as RoleName;
  if (!name || !email.includes("@")) return { error: "Enter a name and a valid email." };
  if (!ROLES.includes(role)) return { error: "Choose a role." };
  if (await prisma.user.findUnique({ where: { email } })) return { error: "Someone with that email is already a member." };
  const password = (await import("node:crypto")).randomBytes(12).toString("base64url");
  await prisma.user.create({ data: { name, email, role, passwordHash: await hashPassword(password) } });
  revalidatePath("/settings/members");
  return { created: { name, email, password } };
}

export async function changeRoleAction(form: FormData) {
  const me = await requireOwner();
  const id = String(form.get("id"));
  const role = String(form.get("role")) as RoleName;
  if (!ROLES.includes(role)) return;
  if (id === me.id && role !== "OWNER" && (await prisma.user.count({ where: { role: "OWNER" } })) <= 1) return; // keep at least one owner
  await prisma.user.update({ where: { id }, data: { role } });
  revalidatePath("/settings/members");
}

export async function removeMemberAction(form: FormData) {
  const me = await requireOwner();
  const id = String(form.get("id"));
  if (id === me.id) return; // owners can't remove themselves
  // Their courses and uploads move to the owner removing them.
  await prisma.$transaction([
    prisma.course.updateMany({ where: { ownerId: id }, data: { ownerId: me.id } }),
    prisma.asset.updateMany({ where: { uploaderId: id }, data: { uploaderId: me.id } }),
    prisma.user.delete({ where: { id } }),
  ]);
  revalidatePath("/settings/members");
}

export async function changePasswordAction(_: FormState, form: FormData): Promise<FormState & { ok?: boolean }> {
  const user = await requireUser();
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!(await verifyPassword(current, row.passwordHash))) return { error: "Your current password is incorrect." };
  if (next.length < 10) return { error: "Use a new password of at least 10 characters." };
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } });
  return { ok: true };
}

/* ------------------------------------------------------------ AI connections */

export type TokenState = { error?: string; token?: string; name?: string } | undefined;

export async function createTokenAction(_: TokenState, form: FormData): Promise<TokenState> {
  const user = await requireUser();
  const name = String(form.get("name") ?? "").trim() || "Claude Code";
  const { issueToken } = await import("@/lib/tokens");
  const token = await issueToken({ userId: user.id, name, kind: "PERSONAL" });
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
  revalidatePath("/settings/connections");
}
