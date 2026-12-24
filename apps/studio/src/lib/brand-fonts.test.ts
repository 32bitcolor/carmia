import type { CourseInput, ThemeSettings } from "@carmia/schema";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ prisma: {}, rootPrisma: {} }));
vi.mock("./live-docs", () => ({}));
vi.mock("./audit", () => ({}));
vi.mock("./fonts", () => ({ findGoogleFont: async () => null }));
const face = (weight: string, style: "normal" | "italic" = "normal") => ({ src: `/assets/${weight}${style[0]}.woff2`, weight, style });
vi.mock("./font-library", () => ({ listFamilies: async () => [{ id: "1", name: "Acme Sans", fallback: "sans", faces: [face("300"), face("400"), face("400", "italic"), face("700"), face("900")] }] }));

type ThemeInput = NonNullable<CourseInput["theme"]>;
const { withFontFiles } = await import("./brand-kits");
const before = { brand: { bodyFont: "Old Serif", headingWeight: 900 }, fonts: [{ family: "Old Serif", src: "/assets/old.woff2", weight: "400", style: "normal" }, { family: "Unused", src: "/assets/unused.woff2", weight: "400", style: "normal" }] } as unknown as ThemeSettings;

describe("fonts named in a theme", () => {
  it("come from the organization's own library first, with only the files they need", async () => {
    const t = await withFontFiles<ThemeInput>({ brand: { headingFont: "acme sans" } }, before, "u");
    expect(t.brand).toMatchObject({ headingFont: "Acme Sans", headingFallback: "sans", headingWeight: 900 });
    // The body font stays with its file; a font nothing uses is dropped.
    expect(t.fonts!.map((f) => f.src)).toEqual(["/assets/old.woff2", "/assets/900n.woff2"]);
  });
  it("a built-in font needs no files, and a theme without fonts is left alone", async () => {
    expect((await withFontFiles<ThemeInput>({ brand: { bodyFont: "Inter" } }, undefined, "u")).fonts).toEqual([]);
    const theme = { mode: "dark" as const };
    expect(await withFontFiles(theme, before, "u")).toBe(theme);
  });
  it("a font that can't be found keeps its name, and is reported", async () => {
    const missing: string[] = [];
    expect((await withFontFiles({ brand: { bodyFont: "Nope", headingFont: "Inter" } }, undefined, "u", missing)).brand).toMatchObject({ bodyFont: "Nope", headingFallback: "sans" });
    expect(missing).toEqual(["Nope"]);
  });
});
