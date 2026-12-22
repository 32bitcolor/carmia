import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled } from "./steady.ts";

// Block format settings (Rise's Format panel): exact padding, heading spacing, image zoom on
// click, smooth line charts, and links to a block (#/lesson/<id>/<blockId>).
const golden = JSON.parse(readFileSync(new URL("../../../examples/golden/the-art-of-feedback.json", import.meta.url), "utf8"));
const image = golden.cover.image;
const course = {
  id: "format",
  title: "Format",
  lessons: [
    {
      id: "l1",
      title: "Format",
      blocks: [
        { id: "p1", type: "text", variant: "heading-paragraph", style: { paddingTop: 0, paddingBottom: 120, headingSpacing: "L" }, content: { heading: "Spaced heading", body: "<p>Body text.</p>" } },
        { id: "i1", type: "image", variant: "centered", content: { image: { ...image, alt: "A person looking at the sea" }, caption: "Zoom me" } },
        { id: "i2", type: "image", variant: "centered", content: { image: { ...image, alt: "No zoom" }, zoom: false } },
        { id: "c1", type: "chart", variant: "line", content: { labels: ["A", "B", "C", "D"], series: [{ id: "s", name: "S", values: [1, 4, 2, 5] }], curve: "smooth" } },
        { id: "far", type: "text", variant: "paragraph", style: { paddingTop: 200 }, content: { body: "<p>Far down the page, with a <a href=\"#/lesson/l1/p1\">link back to the top</a>.</p>" } },
      ],
    },
  ],
};

async function open(page: Page, hash = "#/lesson/l1") {
  await page.route((u) => u.pathname === "/_test/format.json", (r) => r.fulfill({ json: course }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("about:blank");
  await page.goto(`/?src=/_test/format.json${hash}`);
  await page.locator("#block-p1").waitFor();
}

test("exact padding and heading spacing", async ({ page }) => {
  await open(page);
  const p1 = page.locator("#block-p1");
  expect(await p1.evaluate((el) => [getComputedStyle(el).paddingTop, getComputedStyle(el).paddingBottom])).toEqual(["0px", "120px"]);
  const gap = await p1.locator("h2, h3").first().evaluate((h) => parseFloat(getComputedStyle(h).marginBottom) / parseFloat(getComputedStyle(h).fontSize));
  expect(gap).toBeGreaterThan(1.5);
});

test("image zoom: a button opens the full-screen viewer; Escape returns focus; zoom off is a plain image", async ({ page }) => {
  await open(page);
  const zoom = page.getByRole("button", { name: "View full size: A person looking at the sea" });
  await zoom.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Zoom me")).toBeVisible();
  const r = await settled(() => new AxeBuilder({ page }).include(".cf-lightbox").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(r.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(zoom).toBeFocused();
  await expect(page.locator("#block-i2 .cf-zoom")).toHaveCount(0);
});

test("smooth line charts draw curves", async ({ page }) => {
  await open(page);
  await page.locator("#block-c1").scrollIntoViewIfNeeded();
  await expect(page.locator("#block-c1 .cf-chart__line")).toHaveAttribute("d", /C/);
});

test("a link to a block opens the lesson there and focuses it", async ({ page }) => {
  await open(page, "#/lesson/l1/far");
  await expect(page.locator("#block-far")).toBeFocused();
  await expect(page.locator("#block-far")).toBeInViewport();
  // Links inside the course jump to blocks too.
  await page.getByRole("link", { name: "link back to the top" }).click();
  await expect(page.locator("#block-p1")).toBeFocused();
  await expect(page.locator("#block-p1")).toBeInViewport();
});
