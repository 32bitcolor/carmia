import "server-only";
import { randomBytes } from "node:crypto";
import type { SessionUser } from "./auth";
import { saveAsset } from "./assets";
import { audit } from "./audit";
import { canManageBrands } from "./brand-kits";
import { prisma } from "./db";
import { cleanFamilyName, FONT_LIMITS, fontFormat, fontInfo, FontError, unpack, woffToSfnt, type FontFormat } from "./font-file";

export { FONT_LIMITS };
import { withWoff2 } from "./woff2";

/*
 * The organization's font library: uploaded font families with every weight and style they came with.
 * Files are read for their family, weight and style, converted to WOFF2 (smaller, every modern browser),
 * stored as assets, and grouped into families. Courses and brand kits copy the faces they use, so
 * renaming or deleting a family never breaks a course.
 */

export interface LibraryFace {
  src: string;
  /** "400", or a variable font's range ("100 900"). */
  weight: string;
  style: "normal" | "italic";
  /** The style's name in the font ("SemiBold Italic"). */
  subfamily: string;
  fileName: string;
  /** Format served (woff2 unless conversion wasn't possible). */
  format: FontFormat;
  bytes: number;
  /** Converted from the uploaded format to WOFF2. */
  converted: boolean;
  variable: boolean;
}

export interface LibraryFamily {
  id: string;
  name: string;
  fallback: "sans" | "serif" | "mono";
  faces: LibraryFace[];
  updatedAt: string;
}

const sortFaces = (faces: LibraryFace[]) => [...faces].sort((a, b) => parseInt(a.weight) - parseInt(b.weight) || (a.style === b.style ? 0 : a.style === "normal" ? -1 : 1));

function toFamily(r: { id: string; name: string; fallback: string; faces: unknown; updatedAt: Date }): LibraryFamily {
  return { id: r.id, name: r.name, fallback: r.fallback === "serif" || r.fallback === "mono" ? r.fallback : "sans", faces: sortFaces((Array.isArray(r.faces) ? r.faces : []) as LibraryFace[]), updatedAt: r.updatedAt.toISOString() };
}

export async function listFamilies(): Promise<LibraryFamily[]> {
  const rows = await prisma.fontFamily.findMany({ orderBy: { name: "asc" } });
  return rows.map(toFamily);
}

export async function getFamily(id: string): Promise<LibraryFamily | null> {
  const r = await prisma.fontFamily.findUnique({ where: { id } });
  return r ? toFamily(r) : null;
}

export interface UploadResult {
  families: LibraryFamily[];
  added: number;
  skipped: { name: string; reason: string }[];
  /** Files kept in their own format because WOFF2 conversion failed. */
  unconverted: string[];
}

