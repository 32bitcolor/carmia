import { contrast, resolveTheme, SURFACES } from "@carmia/design";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyKit, contrastReport, kitToTheme, lockViolations } from "./apply.ts";
import { inferColors, normalizeColor } from "./colors.ts";
import { parseCss, parseTailwindConfig } from "./css.ts";
import { resolveDraft } from "./draft.ts";
import { toCssVariables, toDTCG, toSkillMarkdown, toTailwind } from "./export.ts";
import { primaryFamily, readableFamily } from "./fonts.ts";
import { BrandKit } from "./kit.ts";
import { inferFromSite, type SiteFacts } from "./site.ts";
import { faceFromFilename, parseMarkdown, parseSkillPackage } from "./skill.ts";
import { parseTokens } from "./tokens.ts";

const fixture = (f: string) => readFileSync(join(import.meta.dirname, "fixtures", f), "utf8");

describe("Claude brand skill package", () => {
  const { kit, fonts } = resolveDraft(parseSkillPackage({ "brand-guidelines/SKILL.md": fixture("claude-brand-skill.md") }));
  it("finds the brand name", () => expect(kit.name).toBe("Anthropic"));
  it("assigns color roles from the surrounding words", () => {
    expect(kit.colors.primary).toBe("#d97757");
    expect(kit.colors.secondary).toBe("#6a9bcc");
    expect(kit.colors.accent).toBe("#788c5d");
    expect(["#b0aea5", "#141413"]).toContain(kit.colors.neutral);
  });
  it("reads typefaces and their fallbacks", () => {
    expect(fonts.heading.family).toBe("Poppins");
    expect(fonts.body.family).toBe("Lora");
    expect(kit.typography.body.fallback).toBe("serif");
    expect(kit.typography.heading.fallback).toBe("sans");
  });
  it("reads voice and do/don't guidance", () => {
    expect(kit.guidance.voice).toMatch(/intellectually honest/);
    expect(kit.guidance.do).toContain("Use generous whitespace");
    expect(kit.guidance.dont.join(" ")).toMatch(/pure black/);
  });
  it("produces an AA-compliant theme", () => expect(contrastReport(kit).pass).toBe(true));
});

describe("design tokens (DTCG)", () => {
  const { kit, fonts } = resolveDraft(parseTokens(fixture("northwind.tokens.json")));
  it("resolves aliases and uses the named roles", () => {
    expect(kit.colors.primary).toBe("#0b7f70");
    expect(kit.colors.secondary).toBe("#1b3a5c");
    expect(kit.colors.accent).toBe("#f2a541");
  });
  it("reads font families and radius", () => {
    expect(fonts.heading.family).toBe("Space Grotesk Variable"); // bundled
    expect(kit.typography.heading.source).toBe("bundled");
    expect(fonts.body.family).toBe("Source Serif 4");
    expect(kit.typography.body.fallback).toBe("serif");
    expect(kit.shape).toBe("soft");
  });
  it("handles Tokens Studio style (value/type) and Figma variables", () => {
    const ts = parseTokens({ global: { primary: { value: "#ff5500", type: "color" }, fontFamilies: { heading: { value: "Mulish", type: "fontFamilies" } } } });
    expect(resolveDraft(ts).kit.colors.primary).toBe("#ff5500");
    const figma = parseTokens({ variables: [{ name: "Brand/Primary", type: "COLOR", value: { r: 0, g: 0.4, b: 1, a: 1 } }] });
    expect(resolveDraft(figma).kit.colors.primary).toBe("#0066ff");
  });
});

