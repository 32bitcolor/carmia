import { expect, test, type Page } from "@playwright/test";

// Visual regression gate: any change to a golden lesson's rendering must be
// reviewed and the baseline updated deliberately (npx playwright test visual --update-snapshots).
const CASES = [
  { name: "meridian-light-desktop", theme: "meridian", mode: "light", width: 1440 },
  { name: "nocturne-dark-desktop", theme: "nocturne", mode: "dark", width: 1440 },
  { name: "meridian-light-mobile", theme: "meridian", mode: "light", width: 390 },
];
const PAGES = ["cover", "l1", "l2", "l3", "l4"];

async function settle(page: Page) {
  // Open gates (answering the gated question) so every block is rendered.
  for (let i = 0; i < 3; i++) {
    for (const k of await page.locator(".cf-kc").all()) {
      const submit = k.getByRole("button", { name: "Submit" });
      if (!(await submit.count())) continue;
      await k.locator(".cf-choice").first().click();
      await submit.click();
    }
    const btn = page.locator(".cf-btn--continue:not([disabled])");
    if (await btn.count()) await btn.first().click();
  }
  // Jumping to the bottom reveals everything above it (scrolled-past blocks enter immediately).
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  // Under load, entrances can still be running: wait until every block is fully shown.
  await page.waitForFunction(() => [...document.querySelectorAll(".cf-block__inner")].every((el) => getComputedStyle(el).opacity === "1"), null, { timeout: 15_000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await page.waitForTimeout(500);
}

for (const c of CASES)
  for (const p of PAGES)
    test(`visual: ${c.name} ${p}`, async ({ page }) => {
      await page.setViewportSize({ width: c.width, height: 900 });
      await page.addInitScript((m) => {
        localStorage.clear();
        localStorage.setItem("cf:golden-feedback:dark", String(m === "dark"));
      }, c.mode);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`/?theme=${c.theme}${p === "cover" ? "#/" : `#/lesson/${p}`}`);
      await page.waitForTimeout(400);
      if (p !== "cover") await settle(page);
      else await page.waitForTimeout(800);
      await expect(page).toHaveScreenshot(`${c.name}-${p}.png`, {
        fullPage: p !== "cover",
        animations: "disabled",
        // The scroll-progress bar and sidebar progress depend on scroll/visit state.
        mask: [page.locator(".cf-scrollbar"), page.locator(".cf-progress")],
        maxDiffPixelRatio: 0.002,
      });
    });
