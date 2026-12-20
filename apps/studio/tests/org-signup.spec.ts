import AxeBuilder from "@axe-core/playwright";
import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";

/**
 * Starting an organization (docs/help/organizations.md): someone asks at /signup → status page → an operator
 * approves in Admin → Organizations → the requester signs in with the password they chose and is the new
 * organization's owner, on the same address. Plus decline with a reason, the honeypot, and taken / reserved
 * sign-in names. Needs the studio started with ORG_SIGNUP=1 (or TENANT_SIGNUP=1) and its database (DATABASE_URL).
 */

const DB = process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge_orgs";
const OPERATOR = { email: process.env.STUDIO_EMAIL ?? "owner@courseforge.local", password: process.env.STUDIO_PASSWORD ?? "dev-password-123" };
const stamp = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
const db = new pg.Client({ connectionString: DB });

test.describe.configure({ mode: "serial" });
test.beforeAll(() => db.connect());
test.afterAll(async () => {
  // The organizations and requests made here go (which also frees this address's hourly request allowance).
  await db.query(`DELETE FROM "Organization" WHERE slug LIKE $1`, [`%${stamp}`]);
  await db.query(`DELETE FROM "User" u WHERE email LIKE $1 AND NOT EXISTS (SELECT 1 FROM "Membership" m WHERE m."userId" = u.id)`, [`%-${stamp}@example.com`]);
  await db.query(`DELETE FROM "TenantRequest" WHERE email LIKE $1`, [`%-${stamp}@example.com`]);
  await db.end();
});

async function axe(page: Page, what: string) {
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`), what).toEqual([]);
}

async function ask(page: Page, who: string, org: string, slug: string) {
  await page.goto("/signup");
  await page.fill("#orgName", org);
  await page.fill("#slug", slug);
  await page.fill("#name", who);
  await page.fill("#email", `${who.toLowerCase()}-${stamp}@example.com`);
  await page.fill("#password", "a-long-password-1");
  await page.fill("#confirm", "a-long-password-1");
  await page.getByRole("button", { name: "Send my request" }).click();
  await page.waitForURL(/\/signup\/status\//);
}

async function signInOperator(page: Page) {
  await page.goto("/login");
  await page.fill("#email", OPERATOR.email);
  await page.fill("#password", OPERATOR.password);
  await page.click("button:has-text('Sign in')");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test("someone asks for an organization, an operator approves it, and they sign in as its owner", async ({ browser }) => {
  const requester = await (await browser.newContext()).newPage();
  await requester.goto("/login");
  await requester.getByRole("link", { name: "Start an organization" }).click();
  await expect(requester.getByRole("heading", { name: "Start your organization" })).toBeVisible();
  await axe(requester, "/signup");
  // The sign-in name is suggested from the organization's name and checked as you type.
  await requester.fill("#orgName", "Default");
  await expect(requester.locator("#slug")).toHaveValue("default");
  await expect(requester.locator("#slug-help")).toContainText("reserved");

  await ask(requester, "Rhea", `Rhea Learning ${stamp}`, `rhea-${stamp}`);
  await expect(requester.getByRole("heading", { name: "Your organization request" })).toBeVisible();
  await expect(requester.locator("main")).toContainText(`rhea-${stamp}`);
  await axe(requester, "status page");
  const status = requester.url();

  // The name is now taken for anyone else.
  const other = await (await browser.newContext()).newPage();
  await other.goto("/signup");
  await other.fill("#orgName", "Someone else");
  await other.fill("#slug", `rhea-${stamp}`);
  await expect(other.locator("#slug-help")).toContainText("taken");

  const op = await (await browser.newContext()).newPage();
  await signInOperator(op);
  await op.goto("/admin/orgs");
  await axe(op, "/admin/orgs");
  const row = op.getByRole("list", { name: "Sign-up requests" }).getByRole("listitem").filter({ hasText: `Rhea Learning ${stamp}` });
  await expect(row).toContainText("Waiting for you");
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(row).toContainText("Approved");
  await expect(op.getByRole("list", { name: "Organizations" })).toContainText(`Rhea Learning ${stamp}`);

  await requester.goto(status);
  await expect(requester.getByRole("heading", { name: "Your organization is ready" })).toBeVisible();
  await requester.goto("/login");
  await requester.fill("#email", `rhea-${stamp}@example.com`);
  await requester.fill("#password", "a-long-password-1");
  await requester.click("button:has-text('Sign in')");
  await requester.waitForURL((u) => u.pathname === "/");
  await expect(requester.locator("body")).toContainText(`Rhea Learning ${stamp}`);
  await requester.goto("/admin/members");
  await expect(requester.locator("main")).toContainText(`rhea-${stamp}@example.com`);
  await expect(requester.locator("main")).not.toContainText(OPERATOR.email);
  // The password hash isn't kept once the organization exists.
  const { rows } = await db.query(`SELECT "passwordHash", status FROM "TenantRequest" WHERE slug=$1`, [`rhea-${stamp}`]);
  expect(rows[0]).toEqual({ passwordHash: null, status: "READY" });
});

test("an operator declines a request with a reason; bots filling the hidden field get nothing", async ({ browser }) => {
  const requester = await (await browser.newContext()).newPage();
  await ask(requester, "Dov", `Dov Co ${stamp}`, `dov-${stamp}`);
  const status = requester.url();
  const op = await (await browser.newContext()).newPage();
  await signInOperator(op);
  await op.goto("/admin/orgs");
  const row = op.getByRole("list", { name: "Sign-up requests" }).getByRole("listitem").filter({ hasText: `Dov Co ${stamp}` });
  await row.getByRole("button", { name: "Decline…" }).click();
  await row.getByRole("textbox").fill("We're full this month.");
  await row.getByRole("button", { name: "Decline", exact: true }).click();
  await expect(row).toContainText("Declined");
  await requester.goto(status);
  await expect(requester.locator("main")).toContainText("We're full this month.");
  expect((await db.query(`SELECT 1 FROM "Organization" WHERE slug=$1`, [`dov-${stamp}`])).rowCount).toBe(0);

  // Honeypot: looks like it worked, stores nothing.
  const bot = await (await browser.newContext()).newPage();
  await bot.goto("/signup");
  await bot.fill("#orgName", `Bot ${stamp}`);
  await bot.fill("#slug", `bot-${stamp}`);
  await bot.fill("#name", "Bot");
  await bot.fill("#email", `bot-${stamp}@example.com`);
  await bot.fill("#password", "a-long-password-1");
  await bot.fill("#confirm", "a-long-password-1");
  await bot.locator("#website").evaluate((el: HTMLInputElement) => (el.value = "http://spam.example"));
  await bot.getByRole("button", { name: "Send my request" }).click();
  await bot.waitForURL(/\/signup\/status\//);
  expect((await db.query(`SELECT 1 FROM "TenantRequest" WHERE slug=$1`, [`bot-${stamp}`])).rowCount).toBe(0);
});
