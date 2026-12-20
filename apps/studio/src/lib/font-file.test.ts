import { existsSync, readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cleanFamilyName, fontFormat, fontInfo, FontError, woffToSfnt, weightName } from "./font-file";

/* A tiny, hand-built sfnt with just the tables the reader looks at. */
const be16 = (n: number) => [(n >> 8) & 255, n & 255];
const be32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];

function nameTable(names: Record<number, string>, mac = false): Uint8Array {
  const recs: number[] = [];
  const strs: number[] = [];
  for (const [id, s] of Object.entries(names)) {
    const bytes = mac ? [...s].map((c) => c.charCodeAt(0)) : [...s].flatMap((c) => be16(c.charCodeAt(0)));
    recs.push(...(mac ? [...be16(1), ...be16(0), ...be16(0)] : [...be16(3), ...be16(1), ...be16(0x409)]), ...be16(Number(id)), ...be16(bytes.length), ...be16(strs.length));
    strs.push(...bytes);
  }
  const count = Object.keys(names).length;
  return new Uint8Array([...be16(0), ...be16(count), ...be16(6 + count * 12), ...recs, ...strs]);
}

function os2(weight: number, fsSelection: number, familyClass = 8): Uint8Array {
  const b = new Uint8Array(96);
  b.set(be16(weight), 4);
  b[30] = familyClass;
  b.set(be16(fsSelection), 62);
  return b;
}

function post(fixedPitch: boolean): Uint8Array {
  const b = new Uint8Array(32);
  b.set(be32(fixedPitch ? 1 : 0), 12);
  return b;
}

function fvar(axes: { tag: string; min: number; max: number }[]): Uint8Array {
  const head = [...be16(1), ...be16(0), ...be16(16), ...be16(2), ...be16(axes.length), ...be16(20), ...be16(0), ...be16(0)];
  const body = axes.flatMap((a) => [...[...a.tag].map((c) => c.charCodeAt(0)), ...be32(a.min * 65536), ...be32(((a.min + a.max) / 2) * 65536), ...be32(a.max * 65536), ...be16(0), ...be16(256)]);
  return new Uint8Array([...head, ...body]);
}

function sfnt(tables: Record<string, Uint8Array>, flavor = 0x00010000): Uint8Array {
  const tags = Object.keys(tables).sort();
  const header = 12 + tags.length * 16;
  let off = header;
  const dir: number[] = [];
  const data: number[] = [];
  for (const t of tags) {
    const d = tables[t]!;
    dir.push(...[...t].map((c) => c.charCodeAt(0)), ...be32(0), ...be32(off), ...be32(d.length));
    const padded = [...d, ...new Array((4 - (d.length % 4)) % 4).fill(0)];
    data.push(...padded);
    off += padded.length;
  }
  return new Uint8Array([...be32(flavor), ...be16(tags.length), ...be16(0), ...be16(0), ...be16(0), ...dir, ...data]);
}

function woff(font: Uint8Array): Uint8Array {
  const n = (font[4]! << 8) | font[5]!;
  const tables: { tag: number[]; data: Uint8Array; orig: number }[] = [];
  for (let i = 0; i < n; i++) {
    const at = 12 + i * 16;
    const off = ((font[at + 8]! << 24) >>> 0) + (font[at + 9]! << 16) + (font[at + 10]! << 8) + font[at + 11]!;
    const len = ((font[at + 12]! << 24) >>> 0) + (font[at + 13]! << 16) + (font[at + 14]! << 8) + font[at + 15]!;
    const raw = font.subarray(off, off + len);
    const comp = new Uint8Array(deflateSync(raw));
    tables.push({ tag: [...font.subarray(at, at + 4)], data: comp.length < raw.length ? comp : raw, orig: len });
  }
  let off = 44 + n * 20;
  const dir: number[] = [];
  const body: number[] = [];
  for (const t of tables) {
    dir.push(...t.tag, ...be32(off), ...be32(t.data.length), ...be32(t.orig), ...be32(0));
    const padded = [...t.data, ...new Array((4 - (t.data.length % 4)) % 4).fill(0)];
    body.push(...padded);
    off += padded.length;
  }
  const head = [..."wOFF"].map((c) => c.charCodeAt(0)).concat(be32(0x00010000), be32(off), be16(n), be16(0), be32(font.length), be16(1), be16(0), be32(0), be32(0), be32(0), be32(0), be32(0));
  return new Uint8Array([...head, ...dir, ...body]);
}

