"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { setDefaultKit } from "@/lib/brand-kits";
import { emailConfigured, sendEmail } from "@/lib/notify";
import { orgSettings, updateOrgSettings } from "@/lib/org";
import { isTimeZone } from "@/lib/schedule";
import { addSampleCourse, inviteTeam, type Invited, type Invitee } from "@/lib/welcome";

/** First-run setup steps (/welcome). Owners only; every step can be skipped and done later in Admin. */
async function owner() {
  const u = await requireUser();
  if (u.role !== "OWNER") throw new Error("Only an owner can set up the organization.");
  return u;
}

export type Result = { ok: true; message?: string } | { ok: false; error: string };

export async function saveOrganizationAction(input: { name: string; timezone: string; logoSrc: string | null }): Promise<Result> {
  const me = await owner();
  const name = input.name.trim().slice(0, 80);
  if (!name) return { ok: false, error: "Give the organization a name." };
  const timezone = isTimeZone(input.timezone) ? input.timezone : "UTC";
  const logoSrc = input.logoSrc && /^(\/assets\/|https:\/\/)/.test(input.logoSrc) ? input.logoSrc : null;
  await updateOrgSettings({ name, timezone, logoSrc });
  await audit(me, "settings.changed", { type: "settings", label: "organization" }, { name, timezone, logo: !!logoSrc, via: "setup" });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** After a brand kit is imported on the Organization step: new courses start from it. */
export async function setDefaultBrandKitAction(id: string): Promise<Result> {
  const me = await owner();
  await setDefaultKit(me, id);
  await audit(me, "settings.changed", { type: "settings", label: "default brand kit" }, { brandKitId: id, via: "setup" });
  return { ok: true };
}

export async function sendTestEmailAction(): Promise<Result> {
  const me = await owner();
  if (!emailConfigured().ok) return { ok: false, error: "Email isn't set up yet: add SMTP_URL and MAIL_FROM on the server, then check again." };
  try {
    const org = await orgSettings();
    await sendEmail(me.email, { title: "Carmia can send email", body: `This test came from the setup of ${org.name}. Invites, password resets and notifications will arrive like this.`, href: "/" }, org.name, { footer: "Sent from first-run setup." });
    return { ok: true, message: `Sent to ${me.email}. Check your inbox (and spam folder).` };
  } catch (e) {
    return { ok: false, error: `The mail server said: ${e instanceof Error ? e.message : "it didn't work"}. Check SMTP_URL (address, port, user and password) and MAIL_FROM.` };
  }
}

export async function inviteTeamAction(people: Invitee[]): Promise<{ ok: true; invited: Invited[] } | { ok: false; error: string }> {
  const me = await owner();
  const list = people.filter((p) => p.email.trim()).slice(0, 50);
  if (!list.length) return { ok: false, error: "Add at least one email address." };
  if (list.some((p) => !["OWNER", "EDITOR", "VIEWER"].includes(p.role))) return { ok: false, error: "Choose a role for everyone." };
  const org = await orgSettings();
  const invited = await inviteTeam(me, list, org.name);
  for (const i of invited.filter((x) => !x.error)) await audit(me, "member.added", { type: "user", label: i.email }, { role: list.find((p) => p.email.trim().toLowerCase() === i.email)?.role, via: "setup", emailed: i.emailed });
  revalidatePath("/admin/members");
  return { ok: true, invited };
}

export async function addSampleCourseAction(): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const me = await owner();
  try {
    const id = await addSampleCourse(me);
    revalidatePath("/");
    return { ok: true, id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "The sample course couldn't be added." };
  }
}

/** Finish (or skip the rest of) setup: the home page stops offering it. */
export async function finishSetupAction(): Promise<Result> {
  const me = await owner();
  await updateOrgSettings({ setupCompletedAt: new Date() });
  await audit(me, "settings.changed", { type: "settings", label: "first-run setup" }, { completed: true });
  revalidatePath("/", "layout");
  return { ok: true };
}
