import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { open } from "./capture";
import { prisma } from "./db";
import { activeOrgId } from "./org-context";
import { activeMemberWhere } from "./members";
import { publicUrl, safePostJson } from "./net";
import { readPreferences } from "./preferences";
import { NOTIFICATION_KINDS, type NotificationKind } from "./notification-kinds";
import { PUBLIC_URL } from "./public-url";

/**
 * Notifications: every event is stored in the app (sidebar Notifications), emailed to each person
 * who hasn't turned that kind off (when the server has SMTP_URL and MAIL_FROM), and posted once to
 * the organization's Slack channel when an owner has chosen that kind for Slack.
 */

export { NOTIFICATION_KINDS, type NotificationKind };

export type Notice = { kind: NotificationKind; title: string; body?: string; href?: string };

/** SMTP_URL (smtp://user:pass@host:587, smtps://… for TLS) and MAIL_FROM come from the server environment. */
export function emailConfigured(): { ok: boolean; from?: string } {
  return { ok: !!(process.env.SMTP_URL && process.env.MAIL_FROM), from: process.env.MAIL_FROM };
}

const g = globalThis as { __cfMail?: Transporter };
/** The SMTP transport (only when emailConfigured()). Shared with review invites. */
export function mailer(): Transporter {
  return (g.__cfMail ??= nodemailer.createTransport(process.env.SMTP_URL!));
}

const absolute = (href?: string) => (href ? (/^https?:/.test(href) ? href : `${PUBLIC_URL}${href}`) : PUBLIC_URL);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** `action` is the button's label; `footer` replaces the line about notification settings (for invites). */
export async function sendEmail(to: string, n: Omit<Notice, "kind">, orgName: string, opts: { action?: string; footer?: string } = {}) {
  const link = absolute(n.href);
  const footer = opts.footer ?? "Choose which emails you get in Account settings → Notifications.";
  await mailer().sendMail({
    from: process.env.MAIL_FROM,
    to,
    subject: n.title,
    text: `${n.body ? `${n.body}\n\n` : ""}${opts.action ?? "Open it"}: ${link}\n\n— ${orgName} (Carmia). ${footer}`,
    html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1d22;max-width:560px">
<p style="font-size:17px;font-weight:600;margin:0 0 8px">${esc(n.title)}</p>
${n.body ? `<p style="margin:0 0 16px">${esc(n.body)}</p>` : ""}
<p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;background:#1a7a72;color:#fff;text-decoration:none;padding:9px 16px;border-radius:8px;font-weight:600">${esc(opts.action ?? "Open in Carmia")}</a></p>
<p style="font-size:12.5px;color:#5c5f6a;margin:0">${esc(orgName)} · ${esc(footer)}</p></div>`,
  });
}

/** Check a Slack incoming-webhook address (https, public; private only with ALLOW_PRIVATE_WEBHOOKS=1 for testing). */
export async function vetWebhook(url: string): Promise<URL> {
  if (process.env.ALLOW_PRIVATE_WEBHOOKS === "1") {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Use an https address.");
    return u;
  }
  const u = await publicUrl(url);
  if (u.protocol !== "https:") throw new Error("Use the https address Slack gives you.");
  return u;
}

export async function postSlack(webhook: string, n: Omit<Notice, "kind">) {
  const url = await vetWebhook(webhook);
  const link = absolute(n.href);
  const payload = {
    text: `${n.title}${n.body ? `\n${n.body}` : ""}\n${link}`,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text: `*${n.title.replace(/[*_~<>]/g, "")}*${n.body ? `\n${n.body.replace(/[<>]/g, "")}` : ""}` } },
      { type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: "Open in Carmia" }, url: link }] },
    ],
  };
  // Pinned to the vetted public address (no DNS rebinding); private addresses only in test mode.
  const status =
    process.env.ALLOW_PRIVATE_WEBHOOKS === "1"
      ? (await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/json" }, body: JSON.stringify(payload) })).status
      : (await safePostJson(url.href, payload)).status;
  if (status < 200 || status >= 300) throw new Error(`Slack answered ${status}${status === 404 || status === 403 ? ": the webhook may have been removed" : ""}.`);
}

/** Store a notification for each person, then email them and post to Slack in the background. */
export async function notify(userIds: Iterable<string>, n: Notice) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  const title = n.title.slice(0, 200);
  const body = (n.body ?? "").slice(0, 1000);
  await prisma.notification.createMany({ data: ids.map((userId) => ({ userId, kind: n.kind, title, body, href: n.href })) });
  void deliver(ids, { ...n, title, body }).catch((e) => console.error("[notify] delivery failed:", e instanceof Error ? e.message : e));
}

async function deliver(ids: string[], n: Notice) {
  const org = await prisma.orgSettings.findUnique({ where: { id: await activeOrgId() } });
  const jobs: Promise<unknown>[] = [];
  if (org?.emailNotifications !== false && emailConfigured().ok) {
    const people = await prisma.user.findMany({ where: { id: { in: ids }, ...(await activeMemberWhere()) }, select: { email: true, preferences: true } });
    for (const p of people) if (!readPreferences(p.preferences).emailOff.includes(n.kind)) jobs.push(sendEmail(p.email, n, org?.name ?? "Carmia").catch((e) => console.error(`[notify] email to ${p.email} failed:`, e instanceof Error ? e.message : e)));
  }
  const hook = org?.slackEvents.includes(n.kind) ? open<string>(org.slackWebhook) : null;
  if (hook) jobs.push(postSlack(hook, n).catch((e) => console.error("[notify] Slack failed:", e instanceof Error ? e.message : e)));
  await Promise.all(jobs);
}

/** Active organization owners (they hear about organization-wide events). */
export async function ownerIds() {
  return (await prisma.membership.findMany({ where: { role: "OWNER", disabledAt: null, user: { disabledAt: null } }, select: { userId: true } })).map((m) => m.userId);
}
