import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Notification settings and test messages, end to end. Needs the stand-in mail server and Slack webhook
// (tests/mock-notify.mjs on :4625/:4626), and the studio started with
//   ALLOW_PRIVATE_WEBHOOKS=1 SMTP_URL=smtp://127.0.0.1:4625 MAIL_FROM=…
// Skipped when it isn't running.
const MOCK = "http://127.0.0.1:4626";

async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

type Received = { mail: { to: string[]; raw: string }[]; slack: { text: string }[] };

test("notification settings and test messages", async ({ page, request }) => {
  const up = await request.get(`${MOCK}/__received`).then((r) => r.ok()).catch(() => false);
  test.skip(!up, "Start tests/mock-notify.mjs first");
  await request.post(`${MOCK}/__reset`);
  const received = async () => (await (await request.get(`${MOCK}/__received`)).json()) as Received;
  await signIn(page);

  // Admin → Settings → Notifications: Slack webhook (write-only) and which events go there.
  await page.goto("/admin/settings");
  await page.waitForLoadState("networkidle");
  const section = page.getByRole("form", { name: "Notifications" });
  await expect(section.getByText(/^Sent from Carmia/)).toBeVisible();
  await section.getByLabel("Slack incoming webhook").fill(`${MOCK}/hook/T000/B000/xyz`);
  await section.getByRole("checkbox", { name: /^Server recaptures/ }).check();
  await section.getByLabel("Images to review").check();
  await section.getByRole("button", { name: "Save" }).click();
  await expect(section.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.reload();
  await expect(section.getByLabel("Slack incoming webhook")).toHaveValue("");
  await expect(section.getByLabel("Slack incoming webhook")).toHaveAttribute("placeholder", /Saved/);
  await expect(section.getByRole("checkbox", { name: /^Server recaptures/ })).toBeChecked();
  const axe = await settled(() => new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Test messages reach the mail server and Slack.
  await section.getByRole("button", { name: "Email me a test" }).click();
  await expect(section.getByText("Sent to owner@courseforge.local.")).toBeVisible({ timeout: 15_000 });
  await section.getByRole("button", { name: "Post a test to Slack" }).click();
  await expect(section.getByText("Posted to Slack.")).toBeVisible({ timeout: 15_000 });
  const got = await received();
  expect(got.mail.some((m) => m.to.includes("owner@courseforge.local") && m.raw.includes("Carmia test notification"))).toBe(true);
  expect(got.slack.some((s) => s.text.startsWith("Carmia test notification"))).toBe(true);

  // Account → Notifications: each person chooses which emails they get.
  await page.goto("/settings/account?tab=notifications");
  await expect(page.getByLabel("Review comments")).toBeChecked();
  await page.getByLabel("Review comments").uncheck();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Review comments")).not.toBeChecked();
  await page.getByLabel("Review comments").check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
});
