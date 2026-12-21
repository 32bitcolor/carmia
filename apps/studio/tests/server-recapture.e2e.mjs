// Server recapture, phase 1 (app connections and live sign-in), end to end against a hosted studio with
// E2E_FIXTURES=1 (it serves a stand-in admin portal at /e2e/portal: email, password and six-box code on separate
// pages) and server recapture turned on for the organization.
//   Add an app → the live view opens → "I'm signed in" too early is refused → sign in by keyboard and mouse through
//   the streamed view → Signed in → Check now → the portal signs everyone out → Check now finds it signed out →
//   a "Reconnect" notification → sign in again from it → delete the connection.
// Usage: STUDIO_URL=… STUDIO_EMAIL=… STUDIO_PASSWORD=… node tests/server-recapture.e2e.mjs [screenshot dir]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = (process.env.STUDIO_URL ?? "http://localhost:3100").replace(/\/$/, "");
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
let failures = 0;
const check = (ok, msg) => { console.log(`  ${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/server-recapture-${name}.png` });
const portal = `${base}/e2e/portal`;
const NAME = `E2E fixture portal ${Date.now().toString(36)}`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => {
  // Cloudflare's Email Address Obfuscation rewrites emails in served HTML ("[email protected]"), which makes React's
  // hydration fail (#418) on pages listing emails, such as Notifications. Not this feature's; logged, not failed.
  if (/Minified React error #418/.test(e.message) && /\/notifications/.test(page.url())) return console.log("  (note) hydration mismatch on Notifications: Cloudflare email obfuscation");
  pageErrors.push(`${page.url().replace(base, "")}: ${e.message}`);
});
let connectionUrl = "";
// After an action in the view: wait for the picture to change, then to stay the same for a moment (page loaded).
const IMG = "section[aria-label^='Sign in to'] img";
async function settled(prev) {
  await page.waitForFunction(([sel, p]) => document.querySelector(sel)?.src !== p, [IMG, prev], { timeout: 20_000 }).catch(() => {});
  let last = "", same = 0;
  for (let i = 0; i < 40 && same < 3; i++) {
    const src = await page.locator(IMG).getAttribute("src").catch(() => "");
    same = src === last ? same + 1 : 0;
    last = src;
    await page.waitForTimeout(250);
  }
}
const src = () => page.locator(IMG).getAttribute("src");

