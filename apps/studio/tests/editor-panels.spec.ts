import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// The block library docks at the window's left edge (not under the + button), and the block
// settings panel keeps to its column however wide its content is: a scenario whose scene has a
// long name once pushed the panel (and the page) past the window's right edge.
async function newCourse(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Panels ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForLoadState("networkidle");
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("block library docks left; the settings panel stays in its column", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await newCourse(page);

  // The library: docked at the left edge under the editor bar, full height, saying where the block goes.
  await page.getByRole("button", { name: "Add block" }).click();
  const library = page.getByRole("dialog", { name: "Insert block" });
  await expect(library).toBeVisible();
  const box = (await library.boundingBox())!;
  expect(box.x).toBe(0);
  expect(box.y + box.height).toBeGreaterThanOrEqual(899);
  await expect(library).toContainText("Adds to the end of the lesson");
  // Reduced motion keeps a short fade (Motion only drops movement): check contrast once it's fully shown.
  await expect.poll(() => library.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  const axe = await settled(() => new AxeBuilder({ page }).include('[role="dialog"][aria-label="Insert block"]').withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(library).toHaveCount(0);

  // Insert a scenario from the keyboard.
  await page.getByRole("button", { name: "Add block" }).click();
  await page.keyboard.type("scenario");
  await page.keyboard.press("Enter");
  await expect(library).toHaveCount(0);
  const scenario = page.locator('.ed-block:has([data-cf-block="scenario"])');
  await expect(scenario).toHaveCount(1);

  // A scene with a long name (it also lists in the "First scene" menu).
  const settings = page.getByRole("complementary", { name: "Block settings" });
  if (!(await settings.isVisible())) await scenario.getByRole("button", { name: "Block settings" }).click();
  await expect(settings).toBeVisible();
  await settings.getByRole("button", { name: "Scenes", exact: true }).click();
  const scenes = settings.locator("fieldset, section, div").filter({ has: page.getByText(/^Scenes \(/) }).last();
  await scenes.locator("button[aria-expanded]").first().click();
  const label = settings.getByLabel(/^Label$|Scene name|^Name$/).first();
  await label.fill("Opening: the learner arrives late to a difficult one-to-one about missed deadlines");
  await page.waitForTimeout(300);
  expect((await settings.boundingBox())!.width).toBeLessThanOrEqual(331);
  expect(await overflow(page)).toBe(0);

  // Phone: the library takes the width and nothing is wider than the window.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Add block" }).click();
  await expect(library).toBeVisible();
  expect((await library.boundingBox())!.width).toBeLessThanOrEqual(390);
  expect(await overflow(page)).toBe(0);
});
