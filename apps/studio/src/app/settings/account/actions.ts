"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireUser, revokeSessions } from "@/lib/auth";
import { TOO_MANY_WRONG, wrongPassword } from "@/lib/confirm-password";
import { prisma, rootPrisma } from "@/lib/db";
import { LIMITED_ACCOUNT, accountLimitedTo } from "@/lib/members";
import { KIND_IDS } from "@/lib/notification-kinds";
import { readPreferences } from "@/lib/preferences";

export type ProfileState = { error?: string; ok?: boolean } | undefined;

/** Name can change freely; a new sign-in email needs the current password. */
export async function updateProfileAction(_: ProfileState, form: FormData): Promise<ProfileState> {
  const user = await requireUser();
  if (await accountLimitedTo(user)) return { error: LIMITED_ACCOUNT };
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!name) return { error: "Enter your name." };
  if (!email.includes("@")) return { error: "Enter a valid email." };
  if (email !== user.email) {
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const wrong = await wrongPassword(user.id, String(form.get("password") ?? ""), row.passwordHash);
    if (wrong) return { error: wrong === "wait" ? TOO_MANY_WRONG : "Enter your current password to change your email." };
    if (await rootPrisma.user.findUnique({ where: { email } })) return { error: "Another account already uses that email." };
  }
  await prisma.user.update({ where: { id: user.id }, data: { name, email } });
  await audit({ id: user.id, name }, "account.updated", { type: "user", id: user.id, label: email }, email !== user.email ? { emailChangedFrom: user.email } : undefined);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function revokeSessionAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id"));
  if (id === user.sessionId) return;
  const only = await accountLimitedTo(user);
  await prisma.session.updateMany({ where: { id, userId: user.id, revokedAt: null, ...(only && { ssoOrgId: only }) }, data: { revokedAt: new Date() } });
  revalidatePath("/settings/account");
}

export async function signOutOtherSessionsAction() {
  const user = await requireUser();
  const only = await accountLimitedTo(user);
  if (only) await prisma.session.updateMany({ where: { userId: user.id, ssoOrgId: only, revokedAt: null, id: { not: user.sessionId } }, data: { revokedAt: new Date() } });
  else await revokeSessions(user.id, user.sessionId);
  await audit(user, "auth.sessions-revoked", { type: "user", id: user.id, label: user.email }, { own: true });
  revalidatePath("/settings/account");
}

export async function savePreferencesAction(_: ProfileState, form: FormData): Promise<ProfileState> {
  const user = await requireUser();
  const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { preferences: true } });
  const prefs = readPreferences({ ...readPreferences(row.preferences), reduceMotion: form.get("reduceMotion"), shortcutHints: form.get("shortcutHints") === "on", openSettingsOnSelect: form.get("openSettingsOnSelect") === "on" });
  await prisma.user.update({ where: { id: user.id }, data: { preferences: prefs as object } });
  return { ok: true };
}

/** Which notification kinds to email (every kind still shows in the app). */
export async function saveNotificationPrefsAction(_: ProfileState, form: FormData): Promise<ProfileState> {
  const user = await requireUser();
  if (await accountLimitedTo(user)) return { error: LIMITED_ACCOUNT };
  const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { preferences: true } });
  const prefs = readPreferences({ ...readPreferences(row.preferences), emailOff: KIND_IDS.filter((k) => form.get(`email-${k}`) !== "on") });
  await prisma.user.update({ where: { id: user.id }, data: { preferences: prefs as object } });
  return { ok: true };
}