describe("CSS and Tailwind", () => {
  it("reads a shadcn theme (HSL triplets), skipping .dark", () => {
    const { kit, fonts } = resolveDraft(parseCss(fixture("shadcn.css")));
    expect(kit.colors.primary).toBe(normalizeColor("hsl(262.1 83.3% 57.8%)"));
    expect(fonts.body.family).toBe("Plus Jakarta Sans");
    expect(fonts.heading.family).toBe("Fraunces Variable");
    expect(kit.shape).toBe("soft");
  });
  it("reads a Tailwind v4 @theme block", () => {
    const { kit } = resolveDraft(parseCss("@theme { --color-brand-500: oklch(0.62 0.19 150); --color-brand-600: oklch(0.55 0.17 150); --font-display: 'Sora', sans-serif; }"));
    expect(kit.colors.primary).toBe(normalizeColor("oklch(0.55 0.17 150)"));
  });
  it("reads tailwind.config.js without executing it", () => {
    const { kit, fonts } = resolveDraft(parseTailwindConfig(fixture("tailwind.config.js")));
    expect(kit.colors.primary).toBe("#e11d48");
    expect(fonts.heading.family).toBe("Outfit");
    expect(fonts.body.family).toBe("Inter Variable");
    expect(kit.shape).toBe("sharp");
  });
});

const site = (over: Partial<SiteFacts> = {}): SiteFacts => ({
  url: "https://www.acme.com/",
  title: "Acme | The platform for everything",
  cssVars: [{ name: "--bs-primary", value: "#0d6efd" }],
  colors: [
    { value: "#ffffff", area: 900000, kind: "bg" },
    { value: "#0b1f3a", area: 300000, kind: "bg" },
    { value: "#1f2933", area: 80000, kind: "text" },
  ],
  buttons: [{ bg: "#16a34a", fg: "#ffffff", radius: 999, text: "Start free", area: 9000, family: "Mulish" }],
  links: [{ color: "#15803d", count: 12 }],
  headings: [{ tag: "h1", family: '"Mulish", sans-serif', weight: 800, color: "#0b1f3a", size: 56 }],
  body: { family: '"Mulish", sans-serif', color: "#1f2933", bg: "#ffffff", size: 16 },
  header: { bg: "#ffffff", color: "#0b1f3a" },
  fontFaces: [{ family: "Mulish", src: "https://www.acme.com/fonts/mulish.woff2", weight: "200 1000", style: "normal" }],
  logos: [{ kind: "header", png: "iVBOR", alt: "Acme", width: 120, height: 32 }],
  ...over,
});

describe("website facts", () => {
  it("prefers the CTA button over an unused framework variable", () => {
    const { kit, fonts, logos } = resolveDraft(inferFromSite(site()));
    expect(kit.name).toBe("Acme");
    expect(kit.colors.primary).toBe("#16a34a");
    expect(kit.colors.secondary).toBe("#0b1f3a");
    expect(fonts.heading).toMatchObject({ family: "Mulish", weight: 800 });
    expect(fonts.heading.siteFaces).toHaveLength(1);
    expect(kit.shape).toBe("round");
    expect(logos[0]).toMatchObject({ kind: "primary", png: "iVBOR" });
  });
  it("detects dark sites", () => {
    const { kit } = resolveDraft(inferFromSite(site({ body: { family: "Inter", color: "#e5e7eb", bg: "#0a0a0a", size: 16 } })));
    expect(kit.mode).toBe("dark");
    expect(kit.base).toBe("nocturne");
  });
});

