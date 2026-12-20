import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { TenantStatus } from "@/generated/prisma/client";
import { hashPassword, revokeSessions, type SessionUser } from "./auth";
import { audit } from "./audit";
import { rootPrisma } from "./db";
import { emailConfigured, mailer, notify } from "./notify";
import { withOrg } from "./org-context";

/**
 * Organizations on a shared install (web.carmia.io), all under one address (docs/research/hosted-orgs-plan.md).
 *
 * Operators (User.operator) see every organization, create them, suspend them, and decide sign-up requests.
 * Sign-up (/signup) is off unless ORG_SIGNUP=1 (TENANT_SIGNUP=1, its old name, still works); every request waits
 * for an operator. Approving one creates the organization right here: no subdomain, no separate install.
 */

export const signupEnabled = () => process.env.ORG_SIGNUP === "1" || process.env.TENANT_SIGNUP === "1";
const PUBLIC_URL = (process.env.PUBLIC_URL ?? "http://localhost:3100").replace(/\/$/, "");
const RESERVED = new Set(
  ["default", "admin", "root", "api", "app", "www", "help", "support", "billing", "login", "signup", "auth", "sso", "carmia", "courseforge", "system", "operator", "internal", "test", ...(process.env.ORG_RESERVED ?? "").split(",").map((s) => s.trim().toLowerCase())].filter(Boolean),
);

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const statusUrl = (token: string) => `${PUBLIC_URL}/signup/status/${token}`;
const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

/** "Acme Learning" → "acme-learning": a suggestion for the sign-in name. */
export const suggestSlug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/, "");

/** Why a sign-in name can't be used, or null if it's fine (and free). */
export async function slugProblem(slug: string): Promise<string | null> {
  if (!/^[a-z][a-z0-9-]{1,28}[a-z0-9]$/.test(slug) || slug.includes("--")) return "Use 3–30 lowercase letters, numbers and single hyphens, starting with a letter.";
  if (RESERVED.has(slug)) return "That name is reserved. Choose another.";
  if (await rootPrisma.organization.findUnique({ where: { slug }, select: { id: true } })) return "That name is taken. Choose another.";
  const asked = await rootPrisma.tenantRequest.findUnique({ where: { slug }, select: { status: true } });
  if (asked && asked.status === "PENDING") return "That name is taken. Choose another.";
  return null;
}

