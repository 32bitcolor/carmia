import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { hashPassword, type SessionUser } from "./auth";
import { audit } from "./audit";
import { prisma } from "./db";
import { emailConfigured, mailer, notify, ownerIds } from "./notify";
import { decrypt, encrypt } from "./reviews";
import type { TenantStatus } from "@/generated/prisma/client";

/**
 * Hosted sign-up: people ask for a CourseForge of their own, an owner of this install approves it, and the
 * host agent (deploy/tenants/agent.py, on the server) starts a separate install for them at
 * <slug>.<TENANT_DOMAIN>: its own containers, database and uploads. Only on with TENANT_SIGNUP=1.
 */

export const signupEnabled = () => process.env.TENANT_SIGNUP === "1";
export const TENANT_DOMAIN = (process.env.TENANT_DOMAIN ?? "lanternbay.net").replace(/^\.+|\.+$/g, "");
const MAX = Math.max(1, Number(process.env.TENANT_MAX ?? 5) || 5);
const PORT_BASE = Number(process.env.TENANT_PORT_BASE ?? 8101) || 8101;
const PUBLIC_URL = (process.env.PUBLIC_URL ?? "http://localhost:3100").replace(/\/$/, "");
const RESERVED = new Set(
  [
    "www", "mail", "email", "smtp", "imap", "pop", "ftp", "ns1", "ns2", "api", "app", "apps", "admin", "root", "status", "help", "docs", "support", "billing",
    "blog", "cdn", "assets", "static", "collab", "demo", "signup", "login", "auth", "sso", "dev", "test", "staging", "prod", "preview", "courseforge", "tavoro",
    "idstudio", "internal", "localhost", "dashboard", "console", "portal",
    ...(process.env.TENANT_RESERVED ?? "").split(",").map((s) => s.trim().toLowerCase()),
  ].filter(Boolean),
);
/** Statuses that hold a slot (and a port) on the server. */
const LIVE: TenantStatus[] = ["APPROVED", "PROVISIONING", "READY", "FAILED", "REMOVING"];

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const tenantHost = (slug: string) => `${slug}.${TENANT_DOMAIN}`;
export const tenantUrl = (slug: string) => `https://${tenantHost(slug)}`;
export const statusUrl = (token: string) => `${PUBLIC_URL}/signup/status/${token}`;

/** "Acme Learning" → "acme-learning": a suggestion for the subdomain. */
export const suggestSlug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/, "");

/** Why a subdomain can't be used, or null if it's fine (and free). */
export async function slugProblem(slug: string): Promise<string | null> {
  if (!/^[a-z][a-z0-9-]{1,28}[a-z0-9]$/.test(slug) || slug.includes("--")) return "Use 3–30 lowercase letters, numbers and single hyphens, starting with a letter.";
  if (RESERVED.has(slug)) return "That address is reserved. Choose another.";
  const taken = await prisma.tenantRequest.findUnique({ where: { slug }, select: { status: true } });
  if (taken && taken.status !== "REJECTED" && taken.status !== "REMOVED") return "That address is taken. Choose another.";
  return null;
}

const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

