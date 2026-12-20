/*
 * Reading uploaded font files (TTF, OTF, WOFF, WOFF2): the family, weight, style and variable axes
 * from the OS/2, name, head, post and fvar tables. Uploads are untrusted: every read is bounds-checked
 * and anything malformed is refused with a plain message. Pure (no server imports), so it's unit-tested.
 */
import { unzipSync } from "fflate";
import { inflateSync } from "node:zlib";

export type FontFormat = "woff2" | "woff" | "ttf" | "otf";

/** The font format from its magic bytes (never trust the extension), or null if it isn't a font. */
export function fontFormat(buf: Uint8Array): FontFormat | null {
  if (buf.length < 4) return null;
  const tag = String.fromCharCode(buf[0]!, buf[1]!, buf[2]!, buf[3]!);
  if (tag === "wOF2") return "woff2";
  if (tag === "wOFF") return "woff";
  if (tag === "OTTO") return "otf";
  if (tag === "true" || (buf[0] === 0 && buf[1] === 1 && buf[2] === 0 && buf[3] === 0)) return "ttf";
  return null;
}

export class FontError extends Error {}
const damaged = () => new FontError("This font file is damaged or isn't a font.");

/** Bounds-checked big-endian reads over a byte array. */
class Reader {
  constructor(readonly b: Uint8Array) {}
  private ck(o: number, n: number) {
    if (o < 0 || o + n > this.b.length || !Number.isInteger(o)) throw damaged();
  }
  u8(o: number) {
    this.ck(o, 1);
    return this.b[o]!;
  }
  u16(o: number) {
    this.ck(o, 2);
    return (this.b[o]! << 8) | this.b[o + 1]!;
  }
  i16(o: number) {
    const v = this.u16(o);
    return v & 0x8000 ? v - 0x10000 : v;
  }
  u32(o: number) {
    this.ck(o, 4);
    return ((this.b[o]! << 24) >>> 0) + (this.b[o + 1]! << 16) + (this.b[o + 2]! << 8) + this.b[o + 3]!;
  }
  fixed(o: number) {
    const v = this.u32(o);
    return (v | 0) / 65536;
  }
  tag(o: number) {
    this.ck(o, 4);
    return String.fromCharCode(this.b[o]!, this.b[o + 1]!, this.b[o + 2]!, this.b[o + 3]!);
  }
  slice(o: number, n: number) {
    this.ck(o, n);
    return this.b.subarray(o, o + n);
  }
}

const MAX_TABLES = 128;

/** The tables of an sfnt (TTF/OTF) file, by tag. */
export function sfntTables(buf: Uint8Array): Map<string, Uint8Array> {
  const r = new Reader(buf);
  const tag = r.tag(0);
  if (tag === "ttcf") throw new FontError("Font collections (.ttc) aren't supported. Upload the separate font files.");
  const n = r.u16(4);
  if (n === 0 || n > MAX_TABLES) throw damaged();
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < n; i++) {
    const at = 12 + i * 16;
    out.set(r.tag(at), r.slice(r.u32(at + 8), r.u32(at + 12)));
  }
  return out;
}

/** A WOFF (1.0) file as a plain sfnt: each table inflated, laid out again with 4-byte padding. */
export function woffToSfnt(buf: Uint8Array, maxBytes = 40 * 1024 * 1024): Uint8Array {
  const r = new Reader(buf);
  if (r.tag(0) !== "wOFF") throw damaged();
  const flavor = r.u32(4);
  const n = r.u16(12);
  if (n === 0 || n > MAX_TABLES) throw damaged();
  const total = r.u32(16);
  if (total > maxBytes) throw new FontError("This font is too large once unpacked.");
  const tables: { tag: string; checksum: number; data: Uint8Array }[] = [];
  for (let i = 0; i < n; i++) {
    const at = 44 + i * 20;
    const tag = r.tag(at);
    const offset = r.u32(at + 4);
    const compLength = r.u32(at + 8);
    const origLength = r.u32(at + 12);
    const checksum = r.u32(at + 16);
    if (origLength > maxBytes) throw damaged();
    const raw = r.slice(offset, compLength);
    let data: Uint8Array;
    if (compLength < origLength) {
      try {
        data = new Uint8Array(inflateSync(raw, { maxOutputLength: origLength }));
      } catch {
        throw damaged();
      }
      if (data.length !== origLength) throw damaged();
    } else data = raw;
    tables.push({ tag, checksum, data });
  }
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const headerLen = 12 + n * 16;
  const size = tables.reduce((s, t) => s + ((t.data.length + 3) & ~3), headerLen);
  if (size > maxBytes) throw new FontError("This font is too large once unpacked.");
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, flavor);
  dv.setUint16(4, n);
  let pow = 1;
  let log = 0;
  while (pow * 2 <= n) (pow *= 2), log++;
  dv.setUint16(6, pow * 16);
  dv.setUint16(8, log);
  dv.setUint16(10, n * 16 - pow * 16);
  let off = headerLen;
  tables.forEach((t, i) => {
    const at = 12 + i * 16;
    for (let k = 0; k < 4; k++) out[at + k] = t.tag.charCodeAt(k);
    dv.setUint32(at + 4, t.checksum);
    dv.setUint32(at + 8, off);
    dv.setUint32(at + 12, t.data.length);
    out.set(t.data, off);
    off += (t.data.length + 3) & ~3;
  });
  return out;
}

