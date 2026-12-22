import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled } from "./steady.ts";

// Lesson sections (Rise-style groups): a lesson with `section` starts a group whose heading appears
// above it in the menu, on the cover and in print. Sections never change lesson numbering,
// navigation or progress. AA in light and dark, and in the phone menu.
const golden = JSON.parse(readFileSync(new URL("../../../examples/golden/the-art-of-feedback.json", import.meta.url), "utf8"));
golden.id = "sections";
golden.lessons[0].section = "Part one: Foundations";
golden.lessons[2].section = "Part two: Practice";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page, hash = "", dark = false) {
  await page.route((u) => u.pathname === "/_test/sections.json", (r) => r.fulfill({ json: golden }));
  await page.addInitScript((d) => {
    try {
      localStorage.setItem("cf:sections:dark", String(d));
    } catch {
      /* sandboxed frames */
    }
  }, dark);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("about:blank");
  await page.goto(`/?src=/_test/sections.json${hash}`);
}
async function axe(page: Page, label: string) {
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

test("sections head their lessons on the cover and in the menu, without changing numbering", async ({ page }) => {
  await open(page);
  const outline = page.locator(".cf-cover__outline li");
  await expect(outline.first()).toHaveText("Part one: Foundations");
  const items = await outline.allTextContents();
  expect(items.map((t) => t.trim())).toEqual(["Part one: Foundations", `1${golden.lessons[0].title}`, `2${golden.lessons[1].title}`, "Part two: Practice", `3${golden.lessons[2].title}`, `4${golden.lessons[3].title}`]);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector(".cf-cover__outline")!).opacity)).toBe("1");
  await axe(page, "cover");

  await page.goto(`/?src=/_test/sections.json#/lesson/${golden.lessons[2].id}`);
  const menu = page.locator(".cf-lessons");
  await expect(menu.locator(".cf-lessons__section")).toHaveText(["Part one: Foundations", "Part two: Practice"]);
  // The second heading sits directly above lesson 3.
  const order = await menu.locator(":scope > li").evaluateAll((lis) => lis.map((li) => (li.classList.contains("cf-lessons__section") ? `§${li.textContent}` : li.querySelector(".cf-lesson-link__title")?.textContent)));
  expect(order).toEqual(["§Part one: Foundations", golden.lessons[0].title, golden.lessons[1].title, "§Part two: Practice", golden.lessons[2].title, golden.lessons[3].title]);
  await expect(page.locator(".cf-lesson-header__eyebrow")).toContainText("3 of 4");
  // Section headings aren't controls: Tab goes from lesson link to lesson link.
  expect(await menu.locator(".cf-lessons__section button, .cf-lessons__section a").count()).toBe(0);
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll(".cf-lesson-header__eyebrow, .cf-lesson-header__title")].every((el) => getComputedStyle(el).opacity === "1"))).toBe(true);
  await axe(page, "lesson");
});

test("sections in dark mode and in the phone menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, `#/lesson/${golden.lessons[0].id}`, true);
  await page.getByRole("button", { name: "Open course menu" }).click();
  await expect(page.locator(".cf-sidebar[data-open] .cf-lessons__section").first()).toBeVisible();
  await page.waitForTimeout(400);
  await axe(page, "phone menu, dark");
});
