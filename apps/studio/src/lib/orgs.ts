import "server-only";
import { timingSafeEqual } from "node:crypto";
import { revokeSessions, SETUP_PENDING } from "./auth";
import { audit } from "./audit";
import { rootPrisma } from "./db";
import { emailConfigured, mailer } from "./notify";
import { withOrg } from "./org-context";
import { issueSetupLink } from "./password-reset";

/**
 * Organizations on a shared install (web.carmia.io), all under one address (docs/research/hosted-orgs-plan.md).
 *
 * Nothing in the product creates or manages organizations. The hosted service's private operator app
 * (apps/operator, docs/hosting/operator.md) does, through /api/internal/orgs, which only answers with
 * INTERNAL_SECRET and isn't reachable through the edge. A self-hosted Carmia has one organization; more
 * organizations means more servers.
 */

const PUBLIC_URL = (process.env.PUBLIC_URL ?? "http://localhost:3100").replace(/\/$/, "");
const RESERVED = new Set(
  ["default", "admin", "root", "api", "app", "www", "help", "support", "billing", "login", "signup", "auth", "sso", "carmia", "courseforge", "system", "operator", "internal", "test", ...(process.env.ORG_RESERVED ?? "").split(",").map((s) => s.trim().toLowerCase())].filter(Boolean),
);
const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

/** Who changes made through the internal API are recorded as, in each organization's audit log. */
const SERVICE = { id: null, name: "Carmia service" };

/** A problem the caller can act on, with the HTTP status the internal API answers with. */
export class OrgError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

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
  return null;
}

async function mail(to: string, subject: string, lines: string[], button?: { label: string; href: string }) {
  if (!emailConfigured().ok) return false;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return mailer()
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
    .then(() => true)
    .catch((e) => {
      console.error(`[orgs] email to ${to} failed:`, e instanceof Error ? e.message : e);
      return false;
    });
}

/** The install's first organization: where install-level events (backups) are recorded. */
export async function homeOrgId(): Promise<string | null> {
  return (await rootPrisma.organization.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } }))?.id ?? null;
}

/* ------------------------------------------------------------------ reading */

type OwnerView = { id: string; name: string; email: string; setupPending: boolean; disabled: boolean };

async function ownersOf(orgIds: string[]): Promise<Map<string, OwnerView[]>> {
  const rows = await rootPrisma.membership.findMany({
    where: { orgId: { in: orgIds }, role: "OWNER" },
    select: { orgId: true, disabledAt: true, user: { select: { id: true, name: true, email: true, passwordHash: true, disabledAt: true } } },
    orderBy: { createdAt: "asc" },
  });
  const out = new Map<string, OwnerView[]>();
  for (const r of rows) {
    const list = out.get(r.orgId) ?? [];
    list.push({ id: r.user.id, name: r.user.name, email: r.user.email, setupPending: r.user.passwordHash === SETUP_PENDING, disabled: !!(r.disabledAt || r.user.disabledAt) });
    out.set(r.orgId, list);
  }
  return out;
}

/** Every organization on the install, oldest first, with its owners and how big it is. */
export async function listOrgs() {
  const orgs = await rootPrisma.organization.findMany({ orderBy: { createdAt: "asc" }, include: { _count: { select: { memberships: true } } } });
  const [courses, owners] = await Promise.all([rootPrisma.course.groupBy({ by: ["orgId"], where: { deletedAt: null }, _count: true }), ownersOf(orgs.map((o) => o.id))]);
  const byOrg = new Map(courses.map((c) => [c.orgId, c._count]));
  return orgs.map((o) => ({
    id: o.id,
    name: o.name,
    slug: o.slug,
    status: o.status,
    suspendedAt: o.suspendedAt,
    suspendedReason: o.suspendedReason,
    createdAt: o.createdAt,
    members: o._count.memberships,
    courses: byOrg.get(o.id) ?? 0,
    owners: owners.get(o.id) ?? [],
  }));
}

export async function getOrg(id: string) {
  const o = (await listOrgs()).find((x) => x.id === id);
  if (!o) throw new OrgError("No such organization.", 404);
  return o;
}

/* ------------------------------------------------------------------ owners */

/**
 * Make someone an owner of an organization. An existing account (one email, many organizations) just joins,
 * keeping its password. A new one gets an account with no password yet and a setup link (a week, once) to
 * choose one; the link is emailed when email is set up, and returned either way so it can be passed on.
 */
async function makeOwner(org: { id: string; name: string }, input: { name?: string; email?: string }) {
  const email = String(input.email ?? "").trim().toLowerCase().slice(0, 200);
  if (!EMAIL.test(email)) throw new OrgError("Enter the owner's email address.");
  const name = String(input.name ?? "").trim().slice(0, 80) || email.split("@")[0]!;
  const existing = await rootPrisma.user.findUnique({ where: { email } });
  if (existing?.disabledAt) throw new OrgError("That account is suspended.");
  const user = existing ?? (await rootPrisma.user.create({ data: { name, email, passwordHash: SETUP_PENDING } }));
  await rootPrisma.membership.upsert({
    where: { orgId_userId: { orgId: org.id, userId: user.id } },
    create: { orgId: org.id, userId: user.id, role: "OWNER" },
    update: { role: "OWNER", disabledAt: null },
  });
  const pending = user.passwordHash === SETUP_PENDING;
  const setupLink = pending ? await issueSetupLink(user.id) : null;
  const emailed = setupLink
    ? await mail(email, `Set up ${org.name} on Carmia`, [`Hi ${user.name}, you're the owner of ${org.name} on Carmia.`, "Choose your password to get started. The link works once, for a week."], { label: "Choose your password", href: setupLink })
    : await mail(email, `You're an owner of ${org.name} on Carmia`, [`Hi ${user.name}, you're now an owner of ${org.name} on Carmia.`, "Sign in with your usual Carmia account, then choose the organization from the menu under your name."], { label: "Sign in", href: `${PUBLIC_URL}/login` });
  return { owner: { id: user.id, name: user.name, email, existingAccount: !!existing && !pending }, setupLink, signInLink: `${PUBLIC_URL}/login`, emailed };
}

