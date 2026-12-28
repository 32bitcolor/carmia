import { expect, test, type Page } from "@playwright/test";

// The dark mode switch in the menu: the device's setting until someone chooses, then their choice, on every page and
// from the first paint. Courses keep their own colors.
const signIn = async (page: Page) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
};
const sw = (page: Page) => page.getByRole("navigation", { name: "Main" }).getByRole("switch", { name: "Dark mode" });
/** How light the page is behind everything, 0 to 1. */
const lightness = (page: Page, selector = "body") =>
  page.locator(selector).first().evaluate((el) => {
    const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    c.fillStyle = getComputedStyle(el).backgroundColor;
    c.fillRect(0, 0, 1, 1);
    const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
    return (r! + g! + b!) / 765;
  });
const isDark = (page: Page) => expect.poll(() => lightness(page)).toBeLessThan(0.2);
const isLight = (page: Page) => expect.poll(() => lightness(page)).toBeGreaterThan(0.9);

test("follows the device until someone chooses, then keeps their choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn(page);
  await isDark(page);
  await expect(sw(page)).toHaveAttribute("aria-checked", "true");
  await page.emulateMedia({ colorScheme: "light" });
  await isLight(page);
  await expect(sw(page)).toHaveAttribute("aria-checked", "false");

  // By keyboard, as well as by click.
  await sw(page).focus();
  await page.keyboard.press("Space");
  await isDark(page);
  await expect(sw(page)).toHaveAttribute("aria-checked", "true");
  await expect(sw(page)).toBeFocused();

  // The next page arrives dark from the server: no flash of white, with or without scripts.
  expect(await (await page.request.get("/images")).text()).toMatch(/<html[^>]* data-appearance="dark"/);
  await page.goto("/images");
  await isDark(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Help" }).click();
  await page.waitForURL("/help");
  await isDark(page);

  // A choice wins over the device, both ways.
  await page.emulateMedia({ colorScheme: "dark" });
  await sw(page).click();
  await isLight(page);
  await page.reload();
  await isLight(page);
  await expect(sw(page)).toHaveAttribute("aria-checked", "false");
});

test("another open tab catches up, and the switch works narrow and on a phone", async ({ page, context }) => {
  await signIn(page);
  const other = await context.newPage();
  await other.goto("/brand");
  await expect(sw(other)).toBeVisible();
  await other.waitForLoadState("networkidle");
  const was = (await sw(page).getAttribute("aria-checked")) === "true";
  await page.bringToFront();
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await sw(page).click();
  await (was ? isLight : isDark)(page);
  await other.bringToFront();
  await other.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); // headless tabs never hide
  await (was ? isLight : isDark)(other);
  await expect(sw(other)).toHaveAttribute("aria-checked", String(!was));
  await page.getByRole("button", { name: "Expand sidebar" }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open menu" }).click();
  const drawer = page.getByRole("dialog", { name: "Menu" });
  await drawer.getByRole("switch", { name: "Dark mode" }).click();
  await (was ? isDark : isLight)(page);
  await expect(drawer).toBeVisible(); // so the change can be seen, and undone
});

test("a course on the canvas and in the preview keeps its own colors", async ({ page }) => {
  await signIn(page);
  if ((await sw(page).getAttribute("aria-checked")) === "false") await sw(page).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", "Appearance check");
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForSelector(".ed-block");
  await isDark(page);
  expect(await lightness(page, ".cf-lesson-header")).toBeGreaterThan(0.9);
  expect(await page.locator(".cf-lesson-header").first().evaluate((e) => getComputedStyle(e).colorScheme)).toBe("light");
  await page.click('button:has-text("Preview")');
  const learner = page.frameLocator('iframe[title="Learner preview"]');
  await learner.locator("h1").first().waitFor();
  expect(await learner.locator(".cf-theme").first().evaluate((e) => getComputedStyle(e).colorScheme)).toBe("light");
});
