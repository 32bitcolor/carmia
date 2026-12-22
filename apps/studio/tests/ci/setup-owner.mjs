// Creates the owner account the end-to-end tests sign in as (owner@courseforge.local), through /setup as a person
// would. Does nothing if the server already has an owner. Usage: node tests/ci/setup-owner.mjs
import { chromium } from "@playwright/test";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(base + "/setup");
  if (!new URL(page.url()).pathname.startsWith("/setup")) {
    console.log("owner already set up");
  } else {
    await page.fill("#name", "Dana Owner");
    await page.fill("#email", "owner@courseforge.local");
    await page.fill("#password", "dev-password-123");
    if (await page.locator("#confirm").count()) await page.fill("#confirm", "dev-password-123");
    await page.click("button:has-text('Create account')");
    await page.waitForURL((u) => !u.pathname.startsWith("/setup"), { timeout: 30_000 });
    console.log("owner created: owner@courseforge.local");
  }
} finally {
  await browser.close();
}