/** Read, convert and store uploaded font files, adding them to the library by family. */
export async function addFonts(user: SessionUser, upload: { name: string; data: Uint8Array }): Promise<UploadResult> {
  if (!(await canManageBrands(user))) throw new FontError("Only owners can change the font library here.");
  const files = unpack(upload.name, upload.data);
  const skipped: UploadResult["skipped"] = [];
  const unconverted: string[] = [];
  const parsed: { fileName: string; family: string; fallback: LibraryFamily["fallback"]; face: LibraryFace }[] = [];

  await withWoff2(async (run) => {
    for (const f of files) {
      const fileName = f.name.slice(0, 200);
      try {
        if (f.data.length > FONT_LIMITS.file) throw new FontError(`It's larger than ${FONT_LIMITS.file / 1048576} MB.`);
        const fmt = fontFormat(f.data);
        if (!fmt) throw new FontError("It isn't a font file.");
        const sfnt = fmt === "woff" ? woffToSfnt(f.data) : fmt === "woff2" ? await run("decompress", f.data).catch(() => { throw new FontError("This font file is damaged."); }) : f.data;
        const info = fontInfo(sfnt);
        let out: Uint8Array = f.data;
        let format: FontFormat = fmt;
        let converted = false;
        if (fmt !== "woff2") {
          try {
            const w2 = await run("compress", sfnt);
            if (fontFormat(w2) === "woff2") (out = w2), (format = "woff2"), (converted = true);
          } catch {
            unconverted.push(fileName);
          }
        }
        const key = `${randomBytes(12).toString("hex")}.${format}`;
        await saveAsset(key, Buffer.from(out));
        await prisma.asset.create({ data: { key, name: `${info.fullName} (${fileName})`.slice(0, 200), mime: `font/${format}`, bytes: out.length, uploaderId: user.id } });
        const family = cleanFamilyName(info.family) || "Uploaded font";
        parsed.push({ fileName, family, fallback: info.fallback, face: { src: `/assets/${key}`, weight: info.weight, style: info.style, subfamily: info.subfamily, fileName, format, bytes: out.length, converted, variable: info.variable } });
      } catch (e) {
        skipped.push({ name: fileName, reason: e instanceof FontError ? e.message : "It couldn't be read." });
      }
    }
  });

  // Group into families: an existing family with the same name gains these styles (a style it already has is replaced).
  const touched: string[] = [];
  let refused = 0;
  const byFamily = new Map<string, typeof parsed>();
  for (const p of parsed) byFamily.set(p.family.toLowerCase(), [...(byFamily.get(p.family.toLowerCase()) ?? []), p]);
  for (const group of byFamily.values()) {
    const name = group[0]!.family;
    const existing = await prisma.fontFamily.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
    const key = (f: LibraryFace) => `${f.weight}|${f.style}`;
    const faces = new Map<string, LibraryFace>(((existing?.faces ?? []) as unknown as LibraryFace[]).map((f) => [key(f), f]));
    for (const p of group) faces.set(key(p.face), p.face);
    if (faces.size > FONT_LIMITS.faces) {
      skipped.push(...group.map((p) => ({ name: p.fileName, reason: `A family can have at most ${FONT_LIMITS.faces} styles.` })));
      refused += group.length;
      continue;
    }
    const data = { faces: sortFaces([...faces.values()]) as object[] };
    if (existing) {
      await prisma.fontFamily.update({ where: { id: existing.id }, data });
      touched.push(existing.id);
    } else {
      if ((await prisma.fontFamily.count()) >= FONT_LIMITS.families) {
        skipped.push(...group.map((p) => ({ name: p.fileName, reason: `The library is full (${FONT_LIMITS.families} families). Delete a family first.` })));
        refused += group.length;
        continue;
      }
      const r = await prisma.fontFamily.create({ data: { ...data, name, fallback: group[0]!.fallback, createdById: user.id } });
      touched.push(r.id);
    }
  }
  if (touched.length) await audit(user, "brand.fonts.uploaded", { type: "fonts", label: [...byFamily.values()].map((g) => g[0]!.family).join(", ") }, { files: parsed.length });
  const families = (await listFamilies()).filter((f) => touched.includes(f.id));
  return { families, added: parsed.length - refused, skipped, unconverted };
}

export async function renameFamily(user: SessionUser, id: string, raw: string): Promise<LibraryFamily> {
  if (!(await canManageBrands(user))) throw new FontError("Only owners can change the font library here.");
  const name = cleanFamilyName(raw);
  if (!name) throw new FontError("Give the family a name (letters, numbers, spaces, dots, dashes).");
  const clash = await prisma.fontFamily.findFirst({ where: { name: { equals: name, mode: "insensitive" }, NOT: { id } } });
  if (clash) throw new FontError(`There's already a family called ${clash.name}.`);
  const r = await prisma.fontFamily.update({ where: { id }, data: { name } }).catch(() => null);
  if (!r) throw new FontError("That font family doesn't exist.");
  await audit(user, "brand.fonts.renamed", { type: "fonts", id, label: name });
  return toFamily(r);
}

export async function setFamilyFallback(user: SessionUser, id: string, fallback: string): Promise<void> {
  if (!(await canManageBrands(user))) throw new FontError("Only owners can change the font library here.");
  if (!["sans", "serif", "mono"].includes(fallback)) throw new FontError("Choose sans, serif or mono.");
  await prisma.fontFamily.update({ where: { id }, data: { fallback } });
}

/** Remove a family (or one of its styles) from the library. Courses and kits that use it keep their copies. */
export async function deleteFamily(user: SessionUser, id: string, face?: { weight: string; style: string }): Promise<void> {
  if (!(await canManageBrands(user))) throw new FontError("Only owners can change the font library here.");
  const fam = await getFamily(id);
  if (!fam) return;
  if (face) {
    const faces = fam.faces.filter((f) => !(f.weight === face.weight && f.style === face.style));
    if (faces.length) {
      await prisma.fontFamily.update({ where: { id }, data: { faces: faces as object[] } });
      return;
    }
  }
  await prisma.fontFamily.delete({ where: { id } });
  await audit(user, "brand.fonts.deleted", { type: "fonts", id, label: fam.name });
}
