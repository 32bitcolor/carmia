import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// A wrap-up lesson: a small badge at its own size, a centered heading in the course's heading color, and takeaways
// whose bold words and labels keep the usual text color.
const svg = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><circle cx="100" cy="100" r="99" fill="#41c8c3"/></svg>')}`;
const style = { background: "#f0fcfd" };
const course = (mode: "light" | "dark") => ({
  id: "takeaways",
  title: "Wrap-up",
  cover: { layout: "minimal" },
  theme: { preset: "meridian", mode, brand: { primary: "#41c8c3", headingColor: "#002b49" } },
  lessons: [{ id: "l1", title: "Takeaways", blocks: [
    { id: "badge", type: "image", style, content: { image: { src: svg, alt: "A trophy", width: 200, height: 200 }, actualSize: true, caption: "Well done" } },
    { id: "nosize", type: "image", style, content: { image: { src: svg, alt: "A trophy" }, actualSize: true } },
    { id: "fill", type: "image", style, content: { image: { src: svg, alt: "A trophy", width: 200, height: 200 } } },
    { id: "done", type: "text", variant: "paragraph", style, content: { body: '<p style="text-align: center"><strong>Congratulations!</strong> You\'ve just completed</p>' } },
    { id: "name", type: "text", variant: "heading", style: { ...style, headingAlign: "center" }, content: { heading: "Foundations of Modern Privileged Access Management" } },
    { id: "plain", type: "text", variant: "heading", content: { heading: "At the start" } },
    { id: "list", type: "accordion", style, content: { items: [{ id: "a", title: "Access is scoped", body: "<p>Yes.</p>" }, { id: "b", title: "Sessions are recorded", body: "<p>Yes.</p>" }] } },
  ] }],
});
async function open(page: Page, mode: "light" | "dark" = "light") {
  await page.route((u) => u.pathname === "/_test/takeaways.json", (r) => r.fulfill({ json: course(mode) }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?src=/_test/takeaways.json#/lesson/l1");
  await page.locator("#block-badge img").waitFor();
}
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);
const NAVY = "rgb(0, 43, 73)";

for (const width of [1440, 390]) {
  test(`a small picture keeps its size, in the middle, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    for (const id of ["badge", "nosize"]) {
      const img = page.locator(`#block-${id} img`);
      await img.scrollIntoViewIfNeeded();
      await expect.poll(async () => Math.round((await img.boundingBox())!.width)).toBe(200);
      const [a, b] = [(await img.boundingBox())!, (await page.locator(`#block-${id} .cf-figure`).boundingBox())!];
      expect(Math.abs(a.x + a.width / 2 - (b.x + b.width / 2))).toBeLessThan(1.5);
    }
    expect((await page.locator("#block-fill img").boundingBox())!.width).toBeGreaterThan(300);
  });
}

test("the heading is centered in the heading color; bold words and labels aren't recolored", async ({ page }) => {
  await open(page);
  expect(await css(page, "#block-name .cf-heading", "text-align")).toBe("center");
  expect(await css(page, "#block-plain .cf-heading", "text-align")).toBe("start");
  for (const sel of ["#block-name .cf-heading", "#block-plain .cf-heading", ".cf-lesson-header__title"]) expect(await css(page, sel, "color"), sel).toBe(NAVY);
  for (const sel of ["#block-done strong", "#block-list .cf-acc__trigger"]) expect(await css(page, sel, "color"), sel).not.toBe(NAVY);
});

for (const mode of ["light", "dark"] as const) {
  test(`readable in ${mode}`, async ({ page }) => {
    await open(page, mode);
    if (mode === "dark") expect(await css(page, "#block-plain .cf-heading", "color")).not.toBe(NAVY);
    const axe = await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
    expect(axe.violations.map((v) => v.id)).toEqual([]);
  });
}