describe("font files", () => {
  it("recognizes formats by their bytes, not their names", () => {
    expect(fontFormat(new Uint8Array([0, 1, 0, 0]))).toBe("ttf");
    expect(fontFormat(new TextEncoder().encode("OTTO"))).toBe("otf");
    expect(fontFormat(new TextEncoder().encode("wOFF"))).toBe("woff");
    expect(fontFormat(new TextEncoder().encode("wOF2"))).toBe("woff2");
    expect(fontFormat(new TextEncoder().encode("<svg"))).toBeNull();
    expect(fontFormat(new Uint8Array([0]))).toBeNull();
  });

  it("reads family, style, weight and italic from the name and OS/2 tables", () => {
    const f = sfnt({ name: nameTable({ 1: "Acme Sans SemiBold", 2: "Italic", 4: "Acme Sans SemiBold Italic", 16: "Acme Sans", 17: "SemiBold Italic" }), "OS/2": os2(600, 0x1), post: post(false) });
    expect(fontInfo(f)).toMatchObject({ family: "Acme Sans", subfamily: "SemiBold Italic", weight: "600", style: "italic", variable: false, fallback: "sans" });
  });

  it("uses the legacy family name when there's no typographic one; Mac names work too", () => {
    const f = sfnt({ name: nameTable({ 1: "Old Face", 2: "Bold" }, true), "OS/2": os2(700, 0x20, 2) });
    expect(fontInfo(f)).toMatchObject({ family: "Old Face", weight: "700", style: "normal", fallback: "serif" });
  });

  it("reads a variable font's weight range and treats fixed-pitch fonts as mono", () => {
    const f = sfnt({ name: nameTable({ 1: "Flex Mono" }), "OS/2": os2(400, 0x40), post: post(true), fvar: fvar([{ tag: "wght", min: 100, max: 900 }, { tag: "wdth", min: 75, max: 100 }]) });
    const info = fontInfo(f);
    expect(info).toMatchObject({ family: "Flex Mono", weight: "100 900", variable: true, fallback: "mono" });
    expect(info.axes.map((a) => a.tag)).toEqual(["wght", "wdth"]);
  });

  it("maps old 1–9 weights and clamps out-of-range ones", () => {
    expect(fontInfo(sfnt({ name: nameTable({ 1: "A" }), "OS/2": os2(7, 0) })).weight).toBe("700");
    expect(fontInfo(sfnt({ name: nameTable({ 1: "A" }), "OS/2": os2(1000, 0) })).weight).toBe("900");
  });

  it("unpacks WOFF to the same tables", () => {
    const f = sfnt({ name: nameTable({ 1: "Wrapped", 2: "Regular" }), "OS/2": os2(400, 0x40), post: post(false) });
    const back = woffToSfnt(woff(f));
    expect(fontInfo(back)).toMatchObject({ family: "Wrapped", weight: "400", style: "normal" });
  });

  it("refuses damaged files, collections and files with no name", () => {
    expect(() => fontInfo(new Uint8Array([0, 1, 0, 0, 0, 5]))).toThrow(FontError);
    expect(() => fontInfo(new Uint8Array([0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 110, 97, 109, 101, 0, 0, 0, 0, 0, 0, 255, 255, 0, 0, 0, 40]))).toThrow(FontError);
    expect(() => fontInfo(new TextEncoder().encode("ttcf\0\0\0\0"))).toThrow(/collections/);
    expect(() => fontInfo(sfnt({ "OS/2": os2(400, 0) }))).toThrow(FontError);
    // A WOFF claiming a huge unpacked size.
    const w = woff(sfnt({ name: nameTable({ 1: "Big" }) }));
    w.set(be32(0x7fffffff), 16);
    expect(() => woffToSfnt(w)).toThrow(/too large/);
  });

  it("strips control characters from names and keeps family names CSS-safe", () => {
    const f = sfnt({ name: nameTable({ 1: "Evil\u0000Font" }) });
    expect(fontInfo(f).family).toBe("EvilFont");
    expect(cleanFamilyName('Acme"; } body{color:red} /*')).toBe("Acme bodycolorred");
    expect(cleanFamilyName("  Brand   Sans  ")).toBe("Brand Sans");
  });

  it("names weights", () => {
    expect(weightName(600)).toBe("SemiBold");
    expect(weightName(450)).toBe("Regular");
  });

  const lato = "/usr/share/fonts/lato-fonts/Lato-SemiboldItalic.ttf";
  it.skipIf(!existsSync(lato))("reads a real font (Lato SemiBold Italic) and converts it to WOFF2 and back", async () => {
    const buf = new Uint8Array(readFileSync(lato));
    expect(fontInfo(buf)).toMatchObject({ family: "Lato", weight: "600", style: "italic" });
    const { compress, decompress } = await import("wawoff2");
    const w2 = await compress(buf);
    expect(fontFormat(w2)).toBe("woff2");
    expect(w2.length).toBeLessThan(buf.length * 0.6);
    expect(fontInfo(await decompress(w2))).toMatchObject({ family: "Lato", weight: "600", style: "italic" });
  });
});

describe("zips of fonts", async () => {
  const { zipSync } = await import("fflate");
  const { unpack, FONT_LIMITS } = await import("./font-file");
  const font = sfnt({ name: nameTable({ 1: "Zipped" }) });
  it("takes the fonts and ignores everything else", () => {
    const zip = zipSync({ "Family/Zipped-Regular.ttf": font, "Family/OFL.txt": new TextEncoder().encode("license"), "__MACOSX/Family/._Zipped-Regular.ttf": font, ".DS_Store": new Uint8Array(4) });
    expect(unpack("family.zip", zip).map((f) => f.name)).toEqual(["Zipped-Regular.ttf"]);
  });
  it("a single font passes straight through", () => {
    expect(unpack("a.ttf", font)).toHaveLength(1);
  });
  it("refuses a zip with no fonts, too many fonts, or a file too large when unpacked", () => {
    expect(() => unpack("x.zip", zipSync({ "readme.txt": new Uint8Array(3) }))).toThrow(/no font files/);
    const many = Object.fromEntries(Array.from({ length: FONT_LIMITS.zipFiles + 1 }, (_, i) => [`f${i}.ttf`, font]));
    expect(() => unpack("x.zip", zipSync(many))).toThrow(/at most/);
    const big = zipSync({ "huge.ttf": new Uint8Array(FONT_LIMITS.file + 1) }, { level: 9 });
    expect(big.length).toBeLessThan(100_000);
    expect(() => unpack("x.zip", big)).toThrow(/larger than/);
    expect(() => unpack("x.zip", new Uint8Array([0x50, 0x4b, 1, 2, 3]))).toThrow(/couldn't be opened/);
  });
});
