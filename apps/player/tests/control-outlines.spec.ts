import { expect, test } from "@playwright/test";
import { contrast } from "@carmia/design";

// WCAG 1.4.11: where an outline is all that shows a control is there, it reaches 3:1 against what's around it.
const CONTROLS = [
  ".cf-choice__control", ".cf-check__box", ".cf-fillin__input", ".cf-match__select select", ".cf-reflection__input",
  ".cf-likert__dot", ".cf-confidence__option", ".cf-sort__item", ".cf-scenario__choice",
];

for (const mode of ["light", "dark"] as const)
  test(`control outlines reach 3:1 on every surface: ${mode}`, async ({ page }) => {
    await page.addInitScript((m) => localStorage.setItem("cf:golden-feedback:dark", String(m === "dark")), mode);
    await page.goto("/?theme=meridian#/lesson/l1");
    await page.locator(".cf-theme").first().waitFor();
    const got = await page.evaluate((controls) => {
      const root = document.querySelector<HTMLElement>(".cf-theme")!;
      // Any CSS color, as #rrggbb.
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const hex = (c: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
        return `#${[...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
      };
      const out: { what: string; line: string; bg: string }[] = [];
      for (const surface of ["page", "subtle", "raised", "brand", "brand-tint", "inverse"]) {
        const box = document.createElement("div");
        box.dataset.surface = surface;
        box.style.background = "var(--cf-bg)";
        root.append(box);
        for (const sel of controls) {
          const [outer, inner] = sel.split(" ");
          const el = document.createElement(inner ?? "div");
          el.style.transition = "none";
          if (inner) {
            const wrap = document.createElement("div");
            wrap.className = outer!.slice(1);
            wrap.append(el);
            box.append(wrap);
          } else {
            el.className = outer!.slice(1);
            box.append(el);
          }
          out.push({ what: `${surface} ${sel}`, line: hex(getComputedStyle(el).borderTopColor), bg: hex(getComputedStyle(box).backgroundColor) });
        }
        box.remove();
      }
      return out;
    }, CONTROLS);
    expect(got.length).toBe(CONTROLS.length * 6);
    expect(got.filter((g) => contrast(g.line, g.bg) < 3).map((g) => `${g.what}: ${contrast(g.line, g.bg).toFixed(2)} (${g.line} on ${g.bg})`)).toEqual([]);
  });