/** UTF-16BE (Windows/Unicode name records) or Mac Roman (treated as Latin-1) to a string. */
function decodeName(bytes: Uint8Array, utf16: boolean): string {
  let s = "";
  if (utf16) for (let i = 0; i + 1 < bytes.length; i += 2) s += String.fromCharCode((bytes[i]! << 8) | bytes[i + 1]!);
  else for (const c of bytes) s += String.fromCharCode(c);
  // Control characters never belong in a name (and must not reach CSS or the UI).
  return s.replace(/[\u0000-\u001f\u007f]/g, "").trim();
}

/** Name records by id, preferring Windows English, then any Unicode, then Mac. */
export function readNames(name: Uint8Array): Map<number, string> {
  const r = new Reader(name);
  const count = r.u16(2);
  const strings = r.u16(4);
  const best = new Map<number, { score: number; value: string }>();
  for (let i = 0; i < Math.min(count, 2000); i++) {
    const at = 6 + i * 12;
    const platform = r.u16(at);
    const encoding = r.u16(at + 2);
    const lang = r.u16(at + 4);
    const id = r.u16(at + 6);
    const length = r.u16(at + 8);
    const offset = r.u16(at + 10);
    if (id > 25) continue;
    let score = 0;
    if (platform === 3 && (encoding === 1 || encoding === 10)) score = lang === 0x409 ? 4 : 3;
    else if (platform === 0) score = 2;
    else if (platform === 1 && encoding === 0) score = lang === 0 ? 1.5 : 1;
    else continue;
    if ((best.get(id)?.score ?? 0) >= score) continue;
    let bytes: Uint8Array;
    try {
      bytes = r.slice(strings + offset, length);
    } catch {
      continue;
    }
    const value = decodeName(bytes, platform !== 1);
    if (value) best.set(id, { score, value });
  }
  return new Map([...best].map(([k, v]) => [k, v.value]));
}

export interface FontInfo {
  /** The family the face belongs to (typographic family when the font has one). */
  family: string;
  /** The style name inside the family, e.g. "SemiBold Italic". */
  subfamily: string;
  fullName: string;
  /** "400", or for a variable font its weight range ("100 900"). */
  weight: string;
  style: "normal" | "italic";
  variable: boolean;
  /** Variable axes, e.g. [{ tag: "wght", min: 100, max: 900 }]. */
  axes: { tag: string; min: number; max: number }[];
  fallback: "sans" | "serif" | "mono";
}

const clampWeight = (w: number) => Math.min(900, Math.max(100, Math.round(w)));

