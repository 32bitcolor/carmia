import AxeBuilder from "@axe-core/playwright";
import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { settled } from "./steady.ts";

/**
 * The hosted service's private operator app (apps/operator), end to end: sign in, create an organization, the new
 * owner's setup link works in the studio, suspend and reactivate it. And the product itself: no organization
 * creation anywhere, no /signup, and /api/internal/orgs refuses anyone without the secret. axe on every page.
 *
 * Needs the studio (STUDIO_URL) and the operator app (OPERATOR_URL) running against the same studio, with
 * OPERATOR_PASSWORD (the password behind its OPERATOR_PASSWORD_HASH), and DATABASE_URL for cleanup.
 */

const OPERATOR_URL = (process.env.OPERATOR_URL ?? "http://127.0.0.1:3400").replace(/\/$/, "");
const OPERATOR_PASSWORD = process.env.OPERATOR_PASSWORD ?? "";
const SHOTS = process.env.OPERATOR_SHOTS;
const DB = process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge";
const stamp = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
const ORG = `Operator Test ${stamp}`;
const SLUG = `op-${stamp}`;
const OWNER = { name: "Olive Owner", email: `olive-${stamp}@example.com`, password: `olive-chosen-${stamp}` };

const db = new pg.Client({ connectionString: DB });
let orgId = "";

async function axe(page: Page, what: string) {
  const r = await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze());
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), what).toEqual([]);
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  expect(OPERATOR_PASSWORD, "Set OPERATOR_PASSWORD").not.toBe("");
  await db.connect();
});
test.afterAll(async () => {
  if (orgId) await db.query(`DELETE FROM "Organization" WHERE id=$1`, [orgId]).catch((e) => console.error("cleanup org:", e.message));
  await db.query(`DELETE FROM "User" u WHERE email=$1 AND NOT EXISTS (SELECT 1 FROM "Membership" m WHERE m."userId"=u.id)`, [OWNER.email]).catch(() => undefined);
  await db.end();
});

test("the product has no way to create organizations, and the internal API needs the secret", async ({ page, request }) => {
  // No sign-up, no organizations admin.
  for (const path of ["/signup", "/signup/status/abc", "/admin/orgs"]) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect([302, 303, 307, 404], `${path}: ${r.status()}`).toContain(r.status());
    if (r.status() !== 404) expect(r.headers().location ?? "", path).toMatch(/\/login/);
  }
  await page.goto("/login");
  await expect(page.locator("body")).not.toContainText(/start an organization|sign up|create an organization/i);
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL((u) => u.pathname === "/");
  for (const path of ["/signup", "/admin/orgs"]) expect((await page.goto(path))?.status(), path).toBe(404);
  await page.goto("/admin");
  await expect(page.getByRole("navigation", { name: "Administration" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: /organization/i })).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/create (an )?organization|new organization/i);
  // The account menu offers switching (when you're in several), never creating.
  await page.getByRole("button", { name: /AJ Funk|Owner/ }).first().click();
  await expect(page.getByRole("menu")).not.toContainText(/create|new organization|start an organization/i);

  // The internal API: nothing without the right secret (a signed-in owner's cookie doesn't count either).
  expect((await page.request.get("/api/internal/orgs")).status()).toBe(404);
  expect((await request.get("/api/internal/orgs")).status()).toBe(404);
  expect((await request.get("/api/internal/orgs", { headers: { authorization: "Bearer wrong" } })).status()).toBe(404);
  expect((await request.get("/api/internal/orgs", { headers: { authorization: `Bearer ${"x".repeat(48)}` } })).status()).toBe(404);
  expect((await request.post("/api/internal/orgs", { data: { name: "Nope", ownerEmail: "nope@example.com" } })).status()).toBe(404);
  expect((await db.query(`SELECT 1 FROM "Organization" WHERE name='Nope'`)).rowCount).toBe(0);
});

