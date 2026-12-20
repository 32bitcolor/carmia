import "server-only";
import { cache } from "react";
import type { Organization, OrgSettings } from "@/generated/prisma/client";
import { rootPrisma } from "./db";
import { activeOrgId } from "./org-context";

export type { OrgSettings, Organization };

/** One organization's settings (created with defaults on first read). Cached per request. */
export const orgSettingsFor = cache(
  async (orgId: string): Promise<OrgSettings> =>
    (await rootPrisma.orgSettings.findUnique({ where: { id: orgId } })) ?? (await rootPrisma.orgSettings.upsert({ where: { id: orgId }, create: { id: orgId }, update: {} })),
);

/** The active organization's settings. */
export async function orgSettings(): Promise<OrgSettings> {
  return orgSettingsFor(await activeOrgId());
}

/** The active organization. */
export async function currentOrg(): Promise<Organization> {
  const id = await activeOrgId();
  return orgById(id);
}

const orgById = cache(async (id: string) => {
  const o = await rootPrisma.organization.findUnique({ where: { id } });
  if (!o) throw new Error("No such organization.");
  return o;
});

export async function updateOrgSettings(patch: Partial<Omit<OrgSettings, "id" | "updatedAt" | "formatPresets" | "roleGroups">> & { formatPresets?: object; roleGroups?: object }) {
  const id = await activeOrgId();
  const row = await rootPrisma.orgSettings.upsert({ where: { id }, create: { id, ...patch }, update: patch });
  // The settings' name is the organization's name (the switcher and the operator pages show it).
  if (patch.name) await rootPrisma.organization.update({ where: { id }, data: { name: patch.name } });
  return row;
}

/**
 * The install's only active organization, if it has exactly one (every self-hosted install). Pre-sign-in pages
 * use it to show the organization's name and single sign-on button; a shared install (web.carmia.io) has none.
 */
export const soleOrg = cache(async (): Promise<{ org: Organization; settings: OrgSettings } | null> => {
  const orgs = await rootPrisma.organization.findMany({ where: { status: "ACTIVE" }, take: 2, orderBy: { createdAt: "asc" } });
  if (orgs.length !== 1) return null;
  return { org: orgs[0]!, settings: await orgSettingsFor(orgs[0]!.id) };
});

/** Settings that apply before anyone has signed in: the sole organization's, or defaults on a shared install. */
export async function preSignInSettings(): Promise<OrgSettings | null> {
  return (await soleOrg())?.settings ?? null;
}