/** Read what a font file is: family, weight, italic, axes, and its generic fallback. */
export function fontInfo(sfnt: Uint8Array): FontInfo {
  const tables = sfntTables(sfnt);
  const nameT = tables.get("name");
  if (!nameT) throw damaged();
  const names = readNames(nameT);
  const family = (names.get(16) ?? names.get(1) ?? "").slice(0, 80);
  if (!family) throw new FontError("This font has no family name.");
  const subfamily = (names.get(17) ?? names.get(2) ?? "Regular").slice(0, 80);
  const fullName = (names.get(4) ?? `${family} ${subfamily}`).slice(0, 120);

  let weight = 400;
  let italic = /italic|oblique/i.test(subfamily);
  let fallback: FontInfo["fallback"] = "sans";
  const os2 = tables.get("OS/2");
  if (os2 && os2.length >= 64) {
    const r = new Reader(os2);
    const w = r.u16(4);
    // A few old fonts use 1–9 instead of 100–900.
    weight = w >= 1 && w <= 9 ? w * 100 : w || 400;
    const sel = r.u16(62);
    if (sel & 0x1 || sel & 0x200) italic = true;
    const cls = r.u8(30);
    if ([1, 2, 3, 4, 5, 7].includes(cls)) fallback = "serif";
  } else {
    const head = tables.get("head");
    if (head && head.length >= 46 && new Reader(head).u16(44) & 0x2) italic = true;
  }
  if (fallback === "sans" && /\bserif\b/i.test(family) && !/sans/i.test(family)) fallback = "serif";
  const post = tables.get("post");
  if (post && post.length >= 16 && new Reader(post).u32(12) !== 0) fallback = "mono";

  const axes: FontInfo["axes"] = [];
  const fvar = tables.get("fvar");
  if (fvar) {
    const r = new Reader(fvar);
    const axesOffset = r.u16(4);
    const count = Math.min(r.u16(8), 64);
    const size = r.u16(10);
    for (let i = 0; i < count; i++) {
      const at = axesOffset + i * size;
      axes.push({ tag: r.tag(at), min: r.fixed(at + 4), max: r.fixed(at + 12) });
    }
  }
  const wght = axes.find((a) => a.tag === "wght");
  const lo = wght ? clampWeight(wght.min) : clampWeight(weight);
  const hi = wght ? clampWeight(wght.max) : lo;
  return {
    family,
    subfamily,
    fullName,
    weight: hi > lo ? `${lo} ${hi}` : String(lo),
    style: italic ? "italic" : "normal",
    variable: axes.length > 0,
    axes,
    fallback,
  };
}

/** The common names for a weight ("SemiBold"), for labels. */
export function weightName(w: number): string {
  const names: [number, string][] = [[100, "Thin"], [200, "ExtraLight"], [300, "Light"], [400, "Regular"], [500, "Medium"], [600, "SemiBold"], [700, "Bold"], [800, "ExtraBold"], [900, "Black"]];
  return names.reduce((a, b) => (Math.abs(b[0] - w) < Math.abs(a[0] - w) ? b : a))[1];
}

/** A family name that's safe as a CSS family and readable: letters, digits, spaces and . _ - only. */
export function cleanFamilyName(raw: string): string {
  return raw.normalize("NFC").replace(/[^\p{L}\p{N} ._-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 60);
}

/** Limits: one font file, one zip, files in a zip, unpacked zip size, families, styles per family. */
export const FONT_LIMITS = { file: 10 * 1024 * 1024, zip: 40 * 1024 * 1024, zipFiles: 60, unzipped: 120 * 1024 * 1024, families: 200, faces: 48 } as const;
const FONT_EXT = /\.(ttf|otf|woff2?)$/i;

/** The font files inside an upload: the file itself, or every font in a zip (with the zip's limits). */
export function unpack(name: string, data: Uint8Array): { name: string; data: Uint8Array }[] {
  const isZip = data[0] === 0x50 && data[1] === 0x4b;
  if (!isZip) return [{ name, data }];
  let count = 0;
  let total = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter: (f) => {
        const base = f.name.split("/").pop() ?? "";
        if (f.name.startsWith("__MACOSX/") || base.startsWith(".") || !FONT_EXT.test(base)) return false;
        // Sizes come from the zip's own directory; inflating checks them, so a zip bomb can't get past this.
        if (f.originalSize > FONT_LIMITS.file) throw new FontError(`${base} is larger than ${FONT_LIMITS.file / 1048576} MB.`);
        total += f.originalSize;
        if (++count > FONT_LIMITS.zipFiles) throw new FontError(`A zip can hold at most ${FONT_LIMITS.zipFiles} font files.`);
        if (total > FONT_LIMITS.unzipped) throw new FontError("The fonts in this zip are too large altogether.");
        return true;
      },
    });
  } catch (e) {
    if (e instanceof FontError) throw e;
    throw new FontError("That zip file couldn't be opened.");
  }
  const out = Object.entries(files).map(([n, d]) => ({ name: n.split("/").pop()!, data: d }));
  if (!out.length) throw new FontError("There are no font files (TTF, OTF, WOFF or WOFF2) in that zip.");
  return out;
}

