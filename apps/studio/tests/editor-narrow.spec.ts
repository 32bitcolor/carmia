import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { settled } from "./steady.ts";

// The editor on narrow windows (below 1024px): the canvas gets the width, the lesson list
// is a drawer behind a Lessons button, and block settings slide over the canvas on request.
test("narrow windows: lessons drawer, settings sheet, nothing wider than the window", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Narrow ${Date.now().toString(36)}`);
  await page.locator("label:has(input[name=template][value=sample])").click();
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");

  await page.setViewportSize({ width: 820, height: 900 });
  const outline = page.getByRole("navigation", { name: "Lessons" });
  await expect(outline).toBeHidden();
  // The canvas fills the window.
  const canvas = await page.getByRole("main", { name: "Lesson canvas" }).boundingBox();
  expect(canvas!.width).toBeGreaterThan(800);

  // Lessons drawer: opens from the top bar, picking a lesson closes it, Escape closes it.
  const toggle = page.getByRole("button", { name: "Lessons", exact: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(outline).toBeVisible();
  const axe = await settled(() => new AxeBuilder({ page }).include('nav[aria-label="Lessons"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await outline.getByText("The SBI model").click();
  await expect(outline).toBeHidden();
  await expect(page.getByLabel("Lesson title")).toHaveValue("The SBI model");
  await toggle.click();
  await page.keyboard.press("Escape");
  await expect(outline).toBeHidden();

  // Selecting a block doesn't cover the canvas; its toolbar opens the settings sheet.
  const block = page.locator(".ed-block").first();
  await block.click({ position: { x: 30, y: 30 } });
  const settings = page.getByRole("complementary", { name: "Block settings" });
  await expect(settings).toHaveCount(0);
  await block.getByRole("button", { name: "Block settings" }).click();
  await expect(settings).toBeVisible();
  expect((await settings.boundingBox())!.width).toBeLessThanOrEqual(380);
  await settings.getByRole("button", { name: "Close" }).first().click();
  await expect(settings).toHaveCount(0);

  // Phone width: the top bar and canvas fit.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.locator("header").getByRole("button", { name: "More", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Undo" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Phones: the selected block's toolbar sits above its content instead of covering it.
  const second = page.locator(".ed-block").nth(1);
  await second.scrollIntoViewIfNeeded();
  await second.click({ position: { x: 30, y: 60 } });
  const toolbar = second.getByRole("toolbar");
  await expect(toolbar).toBeVisible();
  // (At rest: further down a long block it stays in reach, over the content.)
  await second.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
  await second.evaluate((el) => { for (let p = el.parentElement; p; p = p.parentElement) if (p.scrollTop) return p.scrollBy({ top: -60, behavior: "instant" }); });
  const [bar, first] = await Promise.all([toolbar.boundingBox(), second.locator("h2, h3, p").first().boundingBox()]);
  expect(bar!.y + bar!.height).toBeLessThanOrEqual(first!.y);
  expect(bar!.x + bar!.width).toBeLessThanOrEqual(390);
  // Other blocks show no toolbar (there's no hover on a phone).
  await expect(page.locator(".ed-block").nth(2).getByRole("toolbar")).toBeHidden();

  // Wide windows float the toolbar across the block's top edge.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(async () => { const [bar, edge] = [(await toolbar.boundingBox())!, (await page.locator(".ed-block").nth(1).boundingBox())!.y]; return bar.y < edge && bar.y + bar.height > edge; }).toBe(true);
});
