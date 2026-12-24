import "server-only";
import { applyKit, BrandKit, contrastReport, type BrandFont } from "@carmia/brand";
import { readCourse, replaceTheme } from "@carmia/collab";
import type { CourseInput, ThemeSettings } from "@carmia/schema";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { prisma } from "./db";
import { orgSettings, updateOrgSettings } from "./org";
import { findGoogleFont, importGoogleFont, importSiteFiles, categoryFallback } from "./fonts";
import { withLiveDoc } from "./live-docs";

export interface KitRow {
  id: string;
  name: string;
  version: number;
  isDefault: boolean;
  updatedAt: Date;
  createdById: string;
  kit: BrandKit;
}

const toRow = (r: { id: string; name: string; version: number; isDefault: boolean; updatedAt: Date; createdById: string; data: unknown }): KitRow => ({
  id: r.id, name: r.name, version: r.version, isDefault: r.isDefault, updatedAt: r.updatedAt, createdById: r.createdById,
  kit: BrandKit.parse(r.data),
});

export async function listKits(): Promise<KitRow[]> {
  const rows = await prisma.brandKit.findMany({ orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }] });
  return rows.map(toRow);
}

export async function getKit(id: string): Promise<KitRow | null> {
  const r = await prisma.brandKit.findUnique({ where: { id } });
  return r ? toRow(r) : null;
}

export async function defaultKit(): Promise<KitRow | null> {
  const r = await prisma.brandKit.findFirst({ where: { isDefault: true } });
  return r ? toRow(r) : null;
}

const BRAND_EDITORS = ["everyone", "owners"] as const;
export type BrandEditors = (typeof BRAND_EDITORS)[number];

/** Who can create, edit and delete brand kits and the font library. */
export async function brandEditors(): Promise<BrandEditors> {
  return (await orgSettings()).brandEditors === "owners" ? "owners" : "everyone";
}

/** Owners always; editors when the organization lets everyone manage brands; viewers never. */
export async function canManageBrands(user: SessionUser): Promise<boolean> {
  if (user.role === "OWNER") return true;
  if (user.role === "VIEWER") return false;
  return (await brandEditors()) === "everyone";
}

export async function setBrandEditors(user: SessionUser, who: BrandEditors) {
  if (user.role !== "OWNER") throw new Error("Only an owner can choose who manages brands.");
  if (!BRAND_EDITORS.includes(who)) throw new Error("Choose everyone or owners.");
  await updateOrgSettings({ brandEditors: who });
  await audit(user, "settings.changed", { type: "settings", label: "Brand kits" }, { brandEditors: who });
}

/**
 * Owners manage every kit; editors manage kits that aren't locked, when everyone may manage brands.
 * Viewers only look. `everyone` is the organization's setting (brandEditors() === "everyone").
 */
export function canEditKit(user: SessionUser, kit?: BrandKit, everyone = true): boolean {
  if (user.role === "OWNER") return true;
  if (user.role === "VIEWER" || !everyone) return false;
  return !kit || kit.locks.length === 0;
}

export async function createKit(user: SessionUser, input: unknown): Promise<KitRow> {
  if (!(await canManageBrands(user))) throw new Error(user.role === "VIEWER" ? "Viewers can't create brand kits." : "Only owners can create brand kits here.");
  const kit = BrandKit.parse(input);
  if (kit.locks.length && user.role !== "OWNER") kit.locks = [];
  const first = (await prisma.brandKit.count()) === 0;
  const r = await prisma.brandKit.create({ data: { name: kit.name, data: kit as object, createdById: user.id, isDefault: first } });
  return toRow(r);
}

/**
 * Save a whole kit document. `expectedVersion` guards against two people
 * overwriting each other (the second save is refused and must reload).
 */
export async function saveKit(user: SessionUser, id: string, input: unknown, expectedVersion?: number): Promise<KitRow> {
  const current = await getKit(id);
  if (!current) throw new Error("That brand kit doesn't exist.");
  const everyone = (await brandEditors()) === "everyone";
  if (!canEditKit(user, current.kit, everyone)) throw new Error(everyone ? "This brand kit is locked. Only an owner can change it." : "Only owners can change brand kits here.");
  const kit = BrandKit.parse(input);
  if (user.role !== "OWNER" && JSON.stringify(kit.locks) !== JSON.stringify(current.kit.locks)) throw new Error("Only an owner can lock or unlock a brand kit.");
  const updated = await prisma.brandKit.updateMany({
    where: { id, ...(expectedVersion !== undefined && { version: expectedVersion }) },
    data: { name: kit.name, data: kit as object, version: { increment: 1 } },
  });
  if (!updated.count) throw new Error("Someone else saved this brand kit in the meantime. Reload to see their changes.");
  return (await getKit(id))!;
}

export async function deleteKit(user: SessionUser, id: string) {
  const current = await getKit(id);
  if (!current) return;
  if (!canEditKit(user, current.kit, (await brandEditors()) === "everyone") || (user.role !== "OWNER" && user.id !== current.createdById)) throw new Error("You can't delete this brand kit.");
  await prisma.brandKit.delete({ where: { id } });
}

