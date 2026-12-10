import { chromium } from "@playwright/test";
// The README's learner screenshots (docs/readme/*.jpg), taken from the public demo course.
// Usage: node apps/studio/tests/readme-shots.mjs docs/readme   (DEMO_URL overrides the demo's address)
// The lesson ids below are the demo course's; update them if the demo is rebuilt.
const out = process.argv[2] ?? "docs/readme"; const url = process.env.DEMO_URL ?? "https://courseforge.lanternbay.net/demo/tour/";
const ids = { 1: "qtg3y6z9p51", 2: "d48fmud0p51", 3: "wd3j2mfwp51", 4: "x5x0vjffp51", 5: "f967tci0p52" };
const b = await chromium.launch();
const jpg = (name) => ({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 82 });
const hideBar = (p) => p.evaluate(() => { for (const e of document.querySelectorAll("body *")) { const s = getComputedStyle(e), r = e.getBoundingClientRect(); if ((s.position === "fixed" || s.position === "sticky") && r.height <= 6 && r.top <= 1) e.style.visibility = "hidden"; } });
const page = async (opts = {}) => (await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", ...opts })).newPage();
const go = async (p, n) => { await p.goto(url + "#/lesson/" + ids[n]); await p.waitForTimeout(1800); };
const block = async (p, n, type, name, nth = 0, before) => {
  await go(p, n); const el = p.locator(`section.cf-block.cf-${type}`).nth(nth);
  await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(1000);
  if (before) await before(el);
  await hideBar(p); await el.screenshot(jpg(name));
};
let p = await page();
await p.goto(url); await p.waitForTimeout(2000); await p.screenshot(jpg("player-cover"));
await go(p, 1); await p.locator("section.cf-block.cf-stats").evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY)); await p.waitForTimeout(1200); await hideBar(p); await p.screenshot(jpg("player-lesson"));
await block(p, 3, "labeled-graphic", "block-labeled-graphic", 0, async (el) => { await el.getByRole("button").first().click(); await p.waitForTimeout(700); });
await block(p, 2, "before-after", "block-before-after");
await block(p, 2, "process", "block-process");
await block(p, 1, "knowledge-check", "block-knowledge-check", 0, async (el) => { await el.locator("label.cf-choice").first().click(); await el.getByRole("button", { name: "Submit" }).click(); await p.waitForTimeout(900); });
// Dark mode via the player's own toggle.
const d = await page();
await go(d, 2); await d.getByText("Dark mode").click(); await d.waitForTimeout(800);
await d.locator("section.cf-block.cf-tabs").scrollIntoViewIfNeeded(); await d.mouse.wheel(0, -120); await d.waitForTimeout(1000); await hideBar(d);
await d.screenshot(jpg("player-dark"));
// Phone.
const m = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" })).newPage();
await m.goto(url); await m.waitForTimeout(2000); await m.screenshot(jpg("player-phone-cover"));
await m.goto(url + "#/lesson/" + ids[2]); await m.waitForTimeout(1800); await m.screenshot(jpg("player-phone-lesson"));
await b.close();