/** Create an organization with its first owner. */
export async function createOrganization(input: { name?: string; slug?: string; ownerName?: string; ownerEmail?: string }) {
  const name = String(input.name ?? "").trim().slice(0, 80);
  if (!name) throw new OrgError("Enter the organization's name.");
  const slug = (String(input.slug ?? "").trim().toLowerCase() || suggestSlug(name)).slice(0, 30);
  const email = String(input.ownerEmail ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) throw new OrgError("Enter the owner's email address.");
  const problem = await slugProblem(slug);
  if (problem) throw new OrgError(problem, problem.includes("taken") ? 409 : 400);
  const org = await rootPrisma.$transaction(async (tx) => {
    const o = await tx.organization.create({ data: { name, slug } });
    await tx.orgSettings.create({ data: { id: o.id, name } });
    return o;
  });
  const made = await makeOwner(org, { name: input.ownerName, email });
  await withOrg(org.id, () => audit(SERVICE, "org.created", { type: "org", id: org.id, label: org.name }, { slug, owner: email }));
  return { org: await getOrg(org.id), ...made };
}

export async function addOwner(orgId: string, input: { name?: string; email?: string }) {
  const org = await getOrg(orgId);
  const made = await makeOwner(org, input);
  await withOrg(org.id, () => audit(SERVICE, "org.owner-added", { type: "user", id: made.owner.id, label: made.owner.email }));
  return { org: await getOrg(org.id), ...made };
}

/** A fresh setup link for an owner who hasn't chosen a password yet (the older one stops working). */
export async function resendOwnerSetup(orgId: string, userId: string) {
  const org = await getOrg(orgId);
  const owner = org.owners.find((o) => o.id === userId);
  if (!owner) throw new OrgError("That person isn't an owner of this organization.", 404);
  if (!owner.setupPending) throw new OrgError("This owner has already chosen a password. If they've forgotten it, they can use “Forgot password?” on the sign-in page.", 409);
  const setupLink = await issueSetupLink(owner.id);
  const emailed = await mail(owner.email, `Set up ${org.name} on Carmia`, [`Hi ${owner.name}, you're the owner of ${org.name} on Carmia.`, "Choose your password to get started. The link works once, for a week."], { label: "Choose your password", href: setupLink });
  await withOrg(org.id, () => audit(SERVICE, "org.owner-setup-sent", { type: "user", id: owner.id, label: owner.email }));
  return { setupLink, emailed };
}

/* ------------------------------------------------------------------ suspending */

/**
 * Suspend an organization: its members can't enter it (they land in another organization of theirs, or are
 * signed out), its tokens, share, review and live links stop working, and its background work pauses.
 * Nothing is deleted; reactivating brings it all back.
 */
export async function suspendOrg(id: string, reason?: string) {
  const o = await rootPrisma.organization.findUnique({ where: { id } });
  if (!o) throw new OrgError("No such organization.", 404);
  if (o.status === "SUSPENDED") return getOrg(id);
  const others = await rootPrisma.organization.count({ where: { status: "ACTIVE", id: { not: id } } });
  if (others === 0) throw new OrgError("This is the only active organization.", 409);
  const why = String(reason ?? "").trim().slice(0, 500) || null;
  await rootPrisma.organization.update({ where: { id }, data: { status: "SUSPENDED", suspendedAt: new Date(), suspendedReason: why } });
  // People whose only organization this is are signed out everywhere.
  const members = await rootPrisma.membership.findMany({ where: { orgId: id }, select: { userId: true } });
  for (const m of members) if ((await rootPrisma.membership.count({ where: { userId: m.userId, orgId: { not: id }, org: { status: "ACTIVE" } } })) === 0) await revokeSessions(m.userId);
  await withOrg(id, () => audit(SERVICE, "org.suspended", { type: "org", id, label: o.name }, { reason: why }));
  return getOrg(id);
}

export async function reactivateOrg(id: string) {
  const o = await rootPrisma.organization.findUnique({ where: { id } });
  if (!o) throw new OrgError("No such organization.", 404);
  if (o.status === "ACTIVE") return getOrg(id);
  await rootPrisma.organization.update({ where: { id }, data: { status: "ACTIVE", suspendedAt: null, suspendedReason: null } });
  await withOrg(id, () => audit(SERVICE, "org.reactivated", { type: "org", id, label: o.name }));
  return getOrg(id);
}

/* ------------------------------------------------------------------ who may call */

function secretMatches(got: string, want: string) {
  if (want.length < 32 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

const bearer = (req: Request) => req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";

/** The operator app authenticates with INTERNAL_SECRET (at least 32 characters, compared in constant time). */
export function internalAuthorized(req: Request) {
  return secretMatches(bearer(req), process.env.INTERNAL_SECRET ?? "");
}

/** The host agent authenticates with TENANT_AGENT_SECRET (a separate secret from INTERNAL_SECRET). */
export function agentAuthorized(req: Request) {
  return secretMatches(bearer(req), process.env.TENANT_AGENT_SECRET ?? "");
}
