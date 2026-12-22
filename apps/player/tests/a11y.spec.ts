import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled, steady } from "./steady.ts";

// Quality gate (DESIGN-SPEC §2.1, plan §2.10): zero axe violations on every
// golden lesson, in every starter theme, light and dark.
const THEMES = ["meridian", "atelier", "nocturne", "grove"];
const MODES = ["light", "dark"];
const PAGES = ["#/", "#/lesson/l1", "#/lesson/l2", "#/lesson/l3", "#/lesson/l4"];

async function revealAll(page: Page) {
  // Open continue gates and answer the gated knowledge check so every block is rendered.
  for (let i = 0; i < 3; i++) {
    const kc = page.locator(".cf-kc").first();
    if ((await kc.count()) && (await kc.getByRole("button", { name: "Submit" }).count())) {
      for (const k of await page.locator(".cf-kc").all()) {
        if (!(await k.getByRole("button", { name: "Submit" }).count())) continue;
        await k.locator(".cf-choice").first().click();
        await k.getByRole("button", { name: "Submit" }).click();
      }
    }
    const btn = page.locator(".cf-btn--continue:not([disabled])");
    if (await btn.count()) await btn.first().click();
  }
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 500) await page.evaluate((y) => window.scrollTo(0, y), y);
  await page.waitForTimeout(1500); // let entrances finish so axe sees final colors
}

for (const theme of THEMES)
  for (const mode of MODES)
    for (const hash of PAGES)
      test(`axe: ${theme}/${mode} ${hash}`, async ({ page }) => {
        await page.addInitScript((m) => localStorage.setItem("cf:golden-feedback:dark", String(m === "dark")), mode);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto(`/?theme=${theme}${hash}`);
        await page.waitForTimeout(600);
        await revealAll(page);
        await steady(page);
        const results = await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze());
        const summary = results.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
        expect(summary).toEqual([]);
      });
