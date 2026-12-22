import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled, steady } from "./steady.ts";

// Course design settings (Rise's Theme panel): cover layouts and author, navigation types,
// course search, learner-marked completion, lesson header styles and lesson buttons.
// Each variant is checked for WCAG 2.2 AA in light and dark.
const golden = JSON.parse(readFileSync(new URL("../../../examples/golden/the-art-of-feedback.json", import.meta.url), "utf8"));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page, patch: Record<string, unknown>, hash = "", dark = false) {
  const id = `design-${Math.random().toString(36).slice(2, 8)}`;
  const course = { ...structuredClone(golden), id, ...patch };
  await page.route((u) => u.pathname === `/_test/${id}.json`, (r) => r.fulfill({ json: course }));
  await page.addInitScript(([k, d]) => {
    try {
      localStorage.setItem(k as string, String(d));
    } catch {
      /* sandboxed frames */
    }
  }, [`cf:${id}:dark`, dark]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("about:blank");
  await page.goto(`/?src=/_test/${id}.json${hash}`);
}
async function axe(page: Page, label: string) {
  // Measure once entrances have finished: text mid-fade is partly transparent.
  await page.locator("h1").first().waitFor({ state: "attached" });
  await page.waitForFunction(() => {
    const els = [...document.querySelectorAll(".cf-lesson-header *, .cf-cover *")];
    return els.length > 0 && els.every((e) => getComputedStyle(e).opacity === "1");
  }, null, { timeout: 10_000 });
  await page.waitForTimeout(200);
  await steady(page);
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

test("cover: two-thirds with the image on the right, author, no start button; the outline opens lessons", async ({ page }) => {
  await open(page, { author: { name: "Sam Writer" }, cover: { ...golden.cover, layout: "two-thirds", imageSide: "right", showAuthor: true, showStartButton: false } });
  const cover = page.locator(".cf-cover");
  await expect(cover).toHaveAttribute("data-layout", "two-thirds");
  await expect(cover.locator(".cf-author")).toContainText("Sam Writer");
  await expect(page.locator(".cf-btn--start")).toHaveCount(0);
  const media = await page.locator(".cf-cover__media").boundingBox();
  expect(media!.x).toBeGreaterThan(300);
  expect(media!.width).toBeGreaterThan(800);
  for (const dark of [false, true]) {
    if (dark) await open(page, { author: { name: "Sam Writer" }, cover: { ...golden.cover, layout: "two-thirds", imageSide: "right", showAuthor: true, showStartButton: false } }, "", true);
    await axe(page, `cover ${dark ? "dark" : "light"}`);
  }
  await page.getByRole("list", { name: "Lessons" }).getByRole("button", { name: "The SBI model" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The SBI model" })).toBeVisible();
});

test("full-bleed cover with a light wash keeps text readable", async ({ page }) => {
  for (const dark of [false, true]) {
    await open(page, { cover: { ...golden.cover, layout: "full-bleed", align: "center", overlay: { tone: "light", opacity: 0.8 } } }, "", dark);
    await expect(page.locator(".cf-cover")).toHaveAttribute("data-tone", "light");
    await axe(page, `light wash ${dark ? "dark" : "light"}`);
  }
});

test("no cover page: the course opens on the first lesson", async ({ page }) => {
  await open(page, { cover: { ...golden.cover, enabled: false } });
  await expect(page.getByRole("heading", { level: 1, name: "Why feedback matters" })).toBeVisible();
  await expect(page.locator(".cf-cover")).toHaveCount(0);
});

test("compact navigation and course search (keyboard)", async ({ page }) => {
  await open(page, { navigation: { ...golden.navigation, type: "compact" } }, "#/lesson/l1");
  // Closed, it's gone for everyone: not seen, not in Tab order, not read out.
  const menu = page.locator(".cf-sidebar");
  await expect(menu).toBeHidden();
  const opener = page.getByRole("button", { name: /Open course menu/ });
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await expect(page.getByRole("button", { name: "Close course menu" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(menu).toBeVisible();
  await axe(page, "compact menu open");
  await page.getByRole("button", { name: "Search course" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Search course" });
  await expect(dialog.getByRole("searchbox")).toBeFocused();
  await page.keyboard.type("situation");
  await expect(dialog.getByRole("status")).toHaveText(/\d+ results?/);
  await axe(page, "search");
  await dialog.getByRole("button").filter({ hasText: "The SBI model" }).first().click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "The SBI model" })).toBeVisible();
  // Escape closes the search and focus returns.
  await page.getByRole("button", { name: /Open course menu/ }).click();
  await page.getByRole("button", { name: "Search course" }).first().click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Search course" })).toHaveCount(0);
});

test("search off hides it; restricted navigation keeps locked lessons out of results", async ({ page }) => {
  await open(page, { navigation: { ...golden.navigation, search: false } }, "#/lesson/l1");
  await expect(page.getByRole("button", { name: "Search course" })).toHaveCount(0);
  await open(page, { navigation: { ...golden.navigation, restricted: true } }, "#/lesson/l1");
  await page.getByRole("button", { name: "Search course" }).first().click();
  await page.keyboard.type("recap");
  await expect(page.getByRole("dialog").getByRole("button").filter({ hasText: "Resources and recap" })).toHaveCount(0);
});

test("learners mark lessons complete; full-width lesson buttons", async ({ page }) => {
  await open(page, { navigation: { ...golden.navigation, learnerMarkComplete: true, lessonButtons: { show: true, style: "bar", surface: "brand" } } }, "#/lesson/l4");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const mark = page.getByRole("button", { name: "Mark lesson complete" });
  await expect(mark).toBeVisible();
  // Reaching the end doesn't complete the lesson by itself.
  await page.waitForTimeout(800);
  await expect(page.locator(".cf-lessons li[data-done]")).toHaveCount(0);
  await expect(page.locator(".cf-lessonbar__btn")).toHaveCount(2);
  for (const dark of [false, true]) {
    if (dark) {
      await open(page, { navigation: { ...golden.navigation, learnerMarkComplete: true, lessonButtons: { show: true, style: "bar", surface: "brand" } } }, "#/lesson/l4", true);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    }
    await axe(page, `lesson bar ${dark ? "dark" : "light"}`);
  }
  await page.getByRole("button", { name: "Mark lesson complete" }).click();
  await expect(page.getByRole("button", { name: "Lesson complete" })).toBeDisabled();
  await expect(page.locator(".cf-lessons li[data-done]")).toHaveCount(1);
});

test("lesson headers: custom color, black, image with a light wash, hidden", async ({ page }) => {
  const image = golden.cover.image;
  for (const [label, lessonHeader] of [
    ["custom", { surface: "custom", color: "#7a1f5c", size: "L" }],
    ["black", { surface: "black", size: "S" }],
    ["image", { surface: "image", image: { ...image, decorative: true }, overlay: { tone: "light", opacity: 0.85 } }],
  ] as const) {
    for (const dark of [false, true]) {
      await open(page, { lessonHeader }, "#/lesson/l1", dark);
      await expect(page.locator(".cf-lesson-header")).toBeVisible();
      await axe(page, `header ${label} ${dark ? "dark" : "light"}`);
    }
  }
  await open(page, { lessonHeader: { show: false } }, "#/lesson/l1");
  await expect(page.locator(".cf-lesson-header")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Why feedback matters" })).toBeAttached();
});

test("navigation none hides the menu; top bar shows at desktop widths", async ({ page }) => {
  await open(page, { navigation: { ...golden.navigation, type: "none" } }, "#/lesson/l1");
  await expect(page.locator(".cf-sidebar")).toHaveCount(0);
  await open(page, { navigation: { ...golden.navigation, type: "topbar" } }, "#/lesson/l1");
  await expect(page.locator(".cf-topbar")).toBeVisible();
  await expect(page.locator(".cf-sidebar")).toBeHidden();
});
