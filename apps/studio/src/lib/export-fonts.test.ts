import { Course } from "@carmia/schema";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { withUsedFonts, mediaUrls } = await import("./export");

const face = (family: string, weight: string, style: "normal" | "italic" = "normal") => ({ family, src: `/assets/${family}-${weight}-${style}.woff2`, weight, style, format: "woff2" as const });

const course = (brand: Record<string, unknown>, fonts: ReturnType<typeof face>[]) =>
  Course.parse({ id: "c1", title: "Fonts", lessons: [{ id: "l1", title: "One" }], theme: { preset: "modern", brand: { primary: "#2f5bea", ...brand }, fonts } });

describe("packaged fonts", () => {
  it("keeps only the faces of the fonts the course uses", () => {
    const c = course({ headingFont: "Acme Display", bodyFont: "Acme Text" }, [face("Acme Display", "700"), face("Acme Text", "400"), face("Acme Text", "400", "italic"), face("Old Brand", "400")]);
    const out = withUsedFonts(c);
    expect(out.theme.fonts?.map((f) => f.family)).toEqual(["Acme Display", "Acme Text", "Acme Text"]);
    expect([...mediaUrls(out)].some((u) => u.includes("Old Brand"))).toBe(false);
  });
  it("leaves a course whose faces are all in use untouched", () => {
    const c = course({ headingFont: "Acme Display", bodyFont: "Acme Display" }, [face("Acme Display", "700"), face("Acme Display", "400")]);
    expect(withUsedFonts(c)).toBe(c);
  });
  it("counts the UI font", () => {
    const c = course({ uiFont: "Acme UI" }, [face("Acme UI", "600"), face("Other", "400")]);
    expect(withUsedFonts(c).theme.fonts?.map((f) => f.family)).toEqual(["Acme UI"]);
  });
  it("carries fonts given to some words, only while some words use them", () => {
    const c = course({ headingFont: "Acme Display" }, [face("Acme Display", "700")]);
    c.theme.textFonts = [face("Hand", "400"), face("Left Behind", "400")];
    c.lessons[0]!.blocks = Course.parse({ ...c, lessons: [{ id: "l", title: "L", blocks: [{ id: "b", type: "text", content: { body: `<p><span style="font-family: 'Hand'">Hi</span></p>` } }] }] }).lessons[0]!.blocks;
    const out = withUsedFonts(c);
    expect(out.theme.textFonts?.map((f) => f.family)).toEqual(["Hand"]);
    expect([...mediaUrls(out)].filter((u) => u.includes("Hand"))).toHaveLength(1);
  });
});
