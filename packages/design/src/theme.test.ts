import { describe, expect, it } from "vitest";
import { contrast, difference, solve, toOklch } from "./color.ts";
import { PRESETS } from "./presets.ts";
import { courseBackgrounds, SURFACES, resolveTheme } from "./theme.ts";
import { themeToCss } from "./css.ts";

// The contrast contract from DESIGN-SPEC §2.1 must hold for ANY brand color,
// on every surface, in both modes.
const hues = Array.from({ length: 24 }, (_, i) => i * 15);
const lightness = [0.35, 0.55, 0.7, 0.85];
const brandColors = hues.flatMap((h) => lightness.map((l) => `oklch(${l} 0.16 ${h})`));

describe("contrast contract", () => {
  for (const preset of Object.keys(PRESETS)) {
    for (const mode of ["light", "dark"] as const) {
      it(`${preset}/${mode}: holds for ${brandColors.length} brand colors`, () => {
        const failures: string[] = [];
        for (const primary of brandColors) {
          const t = resolveTheme({ preset, mode, brand: { primary } });
          for (const s of SURFACES) {
            const v = t.surfaces[s];
            const checks: [string, string, number][] = [
              ["fg", v.fg, 4.5],
              ["fgHeading", v.fgHeading, 4.5],
              ["fgMuted", v.fgMuted, 4.5],
              ["accent", v.accent, 4.5],
              ["focus", v.focus, 3],
              ["success", v.success, 4.5],
              ["danger", v.danger, 4.5],
            ];
            for (const [name, fg, min] of checks) {
              const c = contrast(fg, v.bg);
              if (c < min) failures.push(`${primary} ${s}.${name} ${c.toFixed(2)} < ${min}`);
            }
            for (const on of ["bg", "hover"] as const) {
              const c = contrast(v.control, v[on]);
              if (c < 3) failures.push(`${primary} ${s}.control on ${on} ${c.toFixed(2)} < 3`);
            }
            const cf = contrast(v.fillFg, v.fill);
            if (cf < 4.5) failures.push(`${primary} ${s}.fillFg on fill ${cf.toFixed(2)}`);
          }
        }
        expect(failures.slice(0, 10)).toEqual([]);
      });
    }
  }
});

