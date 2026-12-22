import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Capture every page of an app, against the stand-in portal's hash-routed console
// (apps/renderer/test/mock-portal.mjs on :4600; renderer and studio with CAPTURE_ALLOW_PRIVATE=1):
// find pages, choose them, capture in the background, and never follow sign-out or "delete" links.
const PORTAL = "http://localhost:4600";

async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

test("find an app's pages, capture the chosen ones, then capture the rest", async ({ page, request }) => {
  test.setTimeout(180_000);
  const up = await request.get(`${PORTAL}/login`).then((r) => r.ok()).catch(() => false);
  test.skip(!up, "The stand-in portal isn't running (node apps/renderer/test/mock-portal.mjs)");
  const stamp = Date.now().toString(36);
  const app = `Console ${stamp}`;
  await signIn(page);

  await page.goto("/admin/capture");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add a capture profile" }).click();
  const form = page.getByRole("form", { name: "New capture profile" });
  await form.getByLabel("Name", { exact: true }).fill(app);
  await form.getByLabel("Start address", { exact: true }).fill(`${PORTAL}/console#/`);
  await form.getByLabel("Allowed domains", { exact: true }).fill("localhost");
  await form.getByLabel("Username or email", { exact: true }).fill("admin@example.test");
  await form.getByLabel("Password", { exact: true }).fill("demo-password");
  await form.getByLabel("Authenticator secret (optional)").fill("JBSWY3DPEHPK3PXP");
  await form.getByRole("button", { name: "Add profile" }).click();
  await expect(page.getByRole("form", { name: app })).toBeVisible();

  // Find pages first: the console's pages, one example user, no sign-out or delete.
  await page.goto("/images");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Capture every page" }).click();
  const dlg = page.getByRole("dialog", { name: "Capture every page" });
  await dlg.getByLabel("App").selectOption({ label: app });
  await dlg.getByLabel("Sharpness").selectOption("1");
  await dlg.getByRole("button", { name: "Find pages first" }).click();
  const list = dlg.getByRole("list", { name: "Pages found" });
  await expect(list).toBeVisible({ timeout: 90_000 });
  await expect(dlg.getByRole("heading", { name: "Found 10 pages" })).toBeVisible();
  for (const name of ["Home", "Users", "Devices", "User Groups", "Settings", "Security settings", "Policy Management", "Patch Management", "Software Management"]) await expect(list.getByText(name, { exact: true })).toBeVisible();
  await expect(list).not.toContainText("Reset all devices");
  await expect(list.getByText(/^User [0-9a-f]{4}$/)).toHaveCount(1);
  await expect(list).not.toContainText("Sign out");
  await expect(list).not.toContainText("delete-organization");
  await expect(dlg).toContainText("not followed");
  const axe = await settled(() => new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Leave Devices out, capture the other six.
  await list.getByRole("checkbox", { name: /^Devices/ }).uncheck();
  await dlg.getByRole("button", { name: "Capture 9 pages" }).click();
  await page.waitForURL(/\/images\/runs\//);
  await expect(page.getByRole("heading", { name: "Every page: capture report" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /^Finished/ })).toBeVisible({ timeout: 120_000 });
  const stat = (k: string) => page.locator("dl > div", { has: page.getByText(k, { exact: true }) }).locator("dd");
  await expect(stat("New")).toHaveText("9");
  await expect(stat("Failed")).toHaveText("0");
  const shot = page.getByRole("img", { name: "User Groups: screenshot" });
  await shot.scrollIntoViewIfNeeded();
  await expect(shot).toBeVisible();
  await expect(shot).toHaveJSProperty("complete", true);

  // The library has them, with recipes to refresh later.
  await page.goto(`/images?q=${encodeURIComponent("Security settings")}`);
  await expect(page.getByRole("button", { name: "Details: Security settings" }).first()).toBeVisible();

  // Find and capture all: Devices is new, and the six with screenshots are captured again.
  const runAll = async (refresh: boolean) => {
    await page.goto("/images");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Capture every page" }).click();
    await dlg.getByLabel("App").selectOption({ label: app });
    await dlg.getByLabel("Sharpness").selectOption("1");
    if (!refresh) await dlg.getByLabel(/Also refresh pages that already have a screenshot/).uncheck();
    await dlg.getByRole("button", { name: "Find and capture all" }).click();
    await page.waitForURL(/\/images\/runs\//);
    await expect(page.getByRole("status").filter({ hasText: /^Finished/ })).toBeVisible({ timeout: 120_000 });
  };
  await runAll(true);
  await expect(stat("Pages found")).toHaveText("10");
  await expect(stat("New")).toHaveText("1");
  expect(Number(await stat("Updated").textContent()) + Number(await stat("Unchanged").textContent())).toBe(9);
  await expect(stat("Failed")).toHaveText("0");
  await expect(page.getByRole("heading", { name: /^Devices/ })).toBeVisible();

  // With refreshing off, nothing is new and nothing is captured again.
  await runAll(false);
  await expect(stat("Already captured")).toHaveText("10");
  await expect(stat("New")).toHaveText("0");

  // The crawl never opened the sign-out link or the delete page.
  const visits = (await (await request.get(`${PORTAL}/__visits`)).json()) as string[];
  expect(visits).not.toContain("logout");
  expect(visits.some((v) => v.includes("delete"))).toBe(false);
  expect(visits).not.toContain("reset-all");
});
