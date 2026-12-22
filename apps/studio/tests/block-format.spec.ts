import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { settled } from "./steady.ts";

// Block format settings in the editor: exact padding (Custom, 0–200 px), heading spacing,
// and "Copy link to block".
// Only Chromium asks for these (and lets a test read the clipboard back).
const asks = !process.env.BROWSER || process.env.BROWSER === "chromium";
test.use({ permissions: asks ? ["clipboard-read", "clipboard-write"] : [] });

test("custom padding, heading spacing and copy link to block", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Format ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  const id = page.url().split("/courses/")[1]!;
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");
  const block = page.locator(".ed-block").first();
  await block.click({ position: { x: 40, y: 40 } });
  const panel = page.locator('aside[aria-label="Block settings"]');
  await panel.getByRole("tab", { name: "style" }).click();

  await panel.getByRole("radiogroup", { name: "Top padding" }).getByRole("radio", { name: "custom" }).click();
  const px = panel.getByLabel("Top padding, pixels");
  await expect(px).toHaveValue("30");
  await px.fill("140");
  await px.blur();
  await panel.getByRole("radiogroup", { name: "Space below the heading" }).getByRole("radio", { name: "L", exact: true }).click();
  const style = async () => (await (await page.request.get(`/api/courses/${id}/export?format=json`)).json()).lessons[0].blocks[0].style;
  await expect.poll(async () => (await style()).paddingTop).toBe(140);
  expect(await style()).toMatchObject({ headingSpacing: "L" });
  expect(await block.locator("section.cf-block").evaluate((el) => getComputedStyle(el).paddingTop)).toBe("140px");

  await page.waitForTimeout(300);
  const axe = await settled(() => new AxeBuilder({ page }).include('aside[aria-label="Block settings"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Back to a step.
  await panel.getByRole("radiogroup", { name: "Top padding" }).getByRole("radio", { name: "L", exact: true }).click();
  await expect.poll(async () => (await style()).paddingTop).toBe("L");

  // Copy link to block: the course's own link to this block.
  const blockId = await block.getAttribute("data-block-id");
  await block.hover();
  await block.getByRole("button", { name: "Copy link to block" }).click();
  // (WebKit lets no test read the clipboard back.)
  if (process.env.BROWSER !== "webkit") await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(`#/lesson/${(await (await page.request.get(`/api/courses/${id}/export?format=json`)).json()).lessons[0].id}/${blockId}`);
  await expect(page.getByText(/Link copied/)).toBeVisible();
});
