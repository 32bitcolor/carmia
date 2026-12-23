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
  // The cover animates in; under a loaded run, Tab can run out before the button exists.
  await page.locator(".cf-btn--start").waitFor();
  await tabTo(page, focusedIs(page, ".cf-btn--start"));
  await page.keyboard.press("Enter");
  // The first lesson loads with a view transition; give it longer under a loaded test run.
  await expect(page.getByRole("heading", { level: 1, name: "Why feedback matters" })).toBeVisible({ timeout: 10_000 });
});

test("continue gate and accordion (Enter / Space)", async ({ page }) => {
  await page.goto("/#/lesson/l1");
  // Blocks load on their own and can redraw the gate: tabbing before that's done can lose focus under a loaded run.
  await page.waitForLoadState("networkidle");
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
  await page.getByRole("tab").first().waitFor(); // under a loaded run, Tab can run out before the lesson exists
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
  await page.locator(".cf-kc input").first().waitFor({ state: "attached" }); // the block's code loads lazily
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

test("gallery: lightbox opens with Enter, arrows move, Esc closes and restores focus", async ({ page }) => {
  await page.goto("/#/lesson/l4");
  await page.locator(".cf-gallery__open").first().waitFor();
  await tabTo(page, focusedIs(page, ".cf-gallery__open"));
  await page.keyboard.press("Enter");
  const box = page.getByRole("dialog");
  await expect(box).toHaveAttribute("aria-label", "Image 1 of 3");
  await expect(page.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(box).toHaveAttribute("aria-label", "Image 2 of 3");
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await expect(page.locator(".cf-gallery__open").first()).toBeFocused();
});

test("carousel: arrow keys move between slides", async ({ page }) => {
  await page.goto("/#/lesson/l4");
  await page.locator(".cf-carousel__track").waitFor(); // the gallery block loads lazily
  await tabTo(page, focusedIs(page, ".cf-carousel__track"));
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".cf-carousel__dot").nth(1)).toHaveAttribute("aria-current", "true");
});

test("button: jumps to another lesson with Enter", async ({ page }) => {
  await page.goto("/#/lesson/l4");
  await page.getByRole("button", { name: /Revisit the SBI model/ }).waitFor(); // the button block loads lazily
  await tabTo(page, () => page.evaluate(() => (document.activeElement?.tagName === "BUTTON" && document.activeElement.textContent?.includes("Revisit the SBI model")) ?? false));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The SBI model");
});
