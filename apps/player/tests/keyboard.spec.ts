import { expect, test, type Page } from "@playwright/test";

// Quality gate: every interactive block is fully operable with the keyboard alone
// (DESIGN-SPEC §5, WAI-ARIA Authoring Practices). No mouse events in this file.

async function tabTo(page: Page, matches: () => Promise<boolean>, max = 80) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    if (await matches()) return;
  }
  throw new Error("never reached target with Tab");
}

const focusedIs = (page: Page, selector: string) => () => page.evaluate((s) => !!document.activeElement?.matches(s), selector);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("cover → start course with Enter", async ({ page }) => {
  await page.goto("/#/");
  await tabTo(page, focusedIs(page, ".cf-btn--start"));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Why feedback matters" })).toBeVisible();
});

test("continue gate and accordion (Enter / Space)", async ({ page }) => {
  await page.goto("/#/lesson/l1");
  await expect(page.locator(".cf-next")).toBeHidden(); // no "Up next" while content is gated
  await tabTo(page, focusedIs(page, ".cf-btn--continue"));
  await page.keyboard.press("Enter");
  await expect(page.locator(".cf-next")).toBeVisible();
  const first = page.locator(".cf-acc__trigger").first();
  await expect(first).toBeVisible();
  await tabTo(page, focusedIs(page, ".cf-acc__trigger"));
  await expect(first).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".cf-acc__panel").first()).toBeVisible();
  await page.keyboard.press("Space");
  await expect(first).toHaveAttribute("aria-expanded", "false");
});

test("tabs: arrow keys, Home and End move selection and focus", async ({ page }) => {
  await page.goto("/#/lesson/l2");
  await tabTo(page, focusedIs(page, '[role="tab"][aria-selected="true"]'));
  const tabs = page.getByRole("tab");
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight"); // wraps
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Tab"); // into the panel
  await expect(page.getByRole("tabpanel")).toBeFocused();
});

test("flashcards flip with Enter and Space", async ({ page }) => {
  await page.goto("/#/lesson/l2");
  await tabTo(page, focusedIs(page, ".cf-card"));
  const card = page.locator(".cf-card").first();
  await page.keyboard.press("Enter");
  await expect(card).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Space");
  await expect(card).toHaveAttribute("aria-pressed", "false");
});

test("knowledge check: choose with arrows, submit with Enter", async ({ page }) => {
  await page.goto("/#/lesson/l3");
  await tabTo(page, focusedIs(page, ".cf-kc input"));
  await page.keyboard.press("ArrowDown"); // radio group: moves to and selects the 2nd choice (correct)
  await tabTo(page, focusedIs(page, ".cf-kc .cf-btn"));
  await page.keyboard.press("Enter");
  await expect(page.locator(".cf-kc").first()).toHaveAttribute("data-result", "correct");
  await expect(page.getByRole("status").first()).toContainText("That's right");
});

test("sidebar: lessons reachable and focus is always visible", async ({ page }) => {
  await page.goto("/#/lesson/l1");
  await tabTo(page, focusedIs(page, ".cf-lesson-link:not([aria-current])"));
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Why feedback matters");
});