async function mail(to: string, subject: string, lines: string[], button?: { label: string; href: string }) {
  if (!emailConfigured().ok) return false;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  await mailer()
    .sendMail({
      from: process.env.MAIL_FROM,
      to,
      subject,
      text: `${lines.join("\n\n")}${button ? `\n\n${button.label}: ${button.href}` : ""}\n\n— Carmia`,
      html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1d22;max-width:560px">
<p style="font-size:17px;font-weight:600;margin:0 0 8px">${esc(subject)}</p>
${lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join("")}
${button ? `<p style="margin:16px 0 8px"><a href="${esc(button.href)}" style="display:inline-block;background:#1f4fd8;color:#fff;text-decoration:none;padding:9px 16px;border-radius:8px;font-weight:600">${esc(button.label)}</a></p>` : ""}
<p style="font-size:12.5px;color:#5c5f6a;margin:16px 0 0">Carmia</p></div>`,
    })
    .catch((e) => console.error(`[orgs] email to ${to} failed:`, e instanceof Error ? e.message : e));
  return true;
}

/** Operators, with the organization their notices go in (they hear about sign-ups and install-level events). */
async function operators() {
  const users = await rootPrisma.user.findMany({ where: { operator: true, disabledAt: null }, select: { id: true, memberships: { where: { disabledAt: null, org: { status: "ACTIVE" } }, select: { orgId: true }, orderBy: { createdAt: "asc" }, take: 1 } } });
  return users.filter((u) => u.memberships[0]).map((u) => ({ id: u.id, orgId: u.memberships[0]!.orgId }));
}

/** Tell every operator (in their own organization's bell and email). */
export async function notifyOperators(n: Parameters<typeof notify>[1]) {
  for (const op of await operators()) await withOrg(op.orgId, () => notify([op.id], n)).catch((e) => console.error("[notify] operators:", e instanceof Error ? e.message : e));
}

/** The install's first organization: where install-level events (backups, sign-ups) are recorded. */
export async function homeOrgId(): Promise<string | null> {
  return (await rootPrisma.organization.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } }))?.id ?? null;
}

/* ------------------------------------------------------------------ creating organizations */

/**
 * Create an organization with its owner. The owner is the existing account with that email (one account, many
 * organizations), or a new one with the given password hash (or a one-time password, returned once).
 */
export async function createOrganization(input: { name: string; slug: string; ownerName: string; ownerEmail: string; passwordHash?: string | null }) {
  const name = input.name.trim().slice(0, 80);
  const slug = input.slug.trim().toLowerCase();
  const email = input.ownerEmail.trim().toLowerCase().slice(0, 200);
  if (!name) throw new Error("Enter the organization's name.");
  if (!EMAIL.test(email)) throw new Error("Enter the owner's email address.");
  const problem = await slugProblem(slug);
  if (problem) throw new Error(problem);
  const existing = await rootPrisma.user.findUnique({ where: { email } });
  let temporary: string | null = null;
  const org = await rootPrisma.$transaction(async (tx) => {
    const o = await tx.organization.create({ data: { name, slug } });
    await tx.orgSettings.create({ data: { id: o.id, name } });
    let userId = existing?.id;
    if (!userId) {
      if (!input.passwordHash) temporary = randomBytes(12).toString("base64url");
      const u = await tx.user.create({ data: { name: input.ownerName.trim().slice(0, 80) || email.split("@")[0]!, email, passwordHash: input.passwordHash ?? (await hashPassword(temporary!)), mustChangePassword: !input.passwordHash } });
      userId = u.id;
    }
    await tx.membership.create({ data: { orgId: o.id, userId, role: "OWNER" } });
    return o;
  });
  return { org, existingAccount: !!existing, temporaryPassword: temporary as string | null };
}

/** An operator creates an organization directly (Admin → Organizations). */
export async function operatorCreateOrg(operator: SessionUser, input: { name: string; slug: string; ownerName: string; ownerEmail: string }) {
  if (!operator.operator) throw new Error("Only an operator of this install can create organizations.");
  const r = await createOrganization(input);
  await withOrg(r.org.id, () => audit(operator, "org.created", { type: "org", id: r.org.id, label: r.org.name }, { slug: r.org.slug, owner: input.ownerEmail.trim().toLowerCase() }));
  await mail(input.ownerEmail.trim().toLowerCase(), `You're the owner of ${r.org.name} on Carmia`, [
    `${operator.name} set up ${r.org.name} on Carmia for you.`,
    r.existingAccount ? "Sign in with your usual Carmia account, then choose the organization from the menu under your name." : "Sign in with this email address. You'll get a one-time password from the person who set it up, and choose your own when you first sign in.",
  ], { label: "Sign in", href: `${PUBLIC_URL}/login` });
  return r;
}

/* ------------------------------------------------------------------ sign-up requests (public) */

export type SignupInput = { orgName: string; name: string; email: string; slug: string; password: string; confirm: string; note?: string; website?: string };

