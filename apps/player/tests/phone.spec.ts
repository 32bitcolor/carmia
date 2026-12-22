// Every block on a phone: each fixture course and the golden course at iPhone size and touch, in whichever browser
// runs it (Safari's engine in CI). Nothing is wider than the screen, nothing throws, nothing fails axe.
import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { settled, steady } from "./steady.ts";

const { defaultBrowserType: _, ...iPhone } = devices["iPhone 14"];
const PHONE = iPhone.viewport.width;
const dir = new URL("./fixtures/", import.meta.url);
type Lesson = { id: string };
const courses = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => ({ name: f.replace(".json", ""), body: readFileSync(new URL(f, dir), "utf8") }));

// (Firefox has no phone emulation: there it's just the size.)
const { isMobile, ...sizeOnly } = iPhone;
test.use(process.env.BROWSER === "firefox" ? sizeOnly : { ...sizeOnly, isMobile });

const PAGES: { name: string; url: string; body?: string }[] = ["#/", "#/lesson/l1", "#/lesson/l2", "#/lesson/l3", "#/lesson/l4"].map((h) => ({ name: `golden ${h}`, url: `/${h}` }));
for (const c of courses) for (const l of (JSON.parse(c.body) as { lessons: Lesson[] }).lessons) PAGES.push({ name: `${c.name} ${l.id}`, url: `/?src=/_test/${c.name}.json#/lesson/${l.id}`, body: c.body });

for (const p of PAGES)
  test(`phone: ${p.name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    if (p.body) await page.route((u) => u.pathname.startsWith("/_test/"), (r) => r.fulfill({ contentType: "application/json", body: p.body }));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(p.url);
    await page.waitForTimeout(700);
    // The course itself, not an error message.
    await expect(page.locator(".cf-theme h1, .cf-theme h2, .cf-theme [data-cf-block], .cf-theme section").first()).toBeVisible();
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < h; y += 400) await page.evaluate((y) => window.scrollTo(0, y), y);
    await page.waitForTimeout(900);
    // Against the device, not innerWidth: a page that's too wide widens innerWidth with it.
    const wide = await page.evaluate((max) => {
      const w = Math.max(innerWidth, document.documentElement.scrollWidth);
      if (w <= max) return null;
      const out = [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > max + 1).slice(0, 4).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(" ")[0]}`);
      return `${w}px wide: ${out.join(", ")}`;
    }, PHONE);
    expect(wide).toBeNull();
    await steady(page);
    const axe = await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze());
    expect(axe.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
    expect(errors).toEqual([]);
  });
