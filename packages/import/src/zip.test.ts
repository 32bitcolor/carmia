import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { makeDocx, makeRiseZip, PNG } from "./fixtures/build.ts";
import { importFile } from "./index.ts";
import { checkZip, listZip, mightBeBundle, safeEntryName, splitBundle, unpackZip, ZIP_LIMITS } from "./zip.ts";

const rise = (title: string) => makeRiseZip({ course: { id: "r", title, lessons: [{ id: "l", title: "One", type: "blocks", items: [{ id: "b", type: "text", variant: "paragraph", items: [{ id: "i", paragraph: "<p>Hi</p>" }] }, { id: "b2", type: "image", variant: "centered", items: [{ id: "i2", media: { image: { key: "pic.png" } } }] }] }] } }, { "pic.png": PNG });
const docx = (title: string) => makeDocx([{ style: "Title", text: title }, { style: "Heading1", text: "A" }, { text: "B" }]);

describe("zip safety", () => {
  it("lists entries without unpacking", () => {
    const z = zipSync({ "a.txt": strToU8("hello"), "dir/b.txt": strToU8("x".repeat(1000)) });
    expect(listZip(z).map((e) => [e.name, e.originalSize])).toEqual([["a.txt", 5], ["dir/b.txt", 1000]]);
  });
  it("refuses a zip bomb (huge unpacked size for its packed size)", () => {
    const bomb = zipSync({ "zeros.bin": new Uint8Array(50 * 1024 * 1024) }, { level: 9 });
    expect(() => checkZip(listZip(bomb))).toThrow(/zip bomb/);
  });
  it("refuses a zip that unpacks to more than the total limit", () => {
    expect(() => checkZip([{ name: "a", size: ZIP_LIMITS.totalBytes, originalSize: ZIP_LIMITS.totalBytes + 1 }])).toThrow(/unpacks to more than/);
  });
  it("refuses something that isn't a zip with a friendly message", () => {
    expect(() => listZip(new Uint8Array([0x50, 0x4b, 1, 2, 3]))).toThrow(/couldn't be opened/);
  });
  it("normalizes hostile entry names (no traversal, no absolute paths)", () => {
    expect(safeEntryName("../../etc/passwd")).toBe("etc/passwd");
    expect(safeEntryName("/abs/./x\\..\\y.png")).toBe("abs/x/y.png");
    const z = zipSync({ "../evil.md": strToU8("# x") });
    expect(Object.keys(unpackZip(z).files)).toEqual(["evil.md"]);
  });
  it("importing a bomb fails before anything unpacks", async () => {
    const bomb = zipSync({ "a.md": new Uint8Array(50 * 1024 * 1024) }, { level: 9 });
    await expect(importFile("bomb.zip", bomb)).rejects.toThrow(/zip bomb/);
  });
});

describe("bundles: a zip of several courses", () => {
  it("a single Rise export isn't a bundle", () => {
    expect(mightBeBundle(listZip(rise("One")))).toBe(false);
    expect(splitBundle(rise("One"))).toBeNull();
  });
  it("a Markdown document with its pictures isn't a bundle", () => {
    expect(splitBundle(zipSync({ "notes/page.md": strToU8("# Hi\n\n![a](img.png)"), "notes/img.png": PNG }))).toBeNull();
  });
  it("splits exports, documents and loose Markdown; lists what isn't a course", () => {
    const z = zipSync({
      "exports/safety.zip": rise("Safety"),
      "exports/policy.docx": docx("Policy"),
      "exports/guide/guide.md": strToU8("# Guide\n\n![x](shot.png)"),
      "exports/guide/shot.png": PNG,
      "exports/readme.txt": strToU8("read me"),
      "__MACOSX/._safety.zip": strToU8("junk"),
      ".DS_Store": strToU8("junk"),
    });
    const b = splitBundle(z)!;
    expect(b.files.map((f) => f.name).sort()).toEqual(["guide.zip", "policy.docx", "safety.zip"]);
    expect(b.ignored).toEqual(["exports/readme.txt"]);
    // The Markdown file travels with its picture.
    expect(Object.keys(unzipSync(b.files.find((f) => f.name === "guide.zip")!.data)).sort()).toEqual(["guide.md", "shot.png"]);
  });
  it("unzipped Rise exports in one zip become one course each", async () => {
    const one = unzipSync(rise("First"));
    const two = unzipSync(rise("Second"));
    const z = zipSync({ ...Object.fromEntries(Object.entries(one).map(([k, v]) => [`First/${k}`, v])), ...Object.fromEntries(Object.entries(two).map(([k, v]) => [`Second/${k}`, v])) });
    expect(mightBeBundle(listZip(z))).toBe(true);
    const b = splitBundle(z)!;
    expect(b.files.map((f) => f.name)).toEqual(["First.zip", "Second.zip"]);
    const r = await importFile(b.files[1]!.name, b.files[1]!.data);
    expect(r.course.title).toBe("Second");
    expect(r.media.size).toBe(1); // its picture came along
  });
});
