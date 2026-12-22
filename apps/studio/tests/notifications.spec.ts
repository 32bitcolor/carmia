import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { settled } from "./steady.ts";

// Notifications and scheduled refresh runs, end to end. Needs the stand-in portal
// (apps/renderer/test/mock-portal.mjs on :4600), the stand-in mail server and Slack webhook
// (tests/mock-notify.mjs on :4625/:4626), and the studio started with
//   CAPTURE_ALLOW_PRIVATE=1 ALLOW_PRIVATE_WEBHOOKS=1 SMTP_URL=smtp://127.0.0.1:4625
//   MAIL_FROM="Carmia <cf@example.test>" SCHEDULER_TICK_MS=5000
// Skipped when they aren't running.
const PORTAL = "http://localhost:4600";
const MOCK = "http://127.0.0.1:4626";
const DB = process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge";

async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

type Received = { mail: { to: string[]; raw: string }[]; slack: { text: string }[] };

test("notification settings, test messages, and a scheduled refresh that reports problems", async ({ page, request }) => {
  test.setTimeout(150_000);
  const up = await Promise.all([request.get(`${PORTAL}/login`), request.get(`${MOCK}/__received`)]).then((r) => r.every((x) => x.ok())).catch(() => false);
  test.skip(!up, "Start apps/renderer/test/mock-portal.mjs and tests/mock-notify.mjs first");
  await request.post(`${MOCK}/__reset`);
  const received = async () => (await (await request.get(`${MOCK}/__received`)).json()) as Received;
  const stamp = Date.now().toString(36);
  await signIn(page);

  // Admin → Settings → Notifications: Slack webhook (write-only) and which events go there.
  await page.goto("/admin/settings");
  await page.waitForLoadState("networkidle");
  const section = page.getByRole("form", { name: "Notifications" });
  await expect(section.getByText("Sent from Carmia <cf@example.test>.")).toBeVisible();
  await section.getByLabel("Slack incoming webhook").fill(`${MOCK}/hook/T000/B000/xyz`);
  await section.getByLabel("Screenshot refresh problems").check();
  await section.getByLabel("Images to review").check();
  await section.getByRole("button", { name: "Save" }).click();
  await expect(section.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await page.reload();
  await expect(section.getByLabel("Slack incoming webhook")).toHaveValue("");
  await expect(section.getByLabel("Slack incoming webhook")).toHaveAttribute("placeholder", /Saved/);
  await expect(section.getByLabel("Screenshot refresh problems")).toBeChecked();
  const axe = await settled(() => new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Test messages reach the mail server and Slack.
  await section.getByRole("button", { name: "Email me a test" }).click();
  await expect(section.getByText("Sent to owner@courseforge.local.")).toBeVisible({ timeout: 15_000 });
  await section.getByRole("button", { name: "Post a test to Slack" }).click();
  await expect(section.getByText("Posted to Slack.")).toBeVisible({ timeout: 15_000 });
  let got = await received();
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

  // A profile refreshed every day at 06:00.
  await page.goto("/admin/capture");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add a capture profile" }).click();
  const form = page.getByRole("form", { name: "New capture profile" });
  await form.getByLabel("Name", { exact: true }).fill(`Scheduled portal ${stamp}`);
  await form.getByLabel("Start address", { exact: true }).fill(`${PORTAL}/app/devices`);
  await form.getByLabel("Allowed domains", { exact: true }).fill("localhost");
  await form.getByLabel("Username or email", { exact: true }).fill("admin@example.test");
  await form.getByLabel("Password", { exact: true }).fill("demo-password");
  await form.getByLabel("Authenticator secret (optional)").fill("JBSWY3DPEHPK3PXP");
  await form.getByLabel("Refresh screenshots").selectOption("daily");
  await form.getByLabel("At", { exact: true }).selectOption("6");
  await form.getByRole("button", { name: "Add profile" }).click();
  const saved = page.getByRole("form", { name: `Scheduled portal ${stamp}` });
  await expect(saved).toContainText("daily at 06:00");
  await expect(saved).toContainText("Next run:");

  // Two screenshots: one that works and one outside the allowed domains (it fails). Then pretend
  // the last scheduled run was two days ago, so the scheduler starts one within a few seconds.
  const db = new pg.Client(DB);
  await db.connect();
  try {
    const { rows } = await db.query(`select p.id, u.id as uid from "CaptureProfile" p join "User" u on u.email = 'owner@courseforge.local' where p.name = $1`, [`Scheduled portal ${stamp}`]);
    const { id, uid } = rows[0] as { id: string; uid: string };
    for (const [name, url] of [
      [`Devices ${stamp}`, "/app/devices"],
      [`Elsewhere ${stamp}`, "https://example.org/"],
    ])
      await db.query(`insert into "CaptureRecipe" (id, "profileId", name, url, "createdById", "updatedAt", width, height, scale) values ($1, $2, $3, $4, $5, now(), 1000, 700, 1)`, [`r${stamp}${name.length}`, id, name, url, uid]);
    await db.query(`update "CaptureProfile" set "lastScheduledAt" = now() - interval '2 days' where id = $1`, [id]);
  } finally {
    await db.end();
  }

  // The scheduler runs it; the report says so, and the failure is notified in the app, by email and on Slack.
  const title = "1 of 2 screenshots couldn't be refreshed";
  await expect(async () => {
    await page.goto("/notifications");
    await expect(page.getByText(title).first()).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 90_000, intervals: [3000] });
  await page.goto("/images/runs");
  await expect(page.getByRole("row").filter({ hasText: "Schedule" }).first()).toBeVisible();
  await expect(async () => {
    got = await received();
    expect(got.mail.some((m) => m.to.includes("owner@courseforge.local") && m.raw.includes("couldn't be refreshed"))).toBe(true);
    expect(got.slack.some((s) => s.text.includes(title) && s.text.includes("/images/runs/"))).toBe(true);
  }).toPass({ timeout: 20_000 });
});
