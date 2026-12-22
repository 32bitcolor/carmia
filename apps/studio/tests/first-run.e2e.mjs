// First-run setup on a FRESH install (no accounts yet): the setup link, the owner account, then /welcome's four
// steps (organization, email, team, get started), the home page's "Finish setting up" offer, and accessibility
// at desktop and phone widths. Invited people choose a password with their link and sign in.
//
//   SETUP_LINK=https://host/setup?token=… node tests/first-run.e2e.mjs [screenshots dir]
//
// It creates an owner (first-run@example.test) and two members on that server: use a throwaway install.
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const link = process.env.SETUP_LINK;
if (!link) throw new Error("Set SETUP_LINK to the installer's setup link (sudo carmia setup-link).");
const base = new URL(link).origin;
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const errors = [];
const check = (ok, msg, extra = "") => (ok ? console.log("✓", msg) : (errors.push(msg), console.log("✗", msg, extra)));
const owner = { name: "Riley Owner", email: "first-run@example.test", password: "first-run-password-42" };
const axe = async (page, what) => {
  await page.waitForTimeout(400); // let buttons finish fading between disabled and enabled
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  check(r.violations.length === 0, `axe: ${what}`, JSON.stringify(r.violations.map((v) => [v.id, v.nodes.map((n) => n.target.join(" "))])));
};
const shot = async (page, name) => shots && (await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }));

const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
const page = await ctx.newPage();

// The setup page without its token says how to get the link.
await page.goto(`${base}/setup`);
check(await page.getByText("sudo carmia setup-link").isVisible(), "setup without the token explains `carmia setup-link`");

// 0. The owner account.
await page.goto(link);
check(await page.getByRole("heading", { name: "Welcome to Carmia" }).isVisible(), "setup link opens the owner form");
await axe(page, "owner account form");
await page.getByLabel("Your name").fill(owner.name);
await page.getByLabel("Email").fill(owner.email);
await page.getByLabel("Password", { exact: true }).fill(owner.password);
await page.getByLabel("Confirm password").fill(owner.password);
await shot(page, "0-account");
await page.getByRole("button", { name: "Create account and continue" }).click();
await page.waitForURL(/\/welcome/);
check(await page.getByRole("heading", { name: /Welcome to Carmia, Riley/ }).isVisible(), "lands on /welcome, greeted by first name");

// 1. Organization.
await page.getByLabel("Organization name").fill("Acme Learning");
check((await page.getByLabel("Time zone").inputValue()).length > 0, "time zone prefilled from the browser");
await axe(page, "organization step");
await shot(page, "1-organization");
await page.getByRole("button", { name: "Continue" }).click();
await page.getByRole("heading", { name: "Email" }).waitFor();
check(await page.getByText("Acme Learning").first().isVisible(), "organization name shows in the header after saving");

// 2. Email (not set up on a fresh install).
const emailOn = await page.getByText("Email is set up").isVisible();
if (emailOn) {
  await page.getByRole("button", { name: /Send a test to/ }).click();
  check(await page.getByText(/Sent to|The mail server said/).isVisible(), "test email gives an answer");
} else {
  check(await page.getByText("sudo carmia set SMTP_URL", { exact: false }).isVisible(), "email step gives the commands to set it up");
}
await axe(page, "email step");
await shot(page, "2-email");
await page.getByRole("button", { name: /Continue/ }).click();

// 3. Team.
await page.getByRole("heading", { name: "Invite your team" }).waitFor();
await page.getByLabel("Name").first().fill("Alex Rivera");
await page.getByLabel("Email").first().fill("alex@example.test");
await page.getByLabel("Name").nth(1).fill("Sam Lee");
await page.getByLabel("Email").nth(1).fill("sam@example.test");
await page.getByLabel("Role").nth(1).selectOption("VIEWER");
await axe(page, "team step");
await shot(page, "3-team");
await page.getByRole("button", { name: emailOn ? "Send invites" : "Create invite links" }).click();
await page.getByText("alex@example.test").waitFor();
let alexLink = null;
if (!emailOn) {
  alexLink = await page.getByRole("textbox", { name: "Invite link for alex@example.test" }).inputValue();
  check(/\/reset\/[\w-]{20,}$/.test(alexLink), "invite link shown", alexLink);
  // Copy works on plain HTTP too (no Clipboard API there): the button falls back to execCommand.
  await page.getByRole("button", { name: "Copy invite link for alex@example.test" }).click();
  check(await page.getByRole("button", { name: "Copy invite link for alex@example.test" }).getByText("Copied").isVisible(), "copy button copies on this server", page.url());
}
await shot(page, "3-team-invited");
await page.getByRole("button", { name: "Continue" }).click();

// 4. Get started.
await page.getByRole("heading", { name: "You're ready" }).waitFor();
check((await page.locator("code", { hasText: "/mcp" }).textContent())?.startsWith(base), "AI step shows this server's MCP address");
await page.getByRole("button", { name: "Add the sample course" }).click();
await page.getByRole("button", { name: "Added: open it" }).waitFor();
await axe(page, "get started step");
await shot(page, "4-start");
await page.getByRole("button", { name: "Go to my courses" }).click();
await page.waitForURL(`${base}/`);
check(await page.getByText("Meetings that matter").first().isVisible(), "sample course is in the library");
check(!(await page.getByText("Finish setting up Carmia").isVisible()), "home page stops offering setup once finished");

// Phone width: the setup screen (revisited) fits.
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true, storageState: await ctx.storageState() });
const pp = await phone.newPage();
await pp.goto(`${base}/welcome?step=team`);
check((await pp.evaluate(() => document.documentElement.scrollWidth)) <= 390, "setup fits a phone");
await axe(pp, "team step at 390");
await shot(pp, "phone-team");
await phone.close();

// An invited person chooses a password with their link and signs in.
if (alexLink) {
  const guest = await browser.newContext({ ignoreHTTPSErrors: true });
  const gp = await guest.newPage();
  await gp.goto(alexLink);
  await gp.getByLabel("Password", { exact: true }).fill("alex-password-123456");
  await gp.getByLabel("Confirm password").fill("alex-password-123456");
  await gp.getByRole("button", { name: /password/i }).click();
  await gp.waitForURL((u) => !u.pathname.startsWith("/reset"), { timeout: 15_000 }).catch(() => {});
  if (gp.url().includes("/login")) {
    await gp.getByLabel("Email").fill("alex@example.test");
    await gp.getByLabel("Password").fill("alex-password-123456");
    await gp.getByRole("button", { name: /Sign in/ }).click();
  }
  await gp.waitForURL(`${base}/`, { timeout: 15_000 }).catch(() => {});
  check(gp.url() === `${base}/`, "invited member signs in with their own password", gp.url());
  await gp.goto(`${base}/welcome`);
  check(!gp.url().includes("/welcome"), "a non-owner can't open setup");
  await guest.close();
}

await browser.close();
console.log(errors.length ? `\n${errors.length} failed` : "\nall passed");
process.exit(errors.length ? 1 : 0);
