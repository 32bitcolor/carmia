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
  // With titles as long as real ones: they have to give way to the buttons beside them, not the other way round.
  .map((f) => {
    const c = JSON.parse(readFileSync(new URL(f, dir), "utf8")) as { title: string; lessons: { title: string }[] };
    c.title += ": Managing Devices, Users and Conditional Access Policies Across Your Whole Organization";
    for (const l of c.lessons) l.title += ", and How to Choose the Right One for Every Team";
    return { name: f.replace(".json", ""), body: JSON.stringify(c) };
  });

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
    // What's meant to be round is: nothing squeezed into an egg. (On a canvas, authors draw ovals on purpose.)
    const eggs = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("body *")]
        .filter((e) => getComputedStyle(e).borderTopLeftRadius === "50%" && !e.closest(".cf-cv") && e.offsetWidth && Math.abs(e.offsetWidth - e.offsetHeight) > 1)
        .map((e) => `${e.className}: ${e.offsetWidth}x${e.offsetHeight}`),
    );
    expect(eggs).toEqual([]);
    await steady(page);
    const axe = await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("iframe").analyze());
    expect(axe.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
    expect(errors).toEqual([]);
  });

// Every cover layout stacks on a phone: the picture across the whole screen (or behind the text), and the text at a readable width.
const PICTURE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#0b2a45"/></svg>');
for (const layout of ["split", "two-thirds", "full-bleed", "card", "minimal"])
  for (const imageSide of ["left", "right"])
    test(`phone: ${layout} cover, picture on the ${imageSide}`, async ({ page }) => {
      const course = { id: "c", title: "Managing Devices, Users and Access Policies", description: "<p>What to do, and when.</p>", cover: { layout, imageSide, image: { src: PICTURE, alt: "Navy" } }, theme: { preset: "meridian" }, lessons: [{ id: "l1", title: "One", blocks: [{ id: "b", type: "text", content: { body: "<p>Hi</p>" } }] }] };
      await page.route((u) => u.pathname.startsWith("/_test/"), (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(course) }));
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/?src=/_test/cover.json");
      const text = page.locator(".cf-cover__panel");
      await expect(text).toBeVisible();
      expect((await text.boundingBox())!.width).toBe(PHONE);
      if (layout !== "minimal") expect((await page.locator(".cf-cover__media").boundingBox())!.width).toBe(PHONE);
      expect(await page.evaluate(() => Math.max(innerWidth, document.documentElement.scrollWidth))).toBeLessThanOrEqual(PHONE);
    });

// Beside the text the picture fills its half; stacked, it's shown whole (a title card cut off at the sides reads badly).
for (const [shape, w, h, tall] of [["wide", 1600, 900, 219], ["square", 1000, 1000, 390], ["very tall", 600, 2400, null]] as const)
  for (const layout of ["split", "two-thirds"])
    test(`phone: ${layout} cover with a ${shape} picture`, async ({ page }) => {
      const src = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#0b2a45"/></svg>`);
      const course = { id: "c", title: "Leveraging Device Groups", cover: { layout, imageSide: "right", image: { src, alt: "Navy" } }, theme: { preset: "meridian" }, lessons: [{ id: "l1", title: "One", blocks: [{ id: "b", type: "text", content: { body: "<p>Hi</p>" } }] }] };
      await page.route((u) => u.pathname.startsWith("/_test/"), (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(course) }));
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/?src=/_test/cover.json");
      await expect(page.locator(".cf-cover__title")).toBeVisible();
      const [media, img, text] = await Promise.all([".cf-cover__media", ".cf-cover__media img", ".cf-cover__panel"].map(async (s) => (await page.locator(s).boundingBox())!));
      expect(img!.width).toBe(PHONE);
      if (tall) expect(Math.abs(img!.height - tall)).toBeLessThanOrEqual(1);
      else expect(img!.height).toBeLessThanOrEqual((await page.evaluate(() => innerHeight)) * 0.6 + 1);
      expect(Math.abs(media!.height - img!.height)).toBeLessThanOrEqual(1); // no gap under it
      expect(Math.abs(text!.y - (media!.y + media!.height))).toBeLessThanOrEqual(1);
    });