export async function setDefaultKit(user: SessionUser, id: string | null) {
  if (user.role !== "OWNER") throw new Error("Only an owner can choose the default brand kit.");
  await prisma.$transaction([
    prisma.brandKit.updateMany({ where: { isDefault: true }, data: { isDefault: false } }),
    ...(id ? [prisma.brandKit.update({ where: { id }, data: { isDefault: true } })] : []),
  ]);
}

/**
 * Swap a kit's heading or body font for a Google Fonts family (self-hosted)
 * or one of the bundled families.
 */
export async function fontFromGoogle(family: string, role: "heading" | "body", uploaderId: string, weight?: number): Promise<BrandFont> {
  const { bundledFamily } = await import("@carmia/brand");
  const bundled = bundledFamily(family);
  const w = role === "heading" ? weight ?? 700 : undefined;
  if (bundled) return { family: bundled, fallback: /fraunces/i.test(bundled) ? "serif" : "sans", ...(w && { weight: w }), source: "bundled", faces: [], license: "open", siteFiles: [] };
  const g = await findGoogleFont(family);
  if (!g) throw new Error(`${family} isn't on Google Fonts. Upload its files instead.`);
  const faces = await importGoogleFont(g, role === "heading" ? [w!] : [400, 600, 700], role === "body", uploaderId);
  return { family: g.family, fallback: categoryFallback(g.category), ...(w && { weight: w }), source: "google", faces, license: "open", siteFiles: [] };
}

/**
 * A font by name for a kit or a course: the organization's own library first (what the font menus offer first), then
 * the built-in families and Google Fonts. Only the files the use needs come along.
 */
export async function findFont(family: string, role: "heading" | "body" | "ui", uploaderId: string, weight?: number): Promise<BrandFont> {
  const { listFamilies } = await import("./font-library");
  const own = (await listFamilies()).find((f) => f.name.toLowerCase() === family.trim().toLowerCase());
  if (!own) return fontFromGoogle(family.trim(), role === "heading" ? "heading" : "body", uploaderId, weight);
  const { facesFor } = await import("@carmia/brand");
  const w = role === "heading" ? (weight ?? 700) : undefined;
  const all = own.faces.map((f) => ({ family: own.name, src: f.src, weight: f.weight, style: f.style }));
  return { family: own.name, fallback: own.fallback, ...(w && { weight: w }), source: "upload", faces: facesFor(all, role, w), license: "confirmed", siteFiles: [] };
}

/**
 * The fonts named in a theme's brand settings, with their files: what the course's Fonts settings save. A font whose
 * files can't be found keeps its name, for learners whose device has it, and is added to `missing`.
 */
export async function withFontFiles<T extends NonNullable<CourseInput["theme"]>>(theme: T, before: ThemeSettings | undefined, uploaderId: string, missing: string[] = []): Promise<T> {
  const b = theme.brand;
  if (!b?.headingFont && !b?.bodyFont && !b?.uiFont) return theme;
  const brand: Record<string, unknown> = { ...b };
  const faces = [...(before?.fonts ?? [])];
  for (const [role, key] of [["heading", "headingFont"], ["body", "bodyFont"], ["ui", "uiFont"]] as const) {
    const name = b[key];
    if (!name) continue;
    const font = await findFont(name, role, uploaderId, role === "heading" ? (b.headingWeight ?? before?.brand.headingWeight) : undefined).catch(() => null);
    if (!font) {
      missing.push(name);
      continue;
    }
    brand[key] = font.family;
    brand[`${role}Fallback`] = font.fallback;
    if (font.weight) brand.headingWeight = font.weight;
    faces.push(...font.faces);
  }
  const { usedFaces } = await import("@carmia/design");
  const now = { ...before?.brand, ...brand } as ThemeSettings["brand"];
  const unique = faces.filter((f, i) => faces.findIndex((x) => x.src === f.src) === i);
  return { ...theme, brand, fonts: usedFaces(unique, [now.headingFont, now.bodyFont, now.uiFont]) };
}

/** A person confirmed their organization licenses the site font for embedding: import its files. */
export async function confirmSiteFont(font: BrandFont, uploaderId: string): Promise<BrandFont> {
  if (!font.intended || !font.siteFiles.length) throw new Error("There are no website font files to import for this font.");
  const faces = await importSiteFiles(font.intended, font.siteFiles, uploaderId);
  return { ...font, family: font.intended, source: "site", faces, license: "confirmed", intended: undefined, siteFiles: [] };
}

/** Apply a kit to a course (live: open editors update instantly). */
export async function applyKitToCourse(courseId: string, kitId: string, user: SessionUser, agent: string) {
  const row = await getKit(kitId);
  if (!row) throw new Error(`No brand kit with id ${kitId}. Use list_brand_kits to find ids.`);
  await withLiveDoc(
    courseId,
    user,
    agent,
    (doc) => {
      const course = readCourse(doc);
      const { theme, cover } = applyKit(course, row.kit, { id: row.id, version: row.version });
      replaceTheme(doc, theme, cover);
    },
    { write: true },
  );
  return { kit: row, report: contrastReport(row.kit) };
}

/** The theme + cover fields a new course gets from a kit (used by createCourse callers). */
export function kitStart(row: KitRow) {
  const { theme, cover } = applyKit({ cover: { layout: "split", showLessonCount: true } } as never, row.kit, { id: row.id, version: row.version });
  return { theme, logo: cover.logo };
}
