import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Rise parity review (2026-12-09): zoom on click for item images, image-text image size, embed border.
const img = { src: "/golden/desk.jpg", alt: "A desk" };
const fixture = {
  id: "parity-review",
  title: "Parity review test",
  cover: { layout: "minimal" },
  theme: { preset: "meridian" },
  lessons: [
    {
      id: "l1",
      title: "Blocks",
      blocks: [
        { id: "tb", type: "tabs", content: { items: [{ id: "a", title: "Desk", body: "<p>Where work happens.</p>", media: img }, { id: "b", title: "Other", body: "<p>Nothing here.</p>" }] } },
        { id: "ac", type: "accordion", content: { zoom: false, items: [{ id: "a", title: "Still picture", body: "<p>No zoom here.</p>", media: img }] } },
        { id: "sm", type: "image", variant: "image-text", content: { image: img, imageSize: "small", heading: "Small image", body: "<p>The text gets two thirds.</p>" } },
        { id: "lg", type: "image", variant: "image-text", content: { image: img, imageSize: "large", imageSide: "right", heading: "Large image", body: "<p>The image gets two thirds.</p>" } },
        { id: "eb", type: "embed", content: { url: "https://example.com/", title: "Example page", border: false } },
        { id: "ec", type: "embed", content: { url: "https://example.com/", title: "Bordered page" } },
      ],
    },
  ],
};

async function open(page: Page, dark = false) {
  await page.route((u) => u.pathname === "/_test/parity-review.json", (r) => r.fulfill({ json: fixture }));
  await page.route((u) => u.hostname === "example.com", (r) => r.fulfill({ contentType: "text/html", body: "<p>Embedded</p>" }));
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: dark ? "dark" : "light" });
  await page.goto(`/?src=/_test/parity-review.json#/lesson/l1`);
  await page.locator(".cf-lesson-header__title").waitFor();
}
async function axe(page: Page) {
  await expect
    .poll(() => page.evaluate(() => [...document.querySelectorAll("#root *")].every((el) => ["0", "1", ""].includes(getComputedStyle(el).opacity))), { timeout: 10_000 })
    .toBe(true);
  const r = await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  return r.violations.map((v) => `${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);
}

for (const dark of [false, true]) {
  test(`item images zoom, image sizes and embed borders render accessibly (${dark ? "dark" : "light"})`, async ({ page }) => {
    await open(page, dark);
    await page.locator(".cf-block").last().scrollIntoViewIfNeeded();
    expect(await axe(page)).toEqual([]);
  });
}

test("a tab's image opens full screen and closes back to its button; zoom off leaves a plain image", async ({ page }) => {
  await open(page);
  const zoom = page.locator(".cf-tabs").getByRole("button", { name: /A desk/ });
  await zoom.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(zoom).toBeFocused();

  await page.getByRole("button", { name: "Still picture" }).click();
  await expect(page.locator(".cf-acc__media")).toBeVisible();
  await expect(page.locator(".cf-accordion .cf-zoom")).toHaveCount(0);
});

test("image size sets the image's share of the row on wide screens and stacks on phones", async ({ page }) => {
  await open(page);
  const share = (id: string) =>
    page.locator(`#block-${id} .cf-imgtext`).evaluate((g) => {
      const media = g.querySelector(".cf-imgtext__media")!.getBoundingClientRect().width;
      return media / g.getBoundingClientRect().width;
    });
  expect(await share("sm")).toBeLessThan(0.36);
  expect(await share("lg")).toBeGreaterThan(0.55);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await share("sm")).toBeGreaterThan(0.95);
});

test("embed border can be turned off", async ({ page }) => {
  await open(page);
  const color = (title: string) => page.locator(".cf-embed__frame", { has: page.locator(`iframe[title="${title}"]`) }).evaluate((e) => getComputedStyle(e).borderTopColor);
  expect(await color("Example page")).toBe("rgba(0, 0, 0, 0)");
  expect(await color("Bordered page")).not.toBe("rgba(0, 0, 0, 0)");
});
