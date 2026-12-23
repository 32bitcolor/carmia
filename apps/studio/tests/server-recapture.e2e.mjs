// Server recapture, phase 1 (app connections and live sign-in), end to end against a hosted studio with
// E2E_FIXTURES=1 (it serves a stand-in admin portal at /e2e/portal: email, password and six-box code on separate
// pages) and server recapture turned on for the organization.
//   Add an app → the live view opens → "I'm signed in" too early is refused → sign in by keyboard and mouse through
//   the streamed view → Signed in → Check now → the portal signs everyone out → Check now finds it signed out →
//   a "Reconnect" notification → sign in again from it.
// Phase 2: two real captures of the portal (Carmia Capture's serializer) in a collection using the app; one edited;
//   the app changes; a run recaptures them all in the background → they wait in review, the edit carried over onto the
//   new wording; menus and dialogs are reached by the recorded clicks, never through Delete; run again, nothing changed;
//   recapture_from_server (MCP) and keep_recapture; a signed-out app stops a recapture with Reconnect → clean up.
// Usage: STUDIO_URL=… STUDIO_EMAIL=… STUDIO_PASSWORD=… node tests/server-recapture.e2e.mjs [screenshot dir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType, cutOff } from "./browser.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";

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

const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => {
  if (cutOff(e)) return;
  // Cloudflare's Email Address Obfuscation rewrites emails in served HTML ("[email protected]"), which makes React's
  // hydration fail (#418) on pages listing emails, such as Notifications. Not this feature's; logged, not failed.
  if (/Minified React error #418/.test(e.message) && /\/notifications/.test(page.url())) return console.log("  (note) hydration mismatch on Notifications: Cloudflare email obfuscation");
  pageErrors.push(`${page.url().replace(base, "")}: ${e.message}`);
});
let connectionUrl = "";
let collectionId = "";
let tokenName = "";
let mcp = null;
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
  await page.getByText("Still signed in.", { exact: true }).waitFor({ timeout: 60_000 });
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

  /* ------------------------------------------------------------ phase 2: recapture from the server */
  await fetch(`${portal}/__version?set=1`);
  // Real captures of two portal screens, taken with Carmia Capture's own serializer (as the extension would).
  execFileSync(process.execPath, ["build.mjs", "--server"], { cwd: new URL("../../capture-extension/", import.meta.url).pathname, stdio: "ignore" });
  const capJs = readFileSync(new URL("../../renderer/capture-page.js", import.meta.url), "utf8");
  const appCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const app = await appCtx.newPage();
  await app.goto(`${portal}/login`);
  for (const [sel, v] of [["input[name=email]", "fixture@carmia.test"], ["input[name=password]", "fixture-password"]]) {
    await app.fill(sel, v);
    await app.click("button");
  }
  await app.locator("#digits input").first().waitFor();
  await app.keyboard.type("246810");
  await app.click("button");
  await app.waitForURL(/\/e2e\/portal\/app/);
  const made = await (await page.request.post(`${base}/api/captures/collections`, { data: { name: `Server recapture e2e ${Date.now().toString(36)}`, appUrl: `${portal}/app`, viewport: { width: 1280, height: 800 } } })).json();
  collectionId = made.id;
  const screens = [];
  /** Capture the page as it is; `next`: what's clicked right after (captured just before the click, as the extension does). */
  const take = async (name, next) => {
    await app.evaluate(capJs);
    const raw = await app.evaluate(async (next) => {
      const api = globalThis[Symbol.for("carmia.serverCapture")];
      const r = await api.capture();
      const doc = new DOMParser().parseFromString(r.html, "text/html");
      const hit = next && [...doc.querySelectorAll("[data-cf]")].find((el) => (el.matches("button, [role=menuitem]") && el.textContent.trim() === next));
      return { ...r, html: api.finish(r.html, {}).html, cf: hit?.getAttribute("data-cf") ?? null };
    }, next ?? null);
    const up = await page.request.post(`${base}/api/captures/collections/${collectionId}/captures`, {
      data: { format: "cf-capture/1", url: raw.url, title: name ?? raw.title, viewport: raw.viewport, html: raw.html, scroll: raw.scroll, click: raw.cf ? { cf: raw.cf, x: 5, y: 5 } : null, assets: [], capturedAt: new Date().toISOString(), extension: "e2e" },
    });
    screens.push({ id: (await up.json()).id, h1: /<h1 data-cf="(\d+)"/.exec(raw.html)?.[1] });
    if (next) await app.locator("button, [role=menuitem]").filter({ hasText: new RegExp(`^${next}$`) }).first().click();
  };
  for (const path of ["users", "devices"]) {
    await app.goto(`${portal}/app/${path}`);
    await take();
  }
  // Two walks by clicking: to a person's details, and to what comes after Delete.
  await app.goto(`${portal}/app/users`);
  await take("The list", "Actions");
  await take("The menu", "View details");
  await take("The details");
  await app.goto(`${portal}/app/devices`);
  await take("Devices again");
  await app.goto(`${portal}/app/users`);
  await take("The list again", "Actions");
  await take("The menu again", "Delete");
  await take("After deleting");
  await appCtx.close();
  check(screens.every((x) => x.id && x.h1), "nine portal screens captured into a collection, some reached by clicking");

  // MCP, for edits and the recapture tools.
  tokenName = `Server recapture e2e ${Date.now().toString(36)}`;
  await page.goto(base + "/settings/connections");
  await page.fill("#t-name", tokenName);
  await page.click("button:has-text('Create token')");
  const token = await page.locator('[role="status"] code').first().textContent();
  mcp = new Client({ name: "server-recapture-e2e", version: "1.0.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name, args) => {
    const r = await mcp.callTool({ name, arguments: args });
    const text = r.content.find((c) => c.type === "text")?.text ?? "";
    if (r.isError) throw new Error(`${name}: ${text}`);
    try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
  };
  const edited = await call("apply_capture_edits", { capture_id: screens[0].id, ops: [{ op: "TEXT", id: screens[0].h1, text: "Users (edited)" }] });
  check(edited.version === 2, "screen 1 edited (version 2)");

  // The collection uses the app; the app changes; recapture every screen from the server.
  await page.goto(`${base}/captures/${collectionId}`);
  await page.locator('select[name="connection"]').selectOption({ label: NAME });
  await page.getByRole("button", { name: "Save app" }).click();
  await page.waitForLoadState("networkidle");
  await fetch(`${portal}/__version?set=2`);
  const deletes = async () => Number(await (await fetch(`${portal}/__deleted`)).text());
  const deletedBefore = await deletes(); // the capturing above did it once, for real
  const run = async () => {
    await page.goto(`${base}/captures/${collectionId}`);
    await page.getByRole("button", { name: "Recapture all 9 from server" }).click();
    await page.waitForURL(/\/runs\//, { timeout: 30_000 });
    return page.url();
  };
  const runUrl = await run();
  await page.getByText(/You can leave this page/).waitFor({ timeout: 20_000 });
  await page.goto(`${base}/captures`); // it carries on by itself
  await page.waitForTimeout(3000);
  await page.goto(runUrl);
  await page.getByRole("heading", { name: "8 screens changed" }).waitFor({ timeout: 300_000 });
  check(true, "a run recaptures the collection in the background, and says what changed");
  await shot(page, "5-run");
  const row = (name) => page.getByRole("list", { name: "Screens" }).getByRole("listitem").filter({ has: page.getByRole("link", { name, exact: true }) });
  const html = async (i) => (await page.request.get(`${base}/api/captures/${screens[i].id}/render?recapture=1`)).text();
  check(/role="menuitem"[^>]*>View details/.test(await html(3)), "the open menu is recaptured open");
  const details = await html(4);
  check(/<h2[^>]*>Ada Lovelace/.test(details) && details.includes("Mathematician") && details.includes("new console"), "so is the dialog behind it, in the changed app");
  const stop = row("After deleting");
  check(/Not recaptured/.test(await stop.innerText()) && /“Delete” looks like it changes something/.test(await stop.innerText()), "the screen behind Delete isn't: it says why");
  await stop.getByText("See where it stopped").click();
  check(await stop.getByRole("img").evaluate(async (i) => (await i.decode().catch(() => {}), i.naturalWidth > 300)), "with a picture of where it stopped");
  check(await stop.getByRole("link", { name: /in Chrome/ }).isVisible(), "and a way to do it in Chrome");
  check((await deletes()) === deletedBefore, "and the app was never asked to delete anyone");
  {
    const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
    check(!v.length, `the report has no axe violations${v.length ? ` (${v.map((x) => `${x.id}: ${x.nodes[0].target.join(" ")}`).join("; ")})` : ""}`);
  }
  await page.setViewportSize({ width: 390, height: 800 });
  check((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390, "and fits a phone");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/notifications");
  check((await page.locator("main").textContent()).includes("8 screens changed in"), "a notification says so");
  await page.goto(`${base}/captures/${collectionId}`);
  const after = await (await page.request.get(`${base}/api/captures/${screens[0].id}/render?recapture=1`)).text();
  check(after.includes("Welcome back to the new console."), "the recapture shows the app's new wording");
  check(after.includes("Users (edited)"), "the edit carried over onto the recaptured screen");
  const waiting = await call("get_recapture", { capture_id: screens[0].id });
  check(waiting.waiting === true && waiting.edits?.carried === 1, `it waits in review with 1 edit carried (${JSON.stringify(waiting.edits ?? {}).slice(0, 80)})`);
  await page.getByRole("link", { name: "Review recaptures" }).first().click();
  await page.waitForURL(/\/recapture$/);
  await shot(page, "6-review");
  check((await page.locator("main").textContent()).includes("Users"), "Review recaptures lists them");

  // Keep them all; then nothing has changed, and a second run says so without asking for a review.
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /Keep all/ }).click();
  await page.waitForFunction(() => !/Keep all/.test(document.querySelector("main")?.textContent ?? ""), null, { timeout: 60_000 });
  await page.waitForLoadState("networkidle"); // the list refreshes once they are kept: WebKit counts that as a visit in progress
  await run();
  await page.getByRole("heading", { name: "Nothing changed in the 8 screens Carmia could reach" }).waitFor({ timeout: 300_000 });
  check(true, "run again, the screens that haven't changed are left alone");
  await page.goto(`${base}/captures/${collectionId}`);
  await page.getByLabel("Do this by itself").selectOption("weekly");
  await page.getByRole("button", { name: "Save schedule" }).click();
  await page.waitForLoadState("networkidle");
  check((await page.getByLabel("Do this by itself").inputValue()) === "weekly", "the collection can be recaptured every week by itself");

  // MCP: recapture one screen, keep it.
  const viaMcp = await call("recapture_from_server", { capture_id: screens[1].id });
  check(viaMcp.waiting === true && /\/recapture$/.test(viaMcp.compare_url), "recapture_from_server (MCP) recaptures a screen");
  const kept = await call("keep_recapture", { capture_id: screens[1].id });
  check(kept.version >= 2, `keep_recapture makes it the next version (${kept.version})`);

  // The app signs Carmia out: a recapture stops and offers Reconnect.
  await fetch(`${portal}/__signout-all`);
  await page.goto(`${base}/captures/${collectionId}/${screens[0].id}`);
  await page.getByRole("button", { name: "From server" }).click();
  await page.getByText(/signed Carmia out, so recapturing stopped/).waitFor({ timeout: 120_000 });
  check(await page.getByRole("link", { name: "Reconnect" }).isVisible(), "a signed-out app stops the recapture and offers Reconnect");
  await shot(page, "7-signed-out");

  /* ------------------------------------------------------------ saved sign-in (username, password, authenticator) */
  const TOTP_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"; // the stand-in portal's public test secret
  await page.goto(connectionUrl);
  if (!(await page.getByRole("heading", { name: /Saved sign-in/ }).count())) {
    await page.goto(base + "/admin/settings");
    const allow = page.getByLabel("Allow saved sign-ins for app connections");
    if (await allow.count()) {
      await allow.check();
      await allow.locator("xpath=ancestor::form").getByRole("button", { name: /^Save/ }).click();
      await page.waitForTimeout(1000);
      check(true, "an owner allows saved sign-ins in Admin → Settings");
    }
    await page.goto(connectionUrl);
  }
  if (!(await page.getByRole("heading", { name: /Saved sign-in/ }).count())) {
    console.log("  (skipped saved sign-in: not allowed for this organization and this account can't allow it)");
  } else {
    const form = page.locator("form").filter({ has: page.locator('input[name="totp"]') });
    // A wrong password: the check tries it, says so, and stays signed out.
    await form.locator('input[name="username"]').fill("fixture@carmia.test");
    await form.locator('input[name="password"]').fill("not-the-password");
    await form.locator('input[name="totp"]').fill(`otpauth://totp/Fixture:fixture@carmia.test?secret=${TOTP_SECRET}&issuer=Fixture`);
    await form.getByRole("button", { name: "Save sign-in" }).click();
    await page.getByText("Saved. Use Check now to try it.").waitFor();
    check(true, "a sign-in is saved (username, password, authenticator link)");
    await page.getByRole("button", { name: "Check now" }).click();
    await page.getByText(/^Signed out, and the saved sign-in didn.t work/).waitFor({ timeout: 120_000 });
    await page.reload();
    check((await page.locator("main").textContent()).includes("The saved sign-in didn't work"), "a wrong saved password: the check says the saved sign-in didn't work");

    // The right password (username and secret kept): Check now signs in by itself.
    await form.locator('input[name="password"]').fill("fixture-password");
    await form.getByRole("button", { name: "Replace saved sign-in" }).click();
    await page.getByText("Saved. Use Check now to try it.").waitFor();
    await page.getByRole("button", { name: "Check now" }).click();
    await page.getByText("Signed in with the saved sign-in.", { exact: true }).waitFor({ timeout: 120_000 });
    await page.reload();
    const text = await page.locator("main").textContent();
    check(text.includes("by Carmia, with the saved sign-in"), "Check now signs in by itself with the saved sign-in (password + authenticator code)");
    const html = await page.content();
    check(!html.includes("fixture-password") && !html.includes(TOTP_SECRET) && !html.includes("not-the-password"), "the page never shows the saved password or secret");
    await shot(page, "8-saved-sign-in");

    // The live view opens signed in: with the session, and after the app signs out, with the saved sign-in.
    const where = () => page.locator("section[aria-label^='Sign in to'] p.font-mono").textContent();
    const openView = async (said) => {
      await page.getByRole("button", { name: `Open ${NAME}` }).click();
      await page.getByText(said).waitFor({ timeout: 120_000 });
      await page.getByRole("application").locator("img").waitFor({ timeout: 30_000 });
      return /\/e2e\/portal\/app/.test(await where());
    };
    check(await openView("Signed in. This is the app as Carmia sees it"), "the live view opens signed in, on the app");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await fetch(`${portal}/__signout-all`);
    check(await openView("Signed in with the saved sign-in. This is"), "after the app signs out, the live view signs in with the saved sign-in and opens on the app");
    await shot(page, "9-live-signed-in");

    // New screens: from the live view (after going to another page in it), then by address over MCP.
    const vb = await page.getByRole("application").locator("img").boundingBox();
    const users = await (async () => {
      const m2 = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
      await m2.goto(`${portal}/login`);
      for (const [sel, v] of [["input[name=email]", "fixture@carmia.test"], ["input[name=password]", "fixture-password"]]) {
        await m2.fill(sel, v);
        await m2.click("button");
      }
      await m2.locator("#digits input").first().waitFor();
      await m2.keyboard.type("246810");
      await m2.click("button");
      await m2.waitForURL(/portal\/app/);
      const box = await m2.getByRole("link", { name: "Users" }).boundingBox();
      await m2.context().close();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    })();
    await page.mouse.click(vb.x + (users.x * vb.width) / 1280, vb.y + (users.y * vb.height) / 800);
    await page.waitForFunction(() => /portal\/app\/users/.test(document.querySelector("section[aria-label^='Sign in to'] p.font-mono")?.textContent ?? ""), null, { timeout: 20_000 });
    await page.getByLabel("Save to").selectOption(collectionId);
    await page.getByLabel(/^Screen name/).fill("Users from the live view");
    await page.getByRole("button", { name: "Capture this screen" }).click();
    const got = page.getByRole("link", { name: "Users from the live view" });
    await got.waitFor({ timeout: 90_000 });
    const liveCap = (await got.getAttribute("href")).split("/").pop();
    const liveHtml = await (await page.request.get(`${base}/api/captures/${liveCap}/render`)).text();
    check(/<h1[^>]*>Users/.test(liveHtml), "Capture this screen saves the page the live view shows as a new screen");
    await shot(page, "9b-captured");
    const apps = await call("list_app_connections", {});
    const mine = apps.find((a) => a.name === NAME);
    check(mine?.state === "signed in" && mine.can_capture === true && mine.signs_in_by_itself === true, "list_app_connections (MCP) lists the app, signed in");
    await fetch(`${portal}/__signout-all`);
    const newColName = `Server capture e2e ${Date.now().toString(36)}`;
    const newCol = await call("create_capture_collection", { name: newColName });
    const byAddress = await call("capture_from_server", { app_connection_id: mine.id, collection_id: newCol.id, url: `${portal}/app/devices`, name: "Devices by address" });
    const addrHtml = await (await page.request.get(`${base}/api/captures/${byAddress.id}/render`)).text();
    check(/<h1[^>]*>Devices/.test(addrHtml), "capture_from_server (MCP) captures a new screen by address, signing in by itself first");
    const outside = await mcp.callTool({ name: "capture_from_server", arguments: { app_connection_id: mine.id, collection_id: newCol.id, url: "https://example.com/" } });
    check(outside.isError === true, "…and refuses an address off the app's sites");
    await call("delete_capture_collection", { collection_id: newCol.id, confirm_name: newColName });
    await page.getByRole("button", { name: "Save and close" }).click();
    await page.waitForURL(/\?saved=1/, { timeout: 60_000 });

    // On a phone: tap a field, bring up the keyboard, type (another account, so from a clean sign-in page).
    const phoneCtx = await browser.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const phone = await phoneCtx.newPage();
    await phone.goto(connectionUrl);
    await phone.getByRole("button", { name: `Open ${NAME}` }).tap();
    await phone.getByRole("button", { name: "Use a different account" }).tap({ timeout: 120_000 });
    const paddr = phone.locator("section[aria-label^='Sign in to'] p.font-mono");
    await phone.waitForFunction(() => /\/e2e\/portal\/login/.test(document.querySelector("section[aria-label^='Sign in to'] p.font-mono")?.textContent ?? ""), null, { timeout: 60_000 });
    check(true, "Use a different account starts from a clean sign-in page");
    await phone.getByRole("button", { name: "Keyboard" }).tap();
    const pic = () => phone.locator(IMG).getAttribute("src");
    for (const text of ["fixture@carmia.testx", "fixture-password", "246810"]) {
      await phone.keyboard.type(text, { delay: 30 });
      if (text.endsWith("x")) await phone.keyboard.press("Backspace");
      await phone.waitForTimeout(800);
      const was = await pic();
      await phone.keyboard.press("Enter");
      await phone.waitForFunction(([sel, p]) => document.querySelector(sel)?.src !== p, [IMG, was], { timeout: 20_000 }).catch(() => {});
      await phone.waitForTimeout(2000);
    }
    await phone.waitForFunction(() => /\/e2e\/portal\/app/.test(document.querySelector("section[aria-label^='Sign in to'] p.font-mono")?.textContent ?? ""), null, { timeout: 30_000 }).catch(() => {});
    check(/\/e2e\/portal\/app/.test(await paddr.textContent()), "signed in from a phone with its keyboard");
    check((await phone.evaluate(() => document.documentElement.scrollWidth)) <= 390, "the live view fits a phone");
    await shot(phone, "10-phone");
    await phone.getByRole("button", { name: "Cancel" }).tap();
    await phoneCtx.close();

    // Signed out again: a recapture signs in by itself and carries on.
    await fetch(`${portal}/__signout-all`);
    await page.goto(`${base}/captures/${collectionId}/${screens[0].id}`);
    await page.getByRole("button", { name: "From server" }).click();
    await page.getByText(/1 of 1 recaptured|Recaptured/).first().waitFor({ timeout: 180_000 });
    check(true, "after the app signs out, a recapture signs in by itself and carries on");

    await page.goto(connectionUrl);
    await page.getByRole("button", { name: "Remove saved sign-in" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove sign-in" }).click();
    await page.getByRole("button", { name: "Save sign-in" }).waitFor();
    check(!(await page.getByText("A sign-in is saved").count()), "Remove saved sign-in deletes it");

    // Pointing the connection at other sites deletes the saved sign-in: it can't be typed anywhere it wasn't saved for.
    await form.locator('input[name="username"]').fill("fixture@carmia.test");
    await form.locator('input[name="password"]').fill("fixture-password");
    await form.getByRole("button", { name: "Save sign-in" }).click();
    await page.getByText("A sign-in is saved").waitFor();
    const settings = page.locator("form").filter({ has: page.locator('input[name="startUrl"]') });
    const sites = settings.locator('input[name="allowedHosts"]');
    if (!(await sites.isVisible())) await settings.locator("summary").click();
    await sites.fill("example.com");
    await settings.getByRole("button", { name: /^Save/ }).click();
    await page.getByText("A sign-in is saved").waitFor({ state: "detached", timeout: 20_000 });
    await page.reload();
    check(!(await page.getByText("A sign-in is saved").count()), "changing the connection's sites deletes the saved sign-in");
  }

  await page.goto(connectionUrl);
  await page.click("button:has-text('Delete connection and its session')");
  await page.getByRole("dialog").getByRole("button", { name: "Delete connection", exact: true }).click();
  await page.waitForURL(/\/captures\/connections$/);
  check(!(await page.locator("main").getByRole("link", { name: NAME }).count()), "deleting the connection removes it");
  connectionUrl = "";
  check(pageErrors.length === 0, `no page errors${pageErrors.length ? `: ${pageErrors.join(" | ")}` : ""}`);
} catch (e) {
  check(false, String(e?.message ?? e).split("\n")[0]);
  await shot(page, "failure");
} finally {
  // Leave nothing behind.
  await fetch(`${portal}/__version?set=1`).catch(() => {});
  if (collectionId) {
    await page.goto(`${base}/captures/${collectionId}`).catch(() => {});
    await page.getByRole("button", { name: "Delete collection" }).click({ timeout: 5000 }).then(() => page.getByRole("dialog").getByRole("button", { name: "Delete collection" }).click({ timeout: 5000 })).catch(() => console.log("  (couldn't delete the test collection)"));
  }
  if (tokenName) {
    await page.goto(base + "/settings/connections").catch(() => {});
    await page.locator("li, tr").filter({ hasText: tokenName }).first().getByRole("button", { name: /Revoke/ }).click({ timeout: 5000 }).then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click()).catch(() => {});
  }
  await mcp?.close().catch(() => {});
  if (connectionUrl) {
    await page.goto(connectionUrl).catch(() => {});
    await page.click("button:has-text('Delete connection and its session')", { timeout: 5000 }).then(() => page.getByRole("dialog").getByRole("button", { name: "Delete connection", exact: true }).click()).catch(() => {});
  }
  await browser.close();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nserver recapture e2e passed");
process.exit(failures ? 1 : 0);
