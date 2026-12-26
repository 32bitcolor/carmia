import "server-only";
import type { Role } from "@/generated/prisma/client";
import { prisma, rootPrisma } from "./db";
import { activeOrgId } from "./org-context";

/** A member of the active organization: the account plus their membership here. Null if they aren't one. */
export async function memberOf(userId: string) {
  const orgId = await activeOrgId();
  const m = await rootPrisma.membership.findUnique({ where: { orgId_userId: { orgId, userId } }, include: { user: true } });
  return m ? { ...m.user, role: m.role, memberDisabledAt: m.disabledAt, membership: m } : null;
}

/** Active owners of the active organization other than this person. */
export const otherOwners = (userId: string) => prisma.membership.count({ where: { role: "OWNER", disabledAt: null, userId: { not: userId }, user: { disabledAt: null } } });

/**
 * Whether this account belongs only to the active organization. An organization's owners may change the
 * account itself (name, email, password, sessions everywhere) only then: otherwise one organization could
 * take over a person's access to another.
 */
export async function accountIsOnlyHere(userId: string): Promise<boolean> {
  const orgId = await activeOrgId();
  return (await rootPrisma.membership.count({ where: { userId, orgId: { not: orgId } } })) === 0;
}

/**
 * The organization a session may see and change the account for, or null for the whole account. Single sign-on proves
 * who someone is to one organization only: if they belong to others too, its provider could otherwise look up or sign
 * out their other browsers and rename them everywhere.
 */
export async function accountLimitedTo(user: { id: string; ssoOrgId?: string | null }): Promise<string | null> {
  if (!user.ssoOrgId) return null;
  return (await rootPrisma.membership.count({ where: { userId: user.id, orgId: { not: user.ssoOrgId } } })) === 0 ? null : user.ssoOrgId;
}
export const LIMITED_ACCOUNT = "You also belong to another organization, and single sign-on only opens this one. To change this, sign in with your email and password.";

export const ONLY_HERE = "This person also belongs to another organization, so only they can change their account. You can still change their role here, suspend them or remove them from this organization.";

/** Users who are active members of the active organization (account and membership not suspended). */
export async function activeMemberWhere() {
  const orgId = await activeOrgId();
  return { disabledAt: null, memberships: { some: { orgId, disabledAt: null } } };
}

/** Make someone a member of the active organization (or change their role there). */
export async function addMembership(userId: string, role: Role, extra: { ssoSubject?: string; scimExternalId?: string | null; scimManaged?: boolean } = {}) {
  const orgId = await activeOrgId();
  return rootPrisma.membership.upsert({ where: { orgId_userId: { orgId, userId } }, create: { orgId, userId, role, ...extra }, update: { role, ...extra } });
}

/** Set someone's role in the active organization. */
export async function setRole(userId: string, role: Role) {
  return prisma.membership.updateMany({ where: { userId }, data: { role } });
}

/** The account with this email, in any organization (emails are unique across the install). */
export const accountByEmail = (email: string) => rootPrisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