describe("helpers", () => {
  it("parses font lists and bundler-mangled names", () => {
    expect(primaryFamily('-apple-system, "Segoe UI", "Mulish", sans-serif')).toBe("Mulish");
    expect(primaryFamily("__Inter_a1b2c3, __Inter_Fallback_a1b2c3")).toBe("__Inter_a1b2c3");
    expect(readableFamily("__Inter_a1b2c3")).toBe("Inter");
    expect(readableFamily("proxima-nova")).toBe("Proxima Nova");
  });
  it("reads font file names", () => {
    expect(faceFromFilename("fonts/Mulish-SemiBoldItalic.woff2")).toEqual({ family: "Mulish", weight: "600", style: "italic" });
    expect(faceFromFilename("Inter[wght].ttf")).toEqual({ family: "Inter", weight: "100 900", style: "normal" });
    expect(faceFromFilename("SourceSerif4-Regular.otf")).toEqual({ family: "Source Serif4", weight: "400", style: "normal" });
  });
  it("leaves roles empty rather than inventing them", () => {
    const r = inferColors([{ value: "#2255ee", weight: 1 }]);
    expect(r.primary?.hex).toBe("#2255ee");
    expect(r.secondary).toBeUndefined();
  });
  it("reads markdown tables", () => {
    const d = parseMarkdown("# Zest\n\n## Colours\n\n| Name | Hex | Use |\n|---|---|---|\n| Zest Lime | #a3e635 | Primary brand colour |\n| Deep Forest | #14532d | Secondary |\n\n## Typography\n\n| Use | Font |\n|---|---|\n| Headlines | Bricolage Grotesque |\n| Body | Inter |\n");
    const { kit, fonts } = resolveDraft(d);
    expect(kit.name).toBe("Zest");
    expect(kit.colors.primary).toBe("#a3e635");
    expect(kit.colors.secondary).toBe("#14532d");
    expect(fonts.heading.family).toBe("Bricolage Grotesque");
    expect(fonts.body.family).toBe("Inter Variable");
  });
});

const sampleKit = BrandKit.parse({
  name: "Acme",
  colors: { primary: "#16a34a", secondary: "#0b1f3a", neutral: "#6b7280" },
  typography: { heading: { family: "Mulish", source: "google", weight: 800, faces: [{ family: "Mulish", src: "/assets/abc123.woff2", weight: "200 1000" }] }, body: { family: "Mulish", source: "google", faces: [{ family: "Mulish", src: "/assets/abc123.woff2", weight: "200 1000" }] } },
  logo: { primary: { src: "/assets/logo1.webp", alt: "Acme" } },
  locks: ["colors", "typography"],
});

describe("applying kits", () => {
  it("snapshots fonts (once) and the logo into the course", () => {
    const t = kitToTheme(sampleKit, { id: "k1", version: 3 });
    expect(t.fonts).toHaveLength(1);
    expect(t.kit).toEqual({ id: "k1", name: "Acme", version: 3, locks: ["colors", "typography"] });
    const course = { cover: { layout: "split", showLessonCount: true } } as never;
    expect(applyKit(course, sampleKit, { id: "k1", version: 3 }).cover.logo?.src).toBe("/assets/logo1.webp");
  });
  it("keeps the body's regular and italic files when headings use the same family in a heavier weight", () => {
    const face = (weight: string, style: "normal" | "italic", n: number) => ({ family: "Gibson", src: `/assets/g${n}.woff2`, weight, style });
    const k = BrandKit.parse({
      ...sampleKit,
      typography: {
        heading: { ...sampleKit.typography.heading, family: "Gibson", weight: 600, faces: [face("600", "normal", 6)] },
        body: { ...sampleKit.typography.body, family: "Gibson", faces: [face("400", "normal", 4), face("600", "normal", 6), face("400", "italic", 41)] },
      },
    });
    const fonts = kitToTheme(k, { id: "k", version: 1 }).fonts;
    expect(fonts.map((f) => `${f.weight} ${f.style}`).sort()).toEqual(["400 italic", "400 normal", "600 normal"]);
  });
  it("doesn't embed fonts whose license is unknown", () => {
    const k = BrandKit.parse({ ...sampleKit, typography: { ...sampleKit.typography, heading: { ...sampleKit.typography.heading, license: "unknown" }, body: { ...sampleKit.typography.body, license: "unknown" } } });
    expect(kitToTheme(k, { id: "k", version: 1 }).fonts).toEqual([]);
  });
  it("refuses changes to locked parts", () => {
    const theme = kitToTheme(sampleKit, { id: "k1", version: 1 });
    expect(lockViolations(theme, { brand: { primary: "#ff0000" } })).toHaveLength(1);
    expect(lockViolations(theme, { brand: { primary: "#16a34a" } })).toEqual([]);
    expect(lockViolations(theme, { mode: "dark" })).toEqual([]);
    expect(lockViolations(theme, { kit: null })).toHaveLength(1);
  });
  it("emits @font-face rules into the theme CSS", () => {
    expect(toCssVariables(sampleKit, (s) => s.replace("/assets/", "fonts/"))).toContain('src:url("fonts/abc123.woff2") format("woff2")');
  });
});