describe("solve", () => {
  it("leaves a passing color untouched", () => {
    expect(solve("#1a1a1a", "#ffffff", 4.5)).toEqual({ hex: "#1a1a1a", adjusted: false });
  });
  it("moves lightness only, keeping hue", () => {
    const r = solve("#ffd166", "#ffffff", 4.5);
    expect(r.adjusted).toBe(true);
    expect(contrast(r.hex, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(Math.abs(toOklch(r.hex).h - toOklch("#ffd166").h)).toBeLessThan(12);
  });
  it("keeps the exact brand color on the brand surface", () => {
    const t = resolveTheme({ preset: "meridian", brand: { primary: "#2f5bea" } });
    expect(t.surfaces.brand.bg).toBe("#2f5bea");
  });
});

describe("custom block backgrounds", () => {
  it("solves every text color on any background, light or dark, in both modes", () => {
    const colors = ["#7a1f5c", "#ffe066", "#002b49", "#f0fcfd", "#ff631e", "#777777", "#000000", "#ffffff"];
    const failures: string[] = [];
    for (const mode of ["light", "dark"] as const) {
      const t = resolveTheme({ preset: "meridian", mode, brand: { primary: "#ff631e" } }, colors);
      for (const bg of colors) {
        const v = t.custom[bg]!;
        expect(v.bg).toBe(bg);
        for (const [name, fg, min] of [["fg", v.fg, 4.5], ["fgHeading", v.fgHeading, 4.5], ["fgMuted", v.fgMuted, 4.5], ["accent", v.accent, 4.5], ["focus", v.focus, 3]] as const) {
          if (contrast(fg, bg) < min) failures.push(`${mode} ${bg} ${name} ${contrast(fg, bg).toFixed(2)}`);
        }
        if (contrast(v.fillFg, v.fill) < 4.5) failures.push(`${mode} ${bg} fillFg`);
        for (const on of ["bg", "hover"] as const) if (contrast(v.control, v[on]) < 3) failures.push(`${mode} ${bg} control on ${on} ${contrast(v.control, v[on]).toFixed(2)}`);
      }
    }
    expect(failures).toEqual([]);
  });
  it("emits a rule per color, collected from the course", () => {
    const course = { lessons: [{ blocks: [{ style: { background: "#7A1F5C" } }, { style: {} }, { style: { background: "#7a1f5c" } }] }] };
    expect(courseBackgrounds(course)).toEqual(["#7a1f5c"]);
    expect(themeToCss(resolveTheme({}, courseBackgrounds(course)))).toContain('.cf-theme [data-bg="#7a1f5c"]{--cf-bg:#7a1f5c;');
  });
});

describe("accent colors", () => {
  const course = {
    lessons: [
      {
        blocks: [
          { type: "button", content: { color: "#FFE14D" } },
          { type: "labeled-graphic", content: { markerColor: "#1d4ed8" } },
          { type: "note", content: { color: "#0f766e" } },
          { type: "divider", content: { color: "not-a-color" } },
        ],
      },
    ],
  };
  it("collects accents and note colors from block content", () => {
    expect(courseBackgrounds(course).sort()).toEqual(["#0f766e", "accent:#1d4ed8", "accent:#ffe14d"]);
  });
  it("keeps the fill, solves its text, and keeps lines at 3:1 on every surface, in both modes", () => {
    for (const mode of ["light", "dark"] as const) {
      const t = resolveTheme({ mode }, courseBackgrounds(course));
      for (const [hex, a] of Object.entries(t.accents)) {
        expect(a.fill).toBe(hex);
        expect(contrast(a.fillFg, a.fill)).toBeGreaterThanOrEqual(4.5);
        for (const [surf, line] of Object.entries(a.line)) {
          const bg = surf.startsWith("bg#") ? t.custom[surf.slice(2)]!.bg : t.surfaces[surf as keyof typeof t.surfaces].bg;
          expect(contrast(line, bg), `${mode} ${hex} on ${surf}`).toBeGreaterThanOrEqual(3);
        }
      }
      expect(themeToCss(t)).toContain('[data-accent="#ffe14d"]{--cf-acc-fill:#ffe14d;');
    }
  });
});

describe("text size", () => {
  const slide = (css: string, step: string) => new RegExp(`\\.cf-slide\\[data-fit\\]\\{[^}]*--cf-step-${step}:([\\d.]+)rem`).exec(css)?.[1];
  it("compact is smaller, large is bigger, standard is unchanged", () => {
    const css = (textSize?: "standard" | "compact" | "large") => themeToCss(resolveTheme({ preset: "meridian", brand: {}, fonts: [], ...(textSize && { textSize }) } as never));
    // At the widest layout (a deck slide's values): body / h2 / h3 in px.
    const px = (c: string, s: string) => Number(slide(c, s)) * 16;
    expect([px(css(), "body"), px(css(), "h2"), px(css(), "h3")]).toEqual([19, 38, 26]);
    expect([px(css("compact"), "body"), px(css("compact"), "h2"), px(css("compact"), "h3")]).toEqual([17, 32, 24]);
    expect(px(css("large"), "body")).toBe(21);
  });
});

describe("text on the theme color (contrast choice)", () => {
  const hex = (c: string) => toOklch(c);
  for (const pref of ["light", "dark"] as const) {
    for (const mode of ["light", "dark"] as const) {
      it(`${pref} text in ${mode} mode: brand band and buttons pass AA for every brand color`, () => {
        const failures: string[] = [];
        for (const primary of brandColors) {
          const t = resolveTheme({ preset: "meridian", mode, brand: { primary, contrast: pref } });
          const b = t.surfaces.brand;
          // The band's text is the requested tone (light text is light, dark text is dark).
          if (pref === "light" ? hex(b.fgHeading).l < 0.6 && hex(b.fill).l < 0.6 : false) failures.push(`${primary}: band text not light`);
          for (const s of SURFACES) {
            const v = t.surfaces[s];
            if (contrast(v.fg, v.bg) < 4.5) failures.push(`${primary} ${s}.fg`);
            if (contrast(v.fillFg, v.fill) < 4.5) failures.push(`${primary} ${s}.fillFg`);
          }
          if (contrast(b.fill, b.bg) < 4.5) failures.push(`${primary} brand text`);
        }
        expect(failures.slice(0, 10)).toEqual([]);
      });
    }
  }
  it("light asks for white text: a pale brand color is darkened until white passes", () => {
    const t = resolveTheme({ preset: "meridian", brand: { primary: "#ffd166", contrast: "light" } });
    expect(toOklch(t.surfaces.brand.fill).l).toBeGreaterThan(0.9);
    expect(contrast(t.surfaces.brand.fill, t.surfaces.brand.bg)).toBeGreaterThanOrEqual(4.5);
    expect(t.adjustments).toContain("brand.bg");
  });
  it("dark asks for near-black text: a deep brand color is lightened", () => {
    const t = resolveTheme({ preset: "meridian", brand: { primary: "#1e3a8a", contrast: "dark" } });
    expect(toOklch(t.surfaces.brand.fill).l).toBeLessThan(0.3);
    expect(toOklch(t.surfaces.brand.bg).l).toBeGreaterThan(toOklch("#1e3a8a").l);
  });
  it("auto (or unset) leaves themes exactly as before", () => {
    for (const primary of ["#2f5bea", "#ffd166", "#1e3a8a"]) {
      const a = themeToCss(resolveTheme({ preset: "meridian", brand: { primary } }));
      expect(themeToCss(resolveTheme({ preset: "meridian", brand: { primary, contrast: "auto" } }))).toBe(a);
    }
  });
});

describe("usedFaces", () => {
  it("keeps only the files of families the theme uses", async () => {
    const { usedFaces } = await import("./presets.ts");
    const faces = [{ family: "Acme Sans", src: "a" }, { family: "Old Pick", src: "b" }, { family: "inter", src: "c" }];
    expect(usedFaces(faces, ["Acme Sans", undefined, "Inter Variable"]).map((f) => f.src)).toEqual(["a", "c"]);
  });
});

describe("chart colors", () => {
  const of = (settings: Parameters<typeof resolveTheme>[0]) => {
    const t = resolveTheme(settings);
    const css = themeToCss(t);
    return { t, series: [1, 2, 3, 4, 5, 6].map((n) => css.match(new RegExp(`--cf-series-${n}:(#[0-9a-f]{6});`))![1]!) };
  };
  const brands = [{}, { primary: "#0f766e", accent: "#008080", secondary: "#f59e0b" }, { primary: "#0f766e", secondary: "#0f766e", accent: "#0f766e" }, { primary: "#444444", secondary: "#555555", accent: "#444444" }];
  for (const mode of ["light", "dark"] as const)
    it(`${mode}: six colors you can tell apart, 3:1 on the page and on cards, whatever the brand`, () => {
      for (const preset of Object.keys(PRESETS))
        for (const brand of brands) {
          const { t, series } = of({ preset, mode, brand });
          series.forEach((c, i) => {
            for (const bg of [t.surfaces.page.bg, t.surfaces.raised.bg]) expect(contrast(c, bg)).toBeGreaterThanOrEqual(3);
            for (const other of series.slice(i + 1)) expect(difference(c, other), `${preset} ${JSON.stringify(brand)} ${c} ${other}`).toBeGreaterThanOrEqual(0.05);
          });
        }
    });
  it("a theme whose colors already differ keeps them", () => {
    const { t, series } = of({ preset: "meridian", mode: "light" });
    expect(series.slice(0, 3)).toEqual([t.palettes.primary[600], t.palettes.accent[600], t.palettes.secondary[600]]);
  });
});

describe("heading color", () => {
  const COLORS = ["#002b49", "#41c8c3", "#ffd166", "#c00000", "#ffffff", "#000000", "#7c3aed"];
  it("is readable on every background in both modes, and exact wherever it already reads", () => {
    for (const headingColor of COLORS)
      for (const mode of ["light", "dark"] as const) {
        const t = resolveTheme({ mode, brand: { primary: "#0b5fff", headingColor } }, ["#f0fcfd", "#002b49"]);
        for (const [name, v] of [...Object.entries(t.surfaces), ...Object.entries(t.custom)]) {
          expect(contrast(v.fgHeading, v.bg), `${headingColor} ${mode} ${name}`).toBeGreaterThanOrEqual(4.5);
          if (name !== "brand" && contrast(headingColor, v.bg) >= 4.5) expect(v.fgHeading).toBe(headingColor);
          expect(contrast(v.fgStrong!, v.bg)).toBeGreaterThanOrEqual(4.5);
        }
      }
  });
  it("leaves bold words, and themes without one, as they were", () => {
    const plain = resolveTheme({ brand: { primary: "#0b5fff" } });
    const navy = resolveTheme({ brand: { primary: "#0b5fff", headingColor: "#002b49" } });
    expect(navy.surfaces.page.fgStrong).toBe(plain.surfaces.page.fgHeading);
    expect(plain.surfaces.page.fgStrong).toBeUndefined();
    expect(themeToCss(plain)).not.toMatch(/fg-strong|undefined/);
    expect(themeToCss(navy)).toContain("--cf-fg-heading:#002b49;--cf-fg-strong:");
  });
});
