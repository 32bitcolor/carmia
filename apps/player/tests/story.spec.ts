import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled, steady } from "./steady.ts";

// Phase 5 step 2: hero, cards, before/after, stat icons, glossary terms and
// footnotes. AA in light and dark; every interaction by keyboard.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/story-course.json", import.meta.url), "utf8"));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page, hash: string, dark = false) {
  await page.route((u) => u.pathname === "/_test/story.json", (r) => r.fulfill({ json: fixture }));
  await page.addInitScript((d) => {
    try {
      localStorage.setItem("cf:story:dark", String(d));
    } catch {
      /* sandboxed frames */
    }
  }, dark);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/?src=/_test/story.json${hash}`);
  await page.locator(".cf-lesson-header__title").waitFor();
  // The header fades in even with reduced motion; contrast checks need it settled.
  await expect.poll(() => page.locator(".cf-lesson-header__eyebrow").evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
}
async function scrollAll(page: Page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 400) await page.evaluate((y) => window.scrollTo(0, y), y);
  await page.waitForTimeout(500);
}
async function axe(page: Page, label: string) {
  await steady(page);
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

for (const dark of [false, true])
  for (const lesson of ["l1", "l2"])
    test(`axe: ${lesson} ${dark ? "dark" : "light"}`, async ({ page }) => {
      await open(page, `#/lesson/${lesson}`, dark);
      if (dark) await expect(page.locator(".cf-app")).toHaveAttribute("data-mode", "dark");
      await scrollAll(page);
      await axe(page, `${lesson} ${dark ? "dark" : "light"}`);
    });

test("glossary terms: keyboard popover, Escape, glossary page", async ({ page }) => {
  await open(page, "#/lesson/l1");
  const term = page.getByRole("button", { name: "SBI", exact: true });
  await term.focus();
  await page.keyboard.press("Enter");
  const tip = page.getByRole("tooltip");
  await expect(tip).toContainText("Situation, behavior, impact");
  await expect(term).toHaveAttribute("aria-expanded", "true");
  await expect(term).toHaveAttribute("aria-describedby", "cf-termpop");
  await axe(page, "glossary popover");
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await expect(term).toBeFocused();
  // The sidebar links to the glossary page, terms in alphabetical order.
  await page.getByRole("button", { name: "Glossary" }).click();
  await expect(page).toHaveURL(/#\/glossary$/);
  await expect(page.locator(".cf-glossary__entry dt")).toHaveText(["Feedforward", "SBI"]);
  await axe(page, "glossary page");
});

test("footnotes: numbered in order, jump without leaving the lesson", async ({ page }) => {
  await open(page, "#/lesson/l1");
  await scrollAll(page);
  const refs = page.locator(".cf-fnref a");
  await expect(refs).toHaveText(["1", "2"]);
  await expect(refs.first()).toHaveAttribute("aria-label", "Footnote 1");
  await expect(page.locator(".cf-footnotes li")).toHaveCount(2);
  await refs.nth(1).click();
  await expect(page.locator("#cf-fn-n2")).toBeFocused();
  await expect(page).toHaveURL(/#\/lesson\/l1$/);
  await page.locator("#cf-fn-n2").getByRole("link", { name: "Back to the text" }).click();
  await expect(page.locator("#block-tx")).toBeFocused();
  await expect(page.locator(".cf-lesson-header__title")).toHaveText("Openers");
});

test("hero, cards and before/after by keyboard", async ({ page }) => {
  await open(page, "#/lesson/l1");
  await expect(page.locator(".cf-stat__icon svg")).toHaveCount(3);
  // The hero's lesson button navigates.
  await page.getByRole("button", { name: /Start with the model/ }).click();
  await expect(page.locator(".cf-lesson-header__title")).toHaveText("Cards and comparisons");
  await scrollAll(page);
  // Link cards: a lesson card is a button, a URL card a link that opens a new tab.
  await expect(page.getByRole("link", { name: /Read the guide/ })).toHaveAttribute("target", "_blank");
  // Slider: a labeled range; arrow keys move the divider.
  const range = page.getByRole("slider", { name: /Compare Before and After/ });
  await expect(range).toHaveAttribute("aria-valuetext", "50% Before, 50% After");
  await range.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  await expect(range).toHaveAttribute("aria-valuetext", "55% Before, 45% After");
  // Toggle: pressed state switches.
  const autumn = page.getByRole("button", { name: "Autumn" });
  await autumn.focus();
  await page.keyboard.press("Enter");
  await expect(autumn).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".cf-ba__stage[data-showing]")).toHaveAttribute("data-showing", "after");
  await page.getByRole("button", { name: /Back to openers/ }).click();
  await expect(page.locator(".cf-lesson-header__title")).toHaveText("Openers");
});