async function mail(to: string, subject: string, lines: string[], button?: { label: string; href: string }) {
  if (!emailConfigured().ok) return false;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  await mailer()
    .sendMail({
      from: process.env.MAIL_FROM,
      to,
      subject,
      text: `${lines.join("\n\n")}${button ? `\n\n${button.label}: ${button.href}` : ""}\n\n— CourseForge`,
      html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1d22;max-width:560px">
<p style="font-size:17px;font-weight:600;margin:0 0 8px">${esc(subject)}</p>
${lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join("")}
${button ? `<p style="margin:16px 0 8px"><a href="${esc(button.href)}" style="display:inline-block;background:#1f4fd8;color:#fff;text-decoration:none;padding:9px 16px;border-radius:8px;font-weight:600">${esc(button.label)}</a></p>` : ""}
<p style="font-size:12.5px;color:#5c5f6a;margin:16px 0 0">CourseForge</p></div>`,
    })
    .catch((e) => console.error(`[tenants] email to ${to} failed:`, e instanceof Error ? e.message : e));
  return true;
}

/* ------------------------------------------------------------------ requests (public) */

export type SignupInput = { orgName: string; name: string; email: string; slug: string; password: string; confirm: string; note?: string; website?: string };

/** A new request from the public sign-up page. Returns the status-page token. */
export async function requestTenant(input: SignupInput, ip: string): Promise<{ token: string }> {
  if (!signupEnabled()) throw new Error("Sign-up isn't open on this server.");
  // A form field people can't see: bots fill it in. Pretend it worked.
  if (input.website) return { token: randomBytes(24).toString("base64url") };
  const orgName = input.orgName.trim().slice(0, 80);
  const name = input.name.trim().slice(0, 80);
  const email = input.email.trim().toLowerCase().slice(0, 200);
  const slug = input.slug.trim().toLowerCase();
  const note = input.note?.trim().slice(0, 1000) || null;
  if (!orgName) throw new Error("Enter your organisation's name.");
  if (!name) throw new Error("Enter your name.");
  if (!EMAIL.test(email)) throw new Error("Enter a valid email address.");
  if (input.password.length < 10) throw new Error("Use a password of at least 10 characters.");
  if (input.password.length > 200) throw new Error("Use a password of at most 200 characters.");
  if (input.password !== input.confirm) throw new Error("The passwords don't match.");
  const problem = await slugProblem(slug);
  if (problem) throw new Error(problem);
  // Rate limits: a few requests per address per hour, and per email per day.
  const [byIp, byEmail] = await Promise.all([
    ip ? prisma.tenantRequest.count({ where: { ip, createdAt: { gt: new Date(Date.now() - 3_600_000) } } }) : 0,
    prisma.tenantRequest.count({ where: { email, createdAt: { gt: new Date(Date.now() - 86_400_000) } } }),
  ]);
  if (byIp >= 3 || byEmail >= 3) throw new Error("Too many requests. Try again later.");
  const token = randomBytes(24).toString("base64url");
  // A rejected or removed request frees its address: move the old row aside so the slug can be reused.
  const old = await prisma.tenantRequest.findUnique({ where: { slug }, select: { id: true } });
  if (old) await prisma.tenantRequest.update({ where: { id: old.id }, data: { slug: `${slug}~${old.id}` } });
  const row = await prisma.tenantRequest.create({ data: { slug, orgName, name, email, note, passwordHash: await hashPassword(input.password), statusHash: sha(token), ip } });
  await audit(null, "tenant.requested", { type: "tenant", id: row.id, label: tenantHost(slug) }, { email });
  await notify(await ownerIds(), {
    kind: "tenant-request",
    title: `${orgName} asked for a CourseForge`,
    body: `${name} (${email}) would like ${tenantHost(slug)}.${note ? ` “${note.slice(0, 200)}”` : ""}`,
    href: "/admin/tenants",
  }).catch((e) => console.error("[notify] tenant request:", e instanceof Error ? e.message : e));
  await mail(email, "We've got your CourseForge request", [`Hi ${name}, thanks for asking for a CourseForge for ${orgName} at ${tenantHost(slug)}.`, "We look at every request by hand. You'll get an email when it's approved and ready; you can also check on it any time."], { label: "Check your request", href: statusUrl(token) });
  return { token };
}

/** What the requester sees on their status page. */
export async function requestByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const r = await prisma.tenantRequest.findUnique({ where: { statusHash: sha(token) } });
  if (!r) return null;
  const slug = r.slug.split("~")[0]!;
  return { orgName: r.orgName, name: r.name, email: r.email, host: tenantHost(slug), status: r.status, reason: r.reason, createdAt: r.createdAt, readyAt: r.readyAt, signInUrl: `${tenantUrl(slug)}/login` };
}

/* ------------------------------------------------------------------ owners (admin page) */

export async function listTenants() {
  const rows = await prisma.tenantRequest.findMany({ orderBy: [{ createdAt: "desc" }], take: 200 });
  const order: Record<TenantStatus, number> = { PENDING: 0, FAILED: 1, PROVISIONING: 2, APPROVED: 3, REMOVING: 4, READY: 5, REJECTED: 6, REMOVED: 7 };
  return rows
    .sort((a, b) => order[a.status] - order[b.status] || +b.createdAt - +a.createdAt)
    .map((r) => ({ id: r.id, slug: r.slug.split("~")[0]!, host: tenantHost(r.slug.split("~")[0]!), orgName: r.orgName, name: r.name, email: r.email, note: r.note, status: r.status, error: r.error, reason: r.reason, port: r.port, createdAt: r.createdAt, decidedAt: r.decidedAt, readyAt: r.readyAt }));
}

export async function capacity() {
  return { used: await prisma.tenantRequest.count({ where: { status: { in: LIVE } } }), max: MAX };
}

async function freePort() {
  const used = new Set((await prisma.tenantRequest.findMany({ where: { port: { not: null } }, select: { port: true } })).map((r) => r.port));
  for (let p = PORT_BASE; p < PORT_BASE + 400; p++) if (!used.has(p)) return p;
  throw new Error("No free ports for another install.");
}

async function byId(id: string) {
  const r = await prisma.tenantRequest.findUnique({ where: { id } });
  if (!r) throw new Error("No such request.");
  return r;
}

export async function approveTenant(user: SessionUser, id: string) {
  const r = await byId(id);
  if (r.status !== "PENDING") throw new Error("Only a pending request can be approved.");
  const cap = await capacity();
  if (cap.used >= cap.max) throw new Error(`This server is at its limit of ${cap.max} installs (TENANT_MAX). Remove one, or raise the limit.`);
  // Released ports are reused; a rare clash on the unique index just means trying the next one.
  for (let attempt = 0; ; attempt++) {
    try {
      await prisma.tenantRequest.update({ where: { id, status: "PENDING" }, data: { status: "APPROVED", port: await freePort(), setupTokenEnc: encrypt(randomBytes(24).toString("base64url")), decidedById: user.id, decidedAt: new Date(), error: null } });
      break;
    } catch (e) {
      if (attempt >= 3 || !String(e).includes("Unique constraint")) throw e;
    }
  }
  await audit(user, "tenant.approved", { type: "tenant", id, label: tenantHost(r.slug) });
  await mail(r.email, `Your CourseForge is approved`, [`Hi ${r.name}, your CourseForge for ${r.orgName} is approved and being set up at ${tenantHost(r.slug)}. This usually takes a few minutes; we'll email you when it's ready.`]);
}

export async function rejectTenant(user: SessionUser, id: string, reason?: string) {
  const r = await byId(id);
  if (r.status !== "PENDING") throw new Error("Only a pending request can be declined.");
  const why = reason?.trim().slice(0, 500) || null;
  await prisma.tenantRequest.update({ where: { id }, data: { status: "REJECTED", reason: why, passwordHash: null, decidedById: user.id, decidedAt: new Date() } });
  await audit(user, "tenant.rejected", { type: "tenant", id, label: tenantHost(r.slug) }, { reason: why });
  await mail(r.email, `About your CourseForge request`, [`Hi ${r.name}, we can't set up a CourseForge for ${r.orgName} right now.`, ...(why ? [why] : [])]);
}

/** Try a failed install again. */
export async function retryTenant(user: SessionUser, id: string) {
  const r = await byId(id);
  if (r.status !== "FAILED") throw new Error("Only a failed install can be retried.");
  await prisma.tenantRequest.update({ where: { id }, data: { status: r.error?.startsWith("remove:") ? "REMOVING" : "APPROVED", error: null } });
  await audit(user, "tenant.retried", { type: "tenant", id, label: tenantHost(r.slug) });
}

/** Take an install down for good (the host agent keeps a final database backup). */
export async function removeTenant(user: SessionUser, id: string, confirm: string) {
  const r = await byId(id);
  if (!["READY", "FAILED", "APPROVED"].includes(r.status)) throw new Error("This install can't be removed now.");
  if (confirm.trim().toLowerCase() !== r.slug) throw new Error(`Type ${r.slug} to confirm.`);
  await prisma.tenantRequest.update({ where: { id }, data: { status: "REMOVING", error: null } });
  await audit(user, "tenant.removed", { type: "tenant", id, label: tenantHost(r.slug) });
}

/* ------------------------------------------------------------------ host agent */

/** The host agent authenticates with TENANT_AGENT_SECRET (a separate secret from INTERNAL_SECRET). */
export function agentAuthorised(req: Request) {
  const want = process.env.TENANT_AGENT_SECRET ?? "";
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (want.length < 32 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/** Installs to start or take down. */
export async function agentWork() {
  const rows = await prisma.tenantRequest.findMany({ where: { status: { in: ["APPROVED", "REMOVING"] } }, orderBy: { decidedAt: "asc" }, take: 5 });
  return rows.map((r) => ({
    id: r.id,
    action: r.status === "APPROVED" ? ("provision" as const) : ("remove" as const),
    slug: r.slug,
    host: tenantHost(r.slug),
    port: r.port,
    org_name: r.orgName,
    email: r.email,
    ...(r.status === "APPROVED" && r.setupTokenEnc && { setup_token: decrypt(r.setupTokenEnc) }),
    // The owner account the agent creates in the new install (POST /api/internal/bootstrap-owner there).
    ...(r.status === "APPROVED" && r.passwordHash && { owner: { name: r.name, email: r.email, password_hash: r.passwordHash } }),
  }));
}

/** The agent reports progress: PROVISIONING → READY or FAILED; REMOVING → REMOVED or FAILED. */
export async function agentReport(id: string, status: string, error?: string) {
  const r = await byId(id);
  const allowed: Record<string, TenantStatus[]> = { PROVISIONING: ["APPROVED"], READY: ["PROVISIONING", "APPROVED"], FAILED: ["APPROVED", "PROVISIONING", "REMOVING"], REMOVED: ["REMOVING"] };
  if (!allowed[status]?.includes(r.status)) throw new Error(`Can't go from ${r.status} to ${status}.`);
  const msg = error?.slice(0, 2000) || null;
  await prisma.tenantRequest.update({
    where: { id },
    data: {
      status: status as TenantStatus,
      error: status === "FAILED" ? `${r.status === "REMOVING" ? "remove: " : ""}${msg ?? "Unknown error"}` : null,
      // The owner account exists now: the password hash has done its job.
      ...(status === "READY" && { readyAt: new Date(), passwordHash: null }),
      // A removed install gives back its port and setup token.
      ...(status === "REMOVED" && { port: null, setupTokenEnc: null }),
    },
  });
  if (status === "READY") {
    await audit(null, "tenant.ready", { type: "tenant", id, label: tenantHost(r.slug) });
    await mail(r.email, `Your CourseForge is ready`, [`Hi ${r.name}, your CourseForge for ${r.orgName} is ready at ${tenantHost(r.slug)}.`, `Sign in with ${r.email} and the password you chose when you signed up. You're its owner: invite your team from Admin → Members.`], { label: "Sign in", href: `${tenantUrl(r.slug)}/login` });
  }
  if (status === "FAILED")
    await notify(await ownerIds(), { kind: "tenant-request", title: `Setting up ${tenantHost(r.slug)} failed`, body: msg ?? undefined, href: "/admin/tenants" }).catch(() => {});
}