/** A new request from the public sign-up page. Returns the status-page token. */
export async function requestOrg(input: SignupInput, ip: string): Promise<{ token: string }> {
  if (!signupEnabled()) throw new Error("Sign-up isn't open on this server.");
  // A form field people can't see: bots fill it in. Pretend it worked.
  if (input.website) return { token: randomBytes(24).toString("base64url") };
  const orgName = input.orgName.trim().slice(0, 80);
  const name = input.name.trim().slice(0, 80);
  const email = input.email.trim().toLowerCase().slice(0, 200);
  const slug = input.slug.trim().toLowerCase();
  const note = input.note?.trim().slice(0, 1000) || null;
  if (!orgName) throw new Error("Enter your organization's name.");
  if (!name) throw new Error("Enter your name.");
  if (!EMAIL.test(email)) throw new Error("Enter a valid email address.");
  if (input.password.length < 10) throw new Error("Use a password of at least 10 characters.");
  if (input.password.length > 200) throw new Error("Use a password of at most 200 characters.");
  if (input.password !== input.confirm) throw new Error("The passwords don't match.");
  const problem = await slugProblem(slug);
  if (problem) throw new Error(problem);
  // Rate limits: a few requests per address per hour, and per email per day.
  const [byIp, byEmail] = await Promise.all([
    ip ? rootPrisma.tenantRequest.count({ where: { ip, createdAt: { gt: new Date(Date.now() - 3_600_000) } } }) : 0,
    rootPrisma.tenantRequest.count({ where: { email, createdAt: { gt: new Date(Date.now() - 86_400_000) } } }),
  ]);
  if (byIp >= 3 || byEmail >= 3) throw new Error("Too many requests. Try again later.");
  const token = randomBytes(24).toString("base64url");
  // A declined (or old) request frees its name: move the old row aside so the name can be reused.
  const old = await rootPrisma.tenantRequest.findUnique({ where: { slug }, select: { id: true } });
  if (old) await rootPrisma.tenantRequest.update({ where: { id: old.id }, data: { slug: `${slug}~${old.id}` } });
  const row = await rootPrisma.tenantRequest.create({ data: { slug, orgName, name, email, note, passwordHash: await hashPassword(input.password), statusHash: sha(token), ip } });
  const home = await homeOrgId();
  if (home) await withOrg(home, () => audit(null, "org.requested", { type: "org-request", id: row.id, label: orgName }, { email, slug }));
  await notifyOperators({ kind: "tenant-request", title: `${orgName} asked to join Carmia`, body: `${name} (${email}).${note ? ` “${note.slice(0, 200)}”` : ""}`, href: "/admin/orgs" });
  await mail(email, "We've got your Carmia request", [`Hi ${name}, thanks for asking for a Carmia organization for ${orgName}.`, "We look at every request by hand. You'll get an email when it's approved; you can also check on it any time."], { label: "Check your request", href: statusUrl(token) });
  return { token };
}

/** What the requester sees on their status page. */
export async function requestByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const r = await rootPrisma.tenantRequest.findUnique({ where: { statusHash: sha(token) } });
  if (!r) return null;
  return { orgName: r.orgName, name: r.name, email: r.email, slug: r.slug.split("~")[0]!, status: r.status, reason: r.reason, createdAt: r.createdAt, readyAt: r.readyAt, signInUrl: `${PUBLIC_URL}/login` };
}

/* ------------------------------------------------------------------ operators */

/** Every organization with its numbers, for the operator page. */
export async function listOrgs() {
  const orgs = await rootPrisma.organization.findMany({ orderBy: { createdAt: "asc" }, include: { _count: { select: { memberships: true } } } });
  const courses = await rootPrisma.course.groupBy({ by: ["orgId"], where: { deletedAt: null }, _count: true });
  const owners = await rootPrisma.membership.findMany({ where: { role: "OWNER", disabledAt: null }, select: { orgId: true, user: { select: { email: true } } }, orderBy: { createdAt: "asc" } });
  const byOrg = new Map(courses.map((c) => [c.orgId, c._count]));
  return orgs.map((o) => ({
    id: o.id,
    name: o.name,
    slug: o.slug,
    status: o.status,
    suspendedReason: o.suspendedReason,
    createdAt: o.createdAt,
    members: o._count.memberships,
    courses: byOrg.get(o.id) ?? 0,
    owner: owners.find((m) => m.orgId === o.id)?.user.email ?? null,
  }));
}

export async function listRequests() {
  const rows = await rootPrisma.tenantRequest.findMany({ where: { status: { in: ["PENDING", "READY", "REJECTED"] } }, orderBy: [{ createdAt: "desc" }], take: 200 });
  const order: Partial<Record<TenantStatus, number>> = { PENDING: 0, READY: 1, REJECTED: 2 };
  return rows
    .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || +b.createdAt - +a.createdAt)
    .map((r) => ({ id: r.id, slug: r.slug.split("~")[0]!, orgName: r.orgName, name: r.name, email: r.email, note: r.note, status: r.status, reason: r.reason, createdAt: r.createdAt, readyAt: r.readyAt }));
}

function requireOp(user: SessionUser) {
  if (!user.operator) throw new Error("Only an operator of this install can do that.");
}

async function requestById(id: string) {
  const r = await rootPrisma.tenantRequest.findUnique({ where: { id } });
  if (!r) throw new Error("No such request.");
  return r;
}

