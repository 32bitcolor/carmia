import { describe, expect, it } from "vitest";
import { contrast, solve, toOklch } from "./color.ts";
import { PRESETS } from "./presets.ts";
import { SURFACES, resolveTheme } from "./theme.ts";

// The contrast contract from DESIGN-SPEC §2.1 must hold for ANY brand colour,
// on every surface, in both modes.
const hues = Array.from({ length: 24 }, (_, i) => i * 15);
const lightness = [0.35, 0.55, 0.7, 0.85];
const brandColours = hues.flatMap((h) => lightness.map((l) => `oklch(${l} 0.16 ${h})`));

describe("contrast contract", () => {
  for (const preset of Object.keys(PRESETS)) {
    for (const mode of ["light", "dark"] as const) {
      it(`${preset}/${mode}: holds for ${brandColours.length} brand colours`, () => {
        const failures: string[] = [];
        for (const primary of brandColours) {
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
  it("leaves a passing colour untouched", () => {
    expect(solve("#1a1a1a", "#ffffff", 4.5)).toEqual({ hex: "#1a1a1a", adjusted: false });
  });
  it("moves lightness only, keeping hue", () => {
    const r = solve("#ffd166", "#ffffff", 4.5);
    expect(r.adjusted).toBe(true);
    expect(contrast(r.hex, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(Math.abs(toOklch(r.hex).h - toOklch("#ffd166").h)).toBeLessThan(12);
  });
  it("keeps the exact brand colour on the brand surface", () => {
    const t = resolveTheme({ preset: "meridian", brand: { primary: "#2f5bea" } });
    expect(t.surfaces.brand.bg).toBe("#2f5bea");
  });
});
