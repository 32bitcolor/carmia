import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Theme mode: the full-screen theme workspace beside the live player.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function axe(page: Page, label: string) {
  // The player inside the preview has its own axe gate (apps/player); scan the studio UI around it.
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).include('[role="dialog"][aria-labelledby="theme-mode-title"]').exclude("iframe").analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

async function newCourse(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Theme mode ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForSelector(".ed-block");
}

/** A CSS variable as the player in the preview sees it. */
const playerVar = (page: Page, name: string) =>
  page
    .frameLocator('iframe[title="Theme preview"]')
    .locator(".cf-theme")
    .first()
    .evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);

test("Theme mode edits the course live and Discard changes puts it back", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await newCourse(page);

  await page.getByRole("button", { name: "Theme", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "Theme" });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole("button", { name: "Discard changes" })).toBeDisabled();
  const sections = dlg.getByRole("navigation", { name: "Theme sections" });
  await expect(page.frameLocator('iframe[title="Theme preview"]').locator(".cf-theme").first()).toBeVisible({ timeout: 20_000 });
  await axe(page, "themes and kits");

  // Colors: a preset theme color, then light text on it.
  await sections.getByRole("button", { name: "Colors" }).click();
  await axe(page, "colors");
  const before = await playerVar(page, "--cf-font-heading");
  const accent = await playerVar(page, "--cf-accent");
  await dlg.getByRole("radiogroup", { name: "Theme color" }).getByRole("radio", { name: "Ruby" }).click();
  await expect(dlg.getByRole("radiogroup", { name: "Theme color" }).getByRole("radio", { name: "Ruby" })).toHaveAttribute("aria-checked", "true");
  await dlg.getByRole("radiogroup", { name: "Contrast" }).getByRole("radio", { name: "Light text" }).click();
  await expect(dlg.getByText(/passes WCAG AA/)).toBeVisible();
  await expect(dlg.getByRole("button", { name: "Discard changes" })).toBeEnabled();

  // Headings take a color of their own, and go back to automatic.
  // Automatic can be tinted towards the theme color: wait until the preview has Ruby.
  await expect.poll(() => playerVar(page, "--cf-accent"), { timeout: 10_000 }).not.toBe(accent);
  const automatic = await playerVar(page, "--cf-fg-heading");
  const heading = dlg.getByRole("textbox", { name: "Heading color hex" });
  await heading.fill("#002B49");
  await heading.press("Enter");
  await expect.poll(() => playerVar(page, "--cf-fg-heading"), { timeout: 10_000 }).toBe("#002b49");
  await axe(page, "heading color");
  await dlg.getByRole("group", { name: "Heading color" }).getByRole("button", { name: "Use automatic" }).click();
  await expect.poll(() => playerVar(page, "--cf-fg-heading"), { timeout: 10_000 }).toBe(automatic);

  // Fonts: a pairing changes the player's heading font.
  await sections.getByRole("button", { name: "Fonts" }).click();
  await axe(page, "fonts");
  await dlg.getByRole("radio", { name: /^Editorial:/ }).click();
  await expect.poll(() => playerVar(page, "--cf-font-heading"), { timeout: 10_000 }).toContain("Fraunces");

  // Every other section renders and passes axe.
  for (const s of ["Cover page", "Navigation", "Lesson headers", "Blocks"]) {
    await sections.getByRole("button", { name: s }).click();
    await expect(dlg.locator("#theme-section-title")).toHaveText(s);
    await axe(page, s);
  }

  // Devices.
  await dlg.getByRole("radio", { name: "Phone" }).click();
  await expect(page.locator('iframe[title="Theme preview"]')).toHaveCSS("width", "390px");

  // Discard: back to how it was.
  await dlg.getByRole("button", { name: "Discard changes" }).click();
  await expect.poll(() => playerVar(page, "--cf-font-heading"), { timeout: 10_000 }).toBe(before);
  await sections.getByRole("button", { name: "Colors" }).click();
  await expect(dlg.getByRole("radiogroup", { name: "Theme color" }).getByRole("radio", { name: "Ruby" })).toHaveAttribute("aria-checked", "false");

  await dlg.getByRole("button", { name: "Done" }).click();
  await expect(dlg).toBeHidden();
});

test("brand colors are offered in color pickers", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await newCourse(page);
  await page.getByRole("button", { name: "Theme", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "Theme" });
  await dlg.getByRole("navigation", { name: "Theme sections" }).getByRole("button", { name: "Colors" }).click();
  await dlg.getByRole("radiogroup", { name: "Theme color" }).getByRole("radio", { name: "Forest" }).click();
  await dlg.getByRole("button", { name: "Done" }).click();

  // The Design panel's custom header color has a color field: the theme color is one click away.
  await page.getByRole("button", { name: "Design" }).first().click();
  const panel = page.locator('aside[aria-label="Design"]');
  await panel.getByRole("radiogroup", { name: "Lesson header background" }).getByRole("radio", { name: "Custom" }).click();
  const swatch = panel.getByRole("button", { name: "Use brand color #2f855a" }).first();
  await expect(swatch).toBeVisible();
});

test("Theme mode on a phone switches between settings and preview", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await newCourse(page);
  await page.getByRole("button", { name: "More", exact: true }).first().click();
  await page.getByRole("menuitem", { name: "Theme", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "Theme" });
  await expect(dlg.getByRole("tab", { name: "Settings" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('iframe[title="Theme preview"]')).toBeHidden();
  await dlg.getByRole("tab", { name: "Preview" }).click();
  await expect(page.locator('iframe[title="Theme preview"]')).toBeVisible();
  await axe(page, "phone preview");
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
});