describe("exports", () => {
  it("DTCG tokens", () => {
    const t = toDTCG(sampleKit) as { color: { brand: { primary: { $value: string } } }; font: { heading: { $value: string[] } } };
    expect(t.color.brand.primary.$value).toBe("#16a34a");
    expect(t.font.heading.$value[0]).toBe("Mulish");
  });
  it("Tailwind @theme", () => expect(toTailwind(sampleKit)).toMatch(/--color-primary-500: #[0-9a-f]{6};/));
  it("Claude skill package", () => {
    const md = toSkillMarkdown(sampleKit, { logos: [{ path: "assets/logo.png", kind: "primary" }], fonts: [] });
    expect(md).toMatch(/^---\nname: acme-brand\ndescription: /);
    expect(md).toContain("`#16a34a`");
    expect(md).toContain("assets/logo.png");
    // The exported skill re-imports to the same colors.
    expect(resolveDraft(parseMarkdown(md)).kit.colors.primary).toBe("#16a34a");
  });
});

describe("contrast contract with brand neutrals and fonts", () => {
  const neutrals = ["#6b7280", "#b0aea5", "#78716c", "#334155", "#e8e6dc", "#000000", "#7c3aed"];
  const primaries = Array.from({ length: 18 }, (_, i) => `oklch(${[0.4, 0.6, 0.8][i % 3]} 0.15 ${i * 20})`);
  for (const mode of ["light", "dark"] as const) {
    it(`${mode}: AA holds on every surface`, () => {
      const failures: string[] = [];
      for (const neutral of neutrals)
        for (const primary of primaries) {
          const t = resolveTheme({ preset: "meridian", mode, brand: { primary, neutral } });
          for (const s of SURFACES) {
            const v = t.surfaces[s];
            for (const [k, min] of [["fg", 4.5], ["fgMuted", 4.5], ["accent", 4.5], ["focus", 3]] as const) if (contrast(v[k], v.bg) < min) failures.push(`${primary}/${neutral} ${s}.${k}`);
            if (contrast(v.fillFg, v.fill) < 4.5) failures.push(`${primary}/${neutral} ${s}.fill`);
          }
        }
      expect(failures.slice(0, 5)).toEqual([]);
    });
  }
});

describe("real site: jumpcloud.com (captured scrape)", () => {
  const facts = JSON.parse(fixture("jumpcloud.site.json")) as SiteFacts;
  const { kit, fonts, logos } = resolveDraft(inferFromSite(facts));
  it("reads the brand", () => {
    expect(kit.name).toBe("JumpCloud");
    expect(kit.colors.primary).toBe("#002b49");
    expect(kit.colors.neutral).not.toBe("#000000");
    expect(fonts.heading).toMatchObject({ family: "Canada Type Gibson", weight: 600 });
    expect(fonts.heading.siteFaces).toEqual([]); // Adobe Fonts files are never offered for self-hosting
    expect(logos[0]?.kind).toBe("primary");
  });
  it("is AA-compliant", () => expect(contrastReport(kit).pass).toBe(true));
});

describe("sample course", async () => {
  const { brandSampleCourse } = await import("./sample.ts");
  it("is a valid course carrying the kit's theme and logo", () => {
    const c = brandSampleCourse(sampleKit, { id: "k1", version: 2 });
    expect(c.theme.kit?.id).toBe("k1");
    expect(c.cover.logo?.src).toBe("/assets/logo1.webp");
    expect(c.lessons[0]!.blocks.length).toBeGreaterThan(5);
  });
});

describe("facesFor", async () => {
  const { facesFor, weightRange } = await import("./fonts.ts");
  const fam = (w: string, style: "normal" | "italic" = "normal") => ({ family: "Acme", src: `/assets/${w}${style[0]}.woff2`, weight: w, style });
  const all = [fam("300"), fam("400"), fam("500"), fam("600"), fam("700"), fam("900"), fam("400", "italic"), fam("600", "italic"), fam("700", "italic")];
  it("reads weight ranges", () => {
    expect(weightRange("400")).toEqual([400, 400]);
    expect(weightRange("100 900")).toEqual([100, 900]);
  });
  it("a heading gets just its weight (or the nearest)", () => {
    expect(facesFor(all, "heading", 800).map((f) => f.weight)).toEqual(["700"]);
    expect(facesFor(all, "heading", 600).map((f) => f.weight)).toEqual(["600"]);
  });
  it("body text gets regular, semibold, bold and the italics", () => {
    expect(facesFor(all, "body").map((f) => `${f.weight}${f.style[0]}`)).toEqual(["400n", "600n", "700n", "400i", "700i"]);
  });
  it("a variable file covers every weight", () => {
    const v = [fam("100 900"), fam("100 900", "italic")];
    expect(facesFor(v, "body")).toHaveLength(2);
  });
  it("no italics: none are added", () => {
    expect(facesFor([fam("400"), fam("700")], "body").every((f) => f.style === "normal")).toBe(true);
  });
});

describe("kit swatches", async () => {
  const { kitSwatches, kitToTheme } = await import("./apply.ts");
  const { BrandKit } = await import("./kit.ts");
  it("roles then palette, lower-case, no repeats; and they travel into the course theme", () => {
    const kit = BrandKit.parse({ name: "Acme", colors: { primary: "#2F5BEA", accent: "#0ea5a4", palette: [{ name: "Blue", value: "#2f5bea" }, { name: "Sun", value: "#FFD166" }], contrast: "light" } });
    expect(kitSwatches(kit)).toEqual(["#2f5bea", "#0ea5a4", "#ffd166"]);
    const theme = kitToTheme(kit, { id: "k", version: 1 });
    expect(theme.swatches).toEqual(["#2f5bea", "#0ea5a4", "#ffd166"]);
    expect(theme.brand.contrast).toBe("light");
  });
});

describe("a kit's heading color", async () => {
  it("survives an export and import, without taking another color's role", async () => {
    const [{ parseTokens }, { resolveDraft }] = [await import("./tokens.ts"), await import("./draft.ts")];
    const again = (colors: { primary: string; secondary?: string; heading?: string }) => resolveDraft(parseTokens(JSON.stringify(toDTCG(BrandKit.parse({ name: "Acme", colors }))))).kit.colors;
    const roles = ({ primary, secondary, accent, neutral, heading }: BrandKit["colors"]) => ({ primary, secondary, accent, neutral, heading });
    for (const colors of [{ primary: "#41c8c3", secondary: "#7c3aed" }, { primary: "#002b49" }]) {
      expect(again(colors).heading).toBeUndefined(); // near-black headings stay automatic
      expect(roles(again({ ...colors, heading: "#002b49" }))).toEqual({ ...roles(again(colors)), heading: "#002b49" });
    }
  });
  const { kitSwatches, kitToTheme, lockViolations, contrastReport } = await import("./apply.ts");
  const { toTailwind } = await import("./export.ts");
  it("reaches courses, color pickers and exports, and is held by the colors lock", () => {
    const kit = BrandKit.parse({ name: "Acme", colors: { primary: "#41c8c3", heading: "#002b49" }, locks: ["colors"] });
    const theme = kitToTheme(kit, { id: "k", version: 1 });
    expect(theme.brand.headingColor).toBe("#002b49");
    expect(kitSwatches(kit)).toContain("#002b49");
    expect(contrastReport(kit).pass).toBe(true);
    expect(toTailwind(kit)).toContain("--color-heading: #002b49;");
    expect(lockViolations(theme, { brand: { headingColor: "#ff0000" } }).join()).toContain("headingColor");
    expect(kitToTheme(BrandKit.parse({ name: "A", colors: { primary: "#41c8c3" } }), { id: "k", version: 1 }).brand).not.toHaveProperty("headingColor");
  });
});
