import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Screen capture end to end, against the stand-in portal (apps/renderer/test/mock-portal.mjs on
// :4600, with the renderer and studio started with CAPTURE_ALLOW_PRIVATE=1): an owner adds a
// capture profile (two-step sign-in with an authenticator code), an editor captures a screenshot
// into the image library, and recapturing makes version 2. Skipped when the portal isn't running.
const PORTAL = "http://localhost:4600";

async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", "owner@courseforge.local");
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

test("capture profile → screenshot → recapture", async ({ page, request }) => {
  test.setTimeout(120_000);
  const up = await request.get(`${PORTAL}/login`).then((r) => r.ok()).catch(() => false);
  test.skip(!up, "The stand-in portal isn't running (node apps/renderer/test/mock-portal.mjs)");
  await request.get(`${PORTAL}/__version?set=1`);
  const stamp = Date.now().toString(36);
  await signIn(page);

  // Owner: add a profile. Credentials are write-only afterwards.
  await page.goto("/admin/capture");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add a capture profile" }).click();
  const form = page.getByRole("form", { name: "New capture profile" });
  await form.getByLabel("Name", { exact: true }).fill(`Demo portal ${stamp}`);
  await form.getByLabel("Start address", { exact: true }).fill(`${PORTAL}/app/devices`);
  await form.getByLabel("Allowed domains", { exact: true }).fill("localhost");
  await form.getByLabel("Username or email", { exact: true }).fill("admin@example.test");
  await form.getByLabel("Password", { exact: true }).fill("demo-password");
  await form.getByLabel("Authenticator secret (optional)").fill("JBSWY3DPEHPK3PXP");
  await form.getByRole("button", { name: "Add profile" }).click();
  const saved = page.getByRole("form", { name: `Demo portal ${stamp}` });
  await expect(saved).toBeVisible();
  await expect(saved.getByLabel("Password", { exact: true })).toHaveAttribute("placeholder", "Saved (leave blank to keep)");
  await expect(saved.getByLabel("Password", { exact: true })).toHaveValue("");
  const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Images: capture a screenshot with a numbered highlight and a blurred column.
  await page.goto("/images");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New screenshot" }).click();
  const dlg = page.getByRole("dialog", { name: "New screenshot" });
  await dlg.getByLabel("Name", { exact: true }).fill(`Devices ${stamp}`);
  await dlg.getByLabel("App").selectOption({ label: `Demo portal ${stamp}` });
  await dlg.getByLabel("Page (path or full address)").fill("/app/devices");
  await dlg.getByRole("button", { name: "Add a step" }).click();
  await dlg.getByLabel("Step 1 action").selectOption("wait");
  await dlg.getByLabel("Step 1 target").fill("#devices");
  await dlg.getByRole("button", { name: "Add a highlight" }).click();
  await dlg.getByLabel("Highlight 1 target").fill("#add");
  await dlg.getByLabel("Blur (one selector per line)").fill(".who");
  await dlg.getByLabel("Ignore when comparing versions").fill(".clock");
  await dlg.getByLabel("Alt text").fill("The Devices list with Add device highlighted");
  await dlg.getByRole("button", { name: "Capture" }).click();
  await expect(dlg.getByText("Captured and saved to the image library.")).toBeVisible({ timeout: 60_000 });
  const src = await dlg.getByRole("img", { name: "The Devices list with Add device highlighted" }).getAttribute("src");
  expect(src).toMatch(/^\/assets\/[a-f0-9]+\.webp$/);
  const img = await request.get(src!);
  expect(img.headers()["content-type"]).toContain("image/webp");
  await dlg.getByRole("button", { name: "Done" }).click();

  // The library lists it; Recapture makes version 2.
  const card = page.locator("li", { has: page.getByRole("heading", { name: `Devices ${stamp}` }) });
  await expect(card).toContainText("v1");
  await card.getByRole("button", { name: "Recapture" }).click();
  await expect(card).toContainText("v2", { timeout: 60_000 });
  await card.getByRole("button", { name: `Details: Devices ${stamp}` }).click();
  const details = page.getByRole("dialog", { name: `Devices ${stamp}` });
  await expect(details.getByRole("img", { name: "Version 1" })).toBeVisible();
  await expect(details.getByRole("img", { name: "Version 2" })).toBeVisible();
  await expect(details.getByText("Not used in any course you can open.")).toBeVisible();
});