try {
  const fx = await fetch(`${portal}/__signout-all`);
  if (!fx.ok) throw new Error(`The stand-in portal isn't served (${fx.status}): set E2E_FIXTURES=1 on this server.`);

  // Where the portal's Continue button sits at the connection's size (1280×800), measured in a separate page.
  const m = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await m.goto(`${portal}/login`);
  const b = await m.locator("button").boundingBox();
  const cont = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await m.context().close();

  await page.goto(base + "/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button:has-text('Sign in')");
  await page.waitForURL(base + "/");

  await page.goto(base + "/captures");
  let link = page.getByRole("link", { name: "App connections" });
  if (!(await link.count())) {
    // An owner turns it on (Admin → Settings → Server recapture); an editor can't.
    await page.goto(base + "/admin/settings");
    const toggle = page.getByLabel("Turn on server recapture");
    if (!(await toggle.count())) throw new Error("Server recapture is off for this organization and this account can't turn it on (Admin → Settings).");
    await toggle.check();
    await toggle.locator("xpath=ancestor::form").getByRole("button", { name: /^Save/ }).click();
    await page.waitForTimeout(1000);
    check(true, "an owner turns server recapture on in Admin → Settings");
    await page.goto(base + "/captures");
    link = page.getByRole("link", { name: "App connections" });
  }
  check(true, "Captures links to App connections");
  await link.click();
  await page.waitForURL(/\/captures\/connections$/);

  // Add the app: straight into the live view.
  await page.fill("#c-new-name", NAME);
  await page.fill("#c-new-url", `${portal}/app`);
  await page.click("button:has-text('Add and sign in')");
  await page.waitForURL(/\/captures\/connections\/[^/?]+\?connect=1/);
  connectionUrl = page.url().split("?")[0];
  const view = page.getByRole("application");
  const img = view.locator("img");
  await img.waitFor({ timeout: 30_000 });
  const addr = page.locator("section[aria-label^='Sign in to'] p.font-mono");
  await page.waitForFunction(() => /\/e2e\/portal\/login/.test(document.querySelector("section[aria-label^='Sign in to'] p.font-mono")?.textContent ?? ""), null, { timeout: 30_000 });
  check(true, `the live view streams the app's sign-in page (${(await addr.textContent()).replace(base, "")})`);
  await shot(page, "1-live-sign-in");

  // Too early: still a sign-in page.
  await page.click("button:has-text(\"I'm signed in\")");
  await page.getByText("This still looks like a sign-in page").waitFor({ timeout: 30_000 });
  check(true, "“I'm signed in” on a sign-in page says so and keeps the view open");

  // Email by keyboard (the field has focus), Continue by mouse through the view.
  await view.focus();
  await page.keyboard.type("fixture@carmia.test", { delay: 15 });
  await page.waitForTimeout(400);
  const r = await img.boundingBox();
  let before = await src();
  await page.mouse.click(r.x + (cont.x * r.width) / 1280, r.y + (cont.y * r.height) / 800);
  await settled(before);
  // Password: type, Enter. Code: six boxes, focus moves on by itself; Enter.
  await view.focus();
  await page.keyboard.type("fixture-password", { delay: 15 });
  before = await src();
  await page.keyboard.press("Enter");
  await settled(before);
  await view.focus();
  await page.keyboard.type("246810", { delay: 40 });
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => /\/e2e\/portal\/app/.test(document.querySelector("section[aria-label^='Sign in to'] p.font-mono")?.textContent ?? ""), null, { timeout: 30_000 });
  check(true, "signed in through the streamed view (email, mouse click, password, six-box code)");
  await shot(page, "2-signed-in-live");

  await page.click("button:has-text(\"I'm signed in\")");
  await page.waitForURL(/\?saved=1/, { timeout: 60_000 });
  await page.getByRole("heading", { name: "Signed in", exact: true }).waitFor();
  check(await page.getByText("Signed in and saved.").isVisible(), "the session is saved: Signed in");
  await shot(page, "3-saved");

  await page.click("button:has-text('Check now')");
  await page.getByText("Still signed in.").waitFor({ timeout: 60_000 });
  check(true, "Check now: still signed in");

  // The app signs everyone out: the check finds it, and a Reconnect notice goes out.
  await fetch(`${portal}/__signout-all`);
  await page.click("button:has-text('Check now')");
  await page.getByText(/Signed out: the app showed a sign-in page/).waitFor({ timeout: 60_000 });
  check(true, "Check now after the app signed out: Signed out");
  await page.goto(connectionUrl);
  check(await page.getByRole("heading", { name: "Signed out", exact: true }).isVisible(), "the connection shows Signed out");
  await page.goto(base + "/notifications");
  const notice = page.getByRole("link", { name: new RegExp(`Reconnect to ${NAME}`) }).first();
  await notice.waitFor({ timeout: 15_000 }).catch(() => {});
  check(await notice.isVisible(), "a “Reconnect to …” notification arrived");
  await shot(page, "4-notification");

  // Reconnect from the notice: the live view opens at once.
  if (await notice.isVisible()) await notice.click();
  else await page.goto(`${connectionUrl}?connect=1`);
  await page.waitForURL(/\?connect=1/);
  await page.getByRole("application").locator("img").waitFor({ timeout: 30_000 });
  await page.waitForFunction(() => /\/e2e\/portal\/login/.test(document.querySelector("section[aria-label^='Sign in to'] p.font-mono")?.textContent ?? ""), null, { timeout: 30_000 });
  await page.getByRole("application").focus();
  await settled("");
  for (const text of ["fixture@carmia.test", "fixture-password", "246810"]) {
    await page.keyboard.type(text, { delay: 15 });
    const prev = await src();
    await page.keyboard.press("Enter");
    await settled(prev);
  }
  await page.waitForFunction(() => /\/e2e\/portal\/app/.test(document.querySelector("section[aria-label^='Sign in to'] p.font-mono")?.textContent ?? ""), null, { timeout: 30_000 });
  await page.click("button:has-text(\"I'm signed in\")");
  await page.waitForURL(/\?saved=1/, { timeout: 60_000 });
  check(await page.getByRole("heading", { name: "Signed in", exact: true }).isVisible(), "reconnected from the notification");

  await page.click("button:has-text('Delete connection and its session')");
  await page.waitForURL(/\/captures\/connections$/);
  check(!(await page.locator("main").getByRole("link", { name: NAME }).count()), "deleting the connection removes it");
  connectionUrl = "";
  check(pageErrors.length === 0, `no page errors${pageErrors.length ? `: ${pageErrors.join(" | ")}` : ""}`);
} catch (e) {
  check(false, String(e?.message ?? e).split("\n")[0]);
  await shot(page, "failure");
} finally {
  // Leave nothing behind.
  if (connectionUrl) {
    await page.goto(connectionUrl).catch(() => {});
    await page.click("button:has-text('Delete connection and its session')", { timeout: 5000 }).catch(() => {});
  }
  await browser.close();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nserver recapture e2e passed");
process.exit(failures ? 1 : 0);