test("an operator signs in, creates an organization, and its owner's setup link works", async ({ page, browser }) => {
  // Sign in (a wrong password first).
  await page.goto(`${OPERATOR_URL}/`);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await axe(page, "sign in");
  await shot(page, "operator-login");
  await page.fill("#password", "not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("That password isn't right.");
  await page.fill("#password", OPERATOR_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Organizations", level: 1 })).toBeVisible();
  await axe(page, "organizations");

  // Create one.
  await page.getByRole("link", { name: "New organization" }).first().click();
  await expect(page.getByRole("heading", { name: "New organization" })).toBeVisible();
  await axe(page, "new organization");
  await page.getByLabel("Organization name").fill(ORG);
  await page.getByLabel(/Sign-in name/).fill(SLUG);
  await page.getByRole("group", { name: "First owner" }).getByLabel("Name").fill(OWNER.name);
  await page.getByRole("group", { name: "First owner" }).getByLabel("Email").fill(OWNER.email);
  await shot(page, "operator-new");
  await page.getByRole("button", { name: "Create organization" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(ORG);
  await expect(page.getByRole("status")).toContainText(`Created ${ORG}.`);
  const link = await page.getByLabel(`Setup link for ${OWNER.email}`).inputValue();
  expect(link).toMatch(/\/reset\/[\w-]{30,}$/);
  orgId = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.getByRole("region", { name: "Owners" })).toContainText("Setup pending");
  await axe(page, "organization");
  await shot(page, "operator-org-created");
  // The link shows once.
  await page.reload();
  await expect(page.getByLabel(`Setup link for ${OWNER.email}`)).toHaveCount(0);

  // The same sign-in name again: Carmia's message, and the form keeps what was typed.
  await page.goto(`${OPERATOR_URL}/orgs/new`);
  await page.getByLabel("Organization name").fill("Another");
  await page.getByLabel(/Sign-in name/).fill(SLUG);
  await page.getByRole("group", { name: "First owner" }).getByLabel("Email").fill(`x-${stamp}@example.com`);
  await page.getByRole("button", { name: "Create organization" }).click();
  await expect(page.getByRole("alert")).toContainText("That name is taken.");
  await expect(page.getByLabel("Organization name")).toHaveValue("Another");

  // The list, and search.
  await page.goto(`${OPERATOR_URL}/?q=${encodeURIComponent(SLUG)}`);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody")).toContainText(ORG);
  await expect(page.locator("tbody")).toContainText(OWNER.email);
  await page.goto(`${OPERATOR_URL}/`);
  await shot(page, "operator-orgs");
  await page.goto(`${OPERATOR_URL}/?q=zzz-${stamp}`);
  await expect(page.getByText(`No organizations match`)).toBeVisible();

  // The owner chooses a password from the link in the studio and lands in their new organization.
  const owner = await (await browser.newContext()).newPage();
  await owner.goto(link);
  await expect(owner.getByRole("heading", { name: "Choose your password" })).toBeVisible();
  await axe(owner, "studio setup page");
  await owner.fill("#password", OWNER.password);
  await owner.fill("#confirm", OWNER.password);
  await owner.getByRole("button", { name: "Save password" }).click();
  await expect(owner.getByRole("status")).toContainText("Your password is saved.");
  await owner.fill("#email", OWNER.email);
  await owner.fill("#password", OWNER.password);
  await owner.click("button:has-text('Sign in')");
  await owner.waitForURL((u) => u.pathname === "/");
  await expect(owner.locator("aside, header").getByText(ORG).first()).toBeVisible();
  await owner.goto("/admin/members");
  await expect(owner.locator("main")).toContainText(OWNER.email);
  // The link worked once.
  await owner.goto(link);
  await expect(owner.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  // The org's audit log records who made it.
  await owner.goto("/admin/audit");
  await expect(owner.locator("main")).toContainText("Created the organization");
  await expect(owner.locator("main")).toContainText("Carmia service");

  // Setup is done: no more "Setup pending", and no resend.
  await page.goto(`${OPERATOR_URL}/orgs/${orgId}`);
  await expect(page.getByRole("region", { name: "Owners" })).not.toContainText("Setup pending");
  await expect(page.getByRole("button", { name: /Resend setup link/ })).toHaveCount(0);

  // Add a second owner, then resend their setup link (the first one stops working).
  const second = `second-${stamp}@example.com`;
  await page.getByLabel("Email", { exact: true }).fill(second);
  await page.getByRole("button", { name: "Add owner" }).click();
  await expect(page.getByRole("status")).toContainText(`${second} is an owner of ${ORG} now.`);
  const firstLink = await page.getByLabel(`Setup link for ${second}`).inputValue();
  await page.getByRole("button", { name: `Resend setup link to ${second}` }).click();
  await expect(page.getByRole("status")).toContainText("The previous one no longer works.");
  const secondLink = await page.getByLabel("New setup link").inputValue();
  expect(secondLink).not.toBe(firstLink);
  await owner.goto(firstLink);
  await expect(owner.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  await owner.goto(secondLink);
  await expect(owner.getByRole("heading", { name: "Choose your password" })).toBeVisible();

  // Suspend: the owner (in no other organization) is signed out and can't get back in.
  await page.getByLabel(/Reason/).fill("Test suspension");
  await page.getByRole("button", { name: "Suspend organization" }).click();
  await expect(page.getByRole("status")).toContainText(`${ORG} is suspended.`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Suspended");
  await expect(page.getByRole("region", { name: "Overview" })).toContainText("Test suspension");
  await axe(page, "suspended organization");
  await shot(page, "operator-org-suspended");
  await owner.goto("/");
  await expect(owner).toHaveURL(/\/login/);

  // Reactivate: they sign in again.
  await page.getByRole("button", { name: "Reactivate organization" }).click();
  await expect(page.getByRole("status")).toContainText(`${ORG} is active again.`);
  await owner.goto("/login");
  await owner.fill("#email", OWNER.email);
  await owner.fill("#password", OWNER.password);
  await owner.click("button:has-text('Sign in')");
  await owner.waitForURL((u) => u.pathname === "/");
  await owner.close();

  // Sign out.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto(`${OPERATOR_URL}/`);
  await expect(page).toHaveURL(/\/login$/);
});
