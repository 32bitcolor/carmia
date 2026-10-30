// Captures golden-sample screenshots: node tests/shoot.mjs <outDir> [theme] [width] [mode]
import { chromium } from "@playwright/test";
const [out = "shots", theme = "meridian", width = "1440", mode = ""] = process.argv.slice(2);
const base = process.env.CF_URL ?? "http://localhost:5180/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: +width, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.addInitScript((m) => { localStorage.clear(); if (m) localStorage.setItem("cf:golden-feedback:dark", m === "dark" ? "true" : "false"); }, mode);

async function scrollThrough() {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 400) { await page.evaluate((y) => window.scrollTo(0, y), y); await page.waitForTimeout(120); }
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
}
const tag = `${theme}-${width}${mode ? "-" + mode : ""}`;
await page.goto(`${base}?theme=${theme}#/`);
await page.waitForTimeout(2200);
await page.screenshot({ path: `${out}/${tag}-cover.png` });
for (const id of ["l1", "l2", "l3"]) {
  await page.goto(`${base}?theme=${theme}#/lesson/${id}`);
  await page.waitForTimeout(800);
  // Open every continue gate so the whole lesson is captured.
  for (let i = 0; i < 4; i++) {
    const btn = page.locator(".cf-btn--continue:not([disabled])");
    if (await btn.count()) { await btn.first().click(); await page.waitForTimeout(600); }
    if (id === "l3" && i === 0) {
      // Answer the knowledge checks so the gated continue unlocks.
      await page.locator(".cf-kc").nth(0).locator(".cf-choice").nth(1).click();
      await page.locator(".cf-kc").nth(0).getByRole("button", { name: "Submit" }).click();
      await page.locator(".cf-kc").nth(1).locator(".cf-choice").nth(0).click();
      await page.locator(".cf-kc").nth(1).locator(".cf-choice").nth(1).click();
      await page.locator(".cf-kc").nth(1).getByRole("button", { name: "Submit" }).click();
      await page.waitForTimeout(600);
    }
  }
  await scrollThrough();
  await page.screenshot({ path: `${out}/${tag}-${id}.png`, fullPage: true });
}
console.log(JSON.stringify({ tag, errors }));
await browser.close();