/** Approve a request: the organization is created now, with the requester as its owner. */
export async function approveRequest(user: SessionUser, id: string) {
  requireOp(user);
  const r = await requestById(id);
  if (r.status !== "PENDING") throw new Error("Only a pending request can be approved.");
  // Claim it first, so two operators can't both approve it.
  const claimed = await rootPrisma.tenantRequest.updateMany({ where: { id, status: "PENDING" }, data: { status: "APPROVED", decidedById: user.id, decidedAt: new Date() } });
  if (claimed.count !== 1) throw new Error("Someone else just decided this request.");
  try {
    const made = await createOrganization({ name: r.orgName, slug: r.slug, ownerName: r.name, ownerEmail: r.email, passwordHash: r.passwordHash });
    await rootPrisma.tenantRequest.update({ where: { id }, data: { status: "READY", readyAt: new Date(), passwordHash: null, error: null } });
    await withOrg(made.org.id, () => audit(user, "org.created", { type: "org", id: made.org.id, label: made.org.name }, { slug: made.org.slug, owner: r.email, request: id }));
    await mail(
      r.email,
      `Your Carmia organization is ready`,
      [
        `Hi ${r.name}, ${r.orgName} is ready on Carmia.`,
        made.existingAccount ? `Sign in with your Carmia account (${r.email}). You're the owner of ${r.orgName}: choose it from the menu under your name, then invite your team from Admin → Members.` : `Sign in with ${r.email} and the password you chose when you signed up. You're the owner: invite your team from Admin → Members.`,
      ],
      { label: "Sign in", href: `${PUBLIC_URL}/login` },
    );
    return made.org;
  } catch (e) {
    // Back to pending (e.g. the name was taken in the meantime), with the reason for the operator.
    await rootPrisma.tenantRequest.update({ where: { id }, data: { status: "PENDING", error: e instanceof Error ? e.message : String(e), decidedById: null, decidedAt: null } });
    throw e;
  }
}

export async function rejectRequest(user: SessionUser, id: string, reason?: string) {
  requireOp(user);
  const r = await requestById(id);
  if (r.status !== "PENDING") throw new Error("Only a pending request can be declined.");
  const why = reason?.trim().slice(0, 500) || null;
  await rootPrisma.tenantRequest.update({ where: { id }, data: { status: "REJECTED", reason: why, passwordHash: null, decidedById: user.id, decidedAt: new Date() } });
  await mail(r.email, `About your Carmia request`, [`Hi ${r.name}, we can't set up ${r.orgName} on Carmia right now.`, ...(why ? [why] : [])]);
}

/**
 * Suspend an organization: its members can't enter it (they land in another organization of theirs, or are
 * signed out), its tokens, share, review and live links stop working, and its background work pauses.
 * Nothing is deleted; reactivating brings it all back.
 */
export async function suspendOrg(user: SessionUser, id: string, reason?: string) {
  requireOp(user);
  if (id === user.orgId) throw new Error("You can't suspend the organization you're working in. Switch to another first.");
  const o = await rootPrisma.organization.findUnique({ where: { id } });
  if (!o) throw new Error("No such organization.");
  if (o.status === "SUSPENDED") return;
  const others = await rootPrisma.organization.count({ where: { status: "ACTIVE", id: { not: id } } });
  if (others === 0) throw new Error("This is the only active organization.");
  await rootPrisma.organization.update({ where: { id }, data: { status: "SUSPENDED", suspendedAt: new Date(), suspendedReason: reason?.trim().slice(0, 500) || null } });
  // People whose only organization this is are signed out everywhere.
  const members = await rootPrisma.membership.findMany({ where: { orgId: id }, select: { userId: true } });
  for (const m of members) if ((await rootPrisma.membership.count({ where: { userId: m.userId, orgId: { not: id }, org: { status: "ACTIVE" } } })) === 0) await revokeSessions(m.userId);
  await withOrg(id, () => audit(user, "org.suspended", { type: "org", id, label: o.name }, { reason: reason ?? null }));
}

export async function reactivateOrg(user: SessionUser, id: string) {
  requireOp(user);
  const o = await rootPrisma.organization.findUnique({ where: { id } });
  if (!o || o.status === "ACTIVE") return;
  await rootPrisma.organization.update({ where: { id }, data: { status: "ACTIVE", suspendedAt: null, suspendedReason: null } });
  await withOrg(id, () => audit(user, "org.reactivated", { type: "org", id, label: o.name }));
}

/* ------------------------------------------------------------------ host agent (nightly backups) */

/** The host agent authenticates with TENANT_AGENT_SECRET (a separate secret from INTERNAL_SECRET). */
export function agentAuthorized(req: Request) {
  const want = process.env.TENANT_AGENT_SECRET ?? "";
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (want.length < 32 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
