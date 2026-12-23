import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Formatting an author gives to text (packages/schema/src/text-style.ts): what learners see, and that colors stay
// readable on every surface.
async function open(page: Page, blocks: object[]) {
  const course = { id: "tf", title: "Formatting", lessons: [{ id: "l1", title: "One", blocks }] };
  await page.route((u) => u.pathname === "/_test/tf.json", (r) => r.fulfill({ json: course }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?src=/_test/tf.json#/lesson/l1");
  await page.locator(".cf-lesson-header__title").waitFor();
}
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);

test("alignment, headings, size, spacing, line height and indent", async ({ page }) => {
  await open(page, [{ id: "t", type: "text", content: { body: '<h3 style="text-align: center">Middle</h3><p style="text-align: right; line-height: 2; margin-left: 4em">Far <span style="font-size: 24px; letter-spacing: 2px; font-family: heading">big</span> H<sub>2</sub>O <s>old</s></p><ul><li><p style="text-align: center">Item</p></li></ul>' } }]);
  const t = '[data-cf-block="text"]';
  expect(await css(page, `${t} h3`, "text-align")).toBe("center");
  await expect(page.getByRole("heading", { level: 3, name: "Middle" })).toBeVisible();
  expect(await css(page, `${t} p`, "text-align")).toBe("right");
  expect(parseFloat(await css(page, `${t} p`, "margin-left"))).toBeGreaterThan(50);
  expect(await css(page, `${t} span[style]`, "font-size")).toBe("24px");
  expect(await css(page, `${t} span[style]`, "letter-spacing")).toBe("3px"); // 2/16em of 24px
});

test("colored words stay readable on every surface, and nothing hostile gets through", async ({ page }) => {
  const body = '<p>One <span style="color: #ffff66">pale</span>, <span style="color: #1a1a1a">dark</span>, <span style="background-color: #fef08a">marked <strong>bold</strong></span> and <span style="color: #ffff00; background-color: #ffee00">both</span>.</p><p><span style="position: fixed; inset: 0; background: url(https://x.test/a.png)" onclick="window.bad = 1">Hostile</span></p>';
  await open(page, [...["page", "subtle", "raised", "brand", "inverse"].map((surface) => ({ id: `t-${surface}`, type: "text", style: { surface }, content: { body } })), { id: "bg", type: "text", style: { background: "#7a1f5c" }, content: { body } }]);
  await expect(page.locator("[data-ink]").first()).toBeVisible();
  const hostile = page.getByText("Hostile").first();
  expect(await hostile.evaluate((e) => [e.tagName, getComputedStyle(e).position].join())).toBe("P,static");
  const axe = await settled(() => new AxeBuilder({ page }).withRules(["color-contrast"]).analyze());
  expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.html))).toEqual([]);
});

test("headings, names and captions: formatted, or plain words kept as typed", async ({ page }) => {
  await open(page, [
    { id: "a", type: "text", variant: "heading-paragraph", content: { heading: '<p style="text-align: center">Our <span style="color: #cc0000">new</span> <em>plan</em></p>', body: "<p>x</p>" } },
    { id: "b", type: "text", variant: "heading-paragraph", content: { heading: "Q&A: is a < b?", body: "<p>x</p>" } },
    { id: "q", type: "quote", content: { text: "<p>Hi</p>", name: "<strong>Ana</strong> Ruiz", role: "R&D" } },
    { id: "c", type: "chart", variant: "column", content: { title: "Sales <em>2026</em>", labels: ["A"], series: [{ id: "1", name: "S", values: [1] }] } },
    { id: "i", type: "image", content: { image: { src: "/golden/desk.jpg", alt: "A desk" }, caption: 'Mine, <a href="https://example.com">here</a>' } },
  ]);
  const h = page.getByRole("heading", { name: "Our new plan" });
  await expect(h).toHaveCSS("text-align", "center");
  await expect(h.locator("em")).toHaveText("plan");
  await expect(h.locator("p")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Q&A: is a < b?" })).toBeVisible();
  await expect(page.locator(".cf-quote__name strong")).toHaveText("Ana");
  await expect(page.locator(".cf-quote__role")).toHaveText("R&D");
  await expect(page.locator(".cf-chart__title em")).toHaveText("2026");
  // Read out as words, never as tags.
  await expect(page.locator('[role="region"][aria-label^="Sales 2026: "]')).toHaveCount(1);
  await expect(page.getByRole("link", { name: "here" })).toHaveAttribute("rel", /noopener/);
  const axe = await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

test("big words fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await open(page, [{ id: "t", type: "text", content: { body: '<p><span style="font-size: 96px">Transformation</span></p>' } }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("a font for some words, and formulas in a sentence", async ({ page }) => {
  const formula = '<span data-math="\\frac{a}{b} \\lt x^2"></span>';
  let katex = 0;
  page.on("request", (r) => void (/katex/i.test(r.url()) && katex++));
  await open(page, [{ id: "p", type: "text", content: { body: "<p>No math here</p>" } }]);
  expect(katex).toBe(0); // courses without a formula don't fetch the code that draws them
  await page.unrouteAll();
  await page.goto("about:blank");
  await open(page, [
    { id: "t", type: "text", variant: "heading-paragraph", content: { heading: `Why ${formula}`, body: `<p>So <span style="font-family: 'Fraunces Variable'">these words</span> and ${formula} hold. <span data-math="\\href{javascript:alert(1)}{x}"></span><span data-math="\\color{yellow}{y}"></span> <span data-math="\\frac{"></span></p>` } },
    { id: "k", type: "knowledge-check", content: { question: `<p>What is ${formula}?</p>`, choices: [{ id: "a", text: `<p>${formula}</p>`, correct: true }, { id: "b", text: "<p>No</p>" }] } },
  ]);
  // (Retried: the text is drawn again once the code for formulas arrives.)
  await expect(page.locator("#block-t .cf-prose span[style]").first()).toHaveCSS("font-family", /^"?Fraunces Variable"?, /);
  await expect(page.locator("#block-t p math mfrac").first()).toBeVisible();
  await expect(page.locator("#block-t h2 math")).toHaveCount(1);
  await expect(page.locator("#block-k math")).toHaveCount(2);
  await expect(page.locator('a[href^="javascript"], math [href]')).toHaveCount(0);
  await expect(page.locator("#block-t")).toContainText("\\frac{"); // one that can't be drawn shows as typed
  const axe = await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.html.slice(0, 260)} ${n.any[0]?.message}`))).toEqual([]);
  await page.setViewportSize({ width: 320, height: 700 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
