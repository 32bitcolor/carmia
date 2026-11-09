"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { open, seal } from "@/lib/capture";
import { KIND_IDS } from "@/lib/notification-kinds";
import { emailConfigured, postSlack, sendEmail, vetWebhook } from "@/lib/notify";
import { orgSettings, updateOrgSettings } from "@/lib/org";
import { isTimeZone } from "@/lib/schedule";
import { fetchMembers, parseConnectionKey, syncTavoro } from "@/lib/tavoro";

async function owner() {
  const u = await requireUser();
  if (u.role !== "OWNER") throw new Error("Only owners can do that.");
  return u;
}

export async function transferCourseAction(form: FormData) {
  const me = await owner();
  const id = String(form.get("id"));
  const to = String(form.get("to"));
  const [course, target] = await Promise.all([prisma.course.findUnique({ where: { id } }), prisma.user.findUnique({ where: { id: to } })]);
  if (!course || !target || course.ownerId === to) return;
  await prisma.course.update({ where: { id }, data: { ownerId: to } });
  await audit(me, "course.transferred", { type: "course", id, label: course.title }, { to: target.email });
  revalidatePath("/admin/courses");
}

export async function adminDeleteCourseAction(form: FormData) {
  const me = await owner();
  const id = String(form.get("id"));
  const course = await prisma.course.findUnique({ where: { id } });
  if (!course || String(form.get("confirm") ?? "").trim() !== course.title.trim()) return;
  await prisma.course.delete({ where: { id } });
  await audit(me, "course.deleted", { type: "course", id, label: course.title });
  revalidatePath("/admin/courses");
}

export type SettingsState = { error?: string; ok?: boolean } | undefined;
const int = (form: FormData, k: string, min: number, max: number, fallback: number) => {
  const n = Number(form.get(k));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

/** One form per section; only that section's fields are sent. */
export async function saveSettingsAction(_: SettingsState, form: FormData): Promise<SettingsState> {
  const me = await owner();
  const section = String(form.get("section"));
  let patch: Parameters<typeof updateOrgSettings>[0];
  if (section === "organization") {
    const name = String(form.get("name") ?? "").trim().slice(0, 80);
    if (!name) return { error: "Give the organisation a name." };
    const timezone = String(form.get("timezone") ?? "UTC").trim() || "UTC";
    if (!isTimeZone(timezone)) return { error: "Choose a time zone from the list, like America/Chicago." };
    patch = { name, logoSrc: String(form.get("logoSrc") ?? "").trim() || null, timezone };
  } else if (section === "security") {
    patch = {
      minPasswordLength: int(form, "minPasswordLength", 8, 64, 10),
      sessionDays: int(form, "sessionDays", 1, 90, 30),
      idleTimeoutHours: int(form, "idleTimeoutHours", 0, 720, 0),
      lockoutAttempts: int(form, "lockoutAttempts", 0, 50, 10),
    };
  } else if (section === "review") {
    patch = { reviewLinksEnabled: form.get("reviewLinksEnabled") === "on", reviewLinkRequirePassword: form.get("reviewLinkRequirePassword") === "on", reviewLinkMaxDays: int(form, "reviewLinkMaxDays", 0, 365, 0) };
  } else if (section === "sharing") {
    patch = { defaultVisibility: form.get("newCoursesPrivate") === "on" ? "PRIVATE" : "ORG" };
  } else if (section === "ai") {
    patch = { aiEnabled: form.get("aiEnabled") === "on", aiViewerAccess: form.get("aiViewerAccess") === "on" };
  } else if (section === "images") {
    patch = { staleAfterDays: int(form, "staleAfterDays", 7, 1095, 90) };
  } else if (section === "notifications") {
    const hook = String(form.get("slackWebhook") ?? "").trim();
    patch = { emailNotifications: form.get("emailNotifications") === "on", slackEvents: KIND_IDS.filter((k) => form.get(`slack-${k}`) === "on") };
    if (hook === "-") patch.slackWebhook = null;
    else if (hook) {
      try {
        await vetWebhook(hook);
      } catch (e) {
        return { error: `Slack webhook: ${e instanceof Error ? e.message : "not a valid address"}` };
      }
      patch.slackWebhook = seal(hook);
    }
  } else if (section === "tavoro") {
    const raw = String(form.get("tavoroKey") ?? "").trim();
    const role = form.get("tavoroNewRole") === "VIEWER" ? "VIEWER" : "EDITOR";
    patch = { tavoroOnly: form.get("tavoroOnly") === "on", tavoroCreateUsers: form.get("tavoroCreateUsers") === "on", tavoroRoles: form.get("tavoroRoles") === "on", tavoroNewRole: role };
    if (raw === "-") Object.assign(patch, { tavoroUrl: null, tavoroClientId: null, tavoroSecret: null, tavoroWorkspace: null, tavoroOnly: false, tavoroSyncedAt: null, tavoroSyncError: null });
    else if (raw) {
      const k = parseConnectionKey(raw);
      if (!k) return { error: "That isn't a Tavoro connection key. Copy the whole key, starting with tavoro-connect:." };
      try {
        const list = await fetchMembers({ url: k.tavoro, clientId: k.clientId, secret: k.secret });
        Object.assign(patch, { tavoroUrl: k.tavoro, tavoroClientId: k.clientId, tavoroSecret: seal(k.secret), tavoroWorkspace: list.workspace.name, tavoroSyncError: null });
      } catch (e) {
        return { error: `Couldn't connect to Tavoro at ${k.tavoro}: ${e instanceof Error ? e.message : "no answer"}` };
      }
    } else if (!(await orgSettings()).tavoroUrl) {
      if (patch.tavoroOnly) return { error: "Paste a connection key first." };
    }
  } else return { error: "Unknown section." };
  await updateOrgSettings(patch);
  // Never put the webhook (a secret) in the audit log.
  const { slackWebhook, tavoroSecret, ...logged } = patch as Record<string, unknown>;
  await audit(me, "settings.changed", { type: "settings", label: section }, { ...logged, ...(slackWebhook !== undefined && { slackWebhook: slackWebhook ? "changed" : "removed" }), ...(tavoroSecret !== undefined && { tavoroSecret: tavoroSecret ? "changed" : "removed" }) });
  // Apply a new connection or role policy straight away rather than at the next sync.
  if (section === "tavoro" && (patch.tavoroUrl || (await orgSettings()).tavoroUrl)) await syncTavoro(true).catch(() => {});
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Send a test notification to the owner's own email, or to the Slack channel. */
export async function testNotificationAction(channel: "email" | "slack"): Promise<{ ok: boolean; message: string }> {
  const me = await owner();
  const org = await orgSettings();
  const n = { title: "CourseForge test notification", body: `${me.name} sent this from Admin → Settings → Notifications. Notifications are working.`, href: "/notifications" };
  try {
    if (channel === "email") {
      if (!emailConfigured().ok) return { ok: false, message: "Email isn't set up: add SMTP_URL and MAIL_FROM to the server's environment." };
      await sendEmail(me.email, n, org.name);
      return { ok: true, message: `Sent to ${me.email}.` };
    }
    const hook = open<string>(org.slackWebhook);
    if (!hook) return { ok: false, message: "Save a Slack webhook address first." };
    await postSlack(hook, n);
    return { ok: true, message: "Posted to Slack." };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "That didn't work." };
  }
}
