// Carmia Capture end to end: the built extension (apps/capture-extension/dist) loaded in headless Chromium,
// connected with a personal token, captures the fixture app (click to capture, across a page load) into
// the studio; then the captures are checked through the API and looked at in the studio. Then the capture
// session (0.4): resize to match the collection, pause and resume, Shift+click, the capture list (step text,
// delete), Finish, screenshot modes, the cancel dialog,
// the domain blocklist, and asking for site access.
// The extension asks for sites when it needs them; Chrome's permission prompt can't be accepted headless, so the
// test loads copies of it with the access a person would have granted ("all sites", or just Carmia's).
// Needs the studio on :3100 (STUDIO_URL) with the owner account, and `pnpm --filter @carmia/capture-extension build`.
// Usage: node tests/web-capture.e2e.mjs [screenshot dir]
import { chromium } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { cpSync, mkdtempSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const EXT = new URL("../../capture-extension/dist/", import.meta.url).pathname;
const FIX = new URL("../../capture-extension/test/fixture/", import.meta.url).pathname;
const MIME = { ".html": "text/html", ".css": "text/css", ".png": "image/png", ".ttf": "font/ttf" };
const errors = [];
const check = (ok, msg, extra = "") => (ok ? console.log("✓", msg) : (errors.push(msg), console.log("✗", msg, extra)));

const listen = (handler, host) => new Promise((res) => { const s = createServer(handler); s.listen(0, host, () => res([s, s.address().port])); });
const [xo, B] = await listen((req, res) => {
  try { res.writeHead(200, { "content-type": MIME[extname(req.url)] ?? "application/octet-stream", "access-control-allow-origin": "*" }).end(readFileSync(join(FIX, "xo", new URL(req.url, "http://x").pathname))); } catch { res.writeHead(404).end(); }
}, "localhost");
const appHandler = (req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  const file = p === "/" ? "index.html" : p === "/devices" ? "index.html" : p.slice(1);
  try {
    let body = readFileSync(join(FIX, file));
    if (file.endsWith(".html")) body = body.toString().replaceAll("__XO__", String(B)).replace("<title>Capture fixture</title>", `<title>${p === "/devices" ? "Devices" : "Capture fixture"}</title>`);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
};
const [app, A] = await listen(appHandler, "127.0.0.1");
// A site the extension hasn't been given access to (127.0.0.2 is loopback too).
const [app2, A2] = await listen(appHandler, "127.0.0.2");

/** A copy of the built extension with the site access a person would have granted. */
const extWith = (hosts) => {
  const dir = mkdtempSync(join(tmpdir(), "cf-ext-dist-"));
  cpSync(EXT, dir, { recursive: true });
  const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  m.host_permissions = hosts;
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(m));
  return dir;
};
const launch = (dir) =>
  chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "cf-ext-")), {
    channel: "chromium",
    headless: true,
    viewport: null, // the window's own size, so resizing the window resizes the page
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`, "--window-size=1300,900", "--screen-info={1920x1080}"],
  });

/**
 * The bar lives in a closed shadow root: reach it through DevTools (as a screen-driven agent would find it) and run
 * fn(root, arg) against it. Clicks this way are untrusted, which the bar accepts (only the page's clicks must be real).
 */
async function inBar(p, fn, arg) {
  const cdp = await p.context().newCDPSession(p);
  try {
    const { root } = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
    const find = (n) => {
      if (n.nodeName === "CARMIA-CAPTURE-BAR") return n.shadowRoots?.[0] ?? null;
      for (const k of [...(n.children ?? []), ...(n.shadowRoots ?? [])]) {
        const f = find(k);
        if (f) return f;
      }
      return null;
    };
    const sr = find(root);
    if (!sr) return undefined;
    const { object } = await cdp.send("DOM.resolveNode", { backendNodeId: sr.backendNodeId });
    const r = await cdp.send("Runtime.callFunctionOn", { objectId: object.objectId, functionDeclaration: `async function(arg){ return (${fn.toString()})(this, arg); }`, arguments: [{ value: arg ?? null }], returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  } finally {
    await cdp.detach().catch(() => {});
  }
}
const barText = (p) => inBar(p, (r) => [...r.querySelectorAll(".wrap, .scrim")].map((e) => e.textContent).join(" ").replace(/\s+/g, " "));
const barClick = (p, sel) => inBar(p, (r, sel) => { const el = r.querySelector(sel); if (!el) throw new Error("no " + sel); el.click(); return true; }, sel);
const waitBar = async (p, re, ms = 8000) => {
  for (let t = 0; t < ms; t += 200) {
    const txt = (await barText(p).catch(() => "")) ?? "";
    if (re.test(txt)) return txt;
    await p.waitForTimeout(200);
  }
  return (await barText(p).catch(() => "")) ?? "";
};

// 1. A personal token, made in the studio like a person would.
const browser = await chromium.launch();
const sp = await browser.newPage();
await sp.goto(base + "/login");
await sp.fill("#email", email);
await sp.fill("#password", password);
await sp.click("button:has-text('Sign in')");
await sp.waitForURL(base + "/");
await sp.goto(base + "/settings/connections");
await sp.fill("#t-name", "Carmia Capture e2e");
await sp.click("button:has-text('Create token')");
const token = (await sp.locator('[role="status"] code').first().textContent()).trim();
check(/^cf_/.test(token), "personal token created");
const api = (path, init = {}) => fetch(base + path, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });

// 2. The extension, headless, connected.
// "Allow on all sites", as granted on the site-access page.
const ctx = await launch(extWith(["<all_urls>"]));
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
const extId = new URL(sw.url()).host;
// Carmia Capture's own page (the popup's role): it starts sessions and ends them.
const ep = await ctx.newPage();
await ep.goto(`chrome-extension://${extId}/popup.html`);
const toWorker = (m) => ep.evaluate((m) => chrome.runtime.sendMessage(m), m);
check(/background\.js$/.test(sw.url()), "extension service worker running");
const session = await (await api("/api/captures/session")).json();
check(session.email === email, `token connects (${session.name}, ${session.org})`);
const made = await (await api("/api/captures/collections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "E2E fixture app", appUrl: `http://127.0.0.1:${A}/`, viewport: { width: 1280, height: 800 } }) })).json();
check(!!made.id, "collection created");

const page = await ctx.newPage();
if (process.env.DEBUG) page.on("console", (m) => console.log("  [page]", m.text()));
await page.goto(`http://127.0.0.1:${A}/`);
await page.evaluate(() => document.fonts.ready);
await sw.evaluate(async ({ server, token }) => chrome.storage.local.set({ connection: { server, token } }), { server: base, token });
const tabIdOf = (url) => sw.evaluate(async (url) => (await chrome.tabs.query({ url }))[0]?.id, url);
const pageTab = await tabIdOf(`http://127.0.0.1:${A}/*`);
await page.bringToFront();
const started = await toWorker({ type: "start", tabId: pageTab, collectionId: made.id, mode: "click" });
check(started?.ok, "session starts (click to capture)", JSON.stringify(started));
await page.locator("carmia-capture-bar").waitFor({ state: "attached" });
check(true, "capture bar injected");
if (shots) await page.screenshot({ path: `${shots}/bar.png` });
// The window is 1300 wide; the collection's screens are 1280 × 800.
check(/Resize to match collection\?/.test(await waitBar(page, /Resize to match/)), "offers to resize to the collection's size");
check(/Each click captures/.test(await barText(page)), "hotkey hint shown");
await inBar(page, (r) => [...r.querySelectorAll('[data-note="match"] button')].find((b) => b.textContent === "Resize").click());
await page.waitForFunction(() => innerWidth === 1280 && innerHeight === 800, null, { timeout: 8000 }).catch(() => {});
if (process.env.DEBUG) console.log("  bar:", await barText(page), page.url());
check(await page.evaluate(() => innerWidth === 1280 && innerHeight === 800), "Resize makes the page 1280 × 800", JSON.stringify(await page.evaluate(() => [innerWidth, innerHeight])));
check(/1280 × 800/.test(await waitBar(page, /Resized/)), "bar shows the new size");

const count = async () => (await (await api("/api/captures/collections")).json()).collections.find((c) => c.id === made.id)?.count ?? 0;
const waitCount = async (n) => { for (let i = 0; i < 60 && (await count()) < n; i++) await page.waitForTimeout(500); return count(); };

// Click to capture: the checkbox (stays on the page), then a nav link that loads another page.
await page.locator("#agree").click();
check((await waitCount(1)) === 1, "click on a checkbox captured the screen");
await page.locator("nav a", { hasText: "Devices" }).click();
check((await waitCount(2)) === 2, "click on a link captured the screen before leaving");
await page.waitForURL(/\/devices$/);
await page.locator("carmia-capture-bar").waitFor({ state: "attached", timeout: 10_000 });
check(true, "bar came back after the page load");
await page.locator("#role").click();
check((await waitCount(3)) === 3, "capturing continues on the new page");

// 3. What the studio got.
const caps = await ctx.request.get(`${base}/api/captures/collections`, { headers: { authorization: `Bearer ${token}` } });
check(caps.ok(), "collections list");
await sp.goto(`${base}/captures/${made.id}`);
const firstLink = sp.locator(`ol a[href^="/captures/${made.id}/"]`).first();
await firstLink.waitFor();
const firstHref = await firstLink.getAttribute("href");
const capId = firstHref.split("/").pop();
const r = await sp.request.get(`${base}/api/captures/${capId}/render`);
const html = await r.text();
check(r.ok() && /script-src 'none'/.test(r.headers()["content-security-policy"] ?? ""), "render served with a no-script CSP");
check(!/<script/i.test(html) && !/hunter2/.test(html), "no scripts, password emptied");
check(/\/api\/captures\/assets\/[0-9a-f]{64}/.test(html) && !new RegExp(`localhost:${B}`).test(html), "every file copied into Carmia");
// The fixture ticks the box on load, so the click unticks it: screen 1 is from before the click (ticked), screen 2 after.
const secondId = (await sp.locator(`ol a[href^="/captures/${made.id}/"]`).nth(1).getAttribute("href")).split("/").pop();
const html2 = await (await sp.request.get(`${base}/api/captures/${secondId}/render`)).text();
const ticked = (h) => /<input[^>]*id="agree"[^>]*>/.exec(h)?.[0].includes(" checked");
check(ticked(html) === true && ticked(html2) === false, "each click captures the screen as it was just before the click");
const asset = html.match(/\/api\/captures\/assets\/([0-9a-f]{64})/)[1];
check((await sp.request.get(`${base}/api/captures/assets/${asset}`)).ok(), "asset served to the organization");
check((await fetch(`${base}/api/captures/assets/${asset}`)).status === 404, "asset not served without signing in");
if (shots) await sp.screenshot({ path: `${shots}/collection.png` });
await sp.goto(base + firstHref);
await sp.locator("iframe").first().waitFor();
await sp.waitForTimeout(1500);
const fr = sp.frameLocator("iframe").first();
check(await fr.locator("text=Webfont from another origin").isVisible(), "capture renders in the studio");
if (shots) await sp.screenshot({ path: `${shots}/capture.png` });

// 4. The same captures through MCP (needs the renderer for view_capture).
const client = new Client({ name: "web-capture-e2e", version: "1" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const M = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.map((c) => c.text ?? "").join("\n");
  let data = null; try { data = JSON.parse(text.slice(text.search(/[{[]/))); } catch {}
  return { error: !!r.isError, text, data, content: r.content };
};
const tools = (await client.listTools()).tools.map((t) => t.name);
check(["list_capture_collections", "get_capture_collection", "view_capture", "find_captures", "create_capture_collection", "update_capture", "delete_capture", "delete_capture_collection"].every((t) => tools.includes(t)), "MCP lists the capture tools");
const listed = await M("list_capture_collections");
check(listed.data?.some((c) => c.id === made.id && c.screens === 3), "MCP list_capture_collections");
const got = await M("get_capture_collection", { collection_id: made.id });
const steps = got.data?.screens ?? [];
check(steps.length === 3 && /checkbox “Agree”/.test(steps[0]?.clicked_next?.element ?? "") && /link “Devices”/.test(steps[1]?.clicked_next?.element ?? ""), "MCP get_capture_collection names each click", JSON.stringify(steps.map((x) => x.clicked_next)));
const seen = await M("view_capture", { capture_id: steps[0].id });
const img = seen.content.find((c) => c.type === "image");
check(!seen.error && img && img.data.length > 5000, "MCP view_capture returns the screen as an image", seen.text.slice(0, 300));
check(/Webfont from another origin/.test(seen.text) && /Clicked next: checkbox/.test(seen.text) && /at \[\d+, \d+, \d+, \d+\]/.test(seen.text), "MCP view_capture outlines the screen and the click");
if (shots && img) writeFileSync(`${shots}/mcp-view.jpg`, Buffer.from(img.data, "base64"));
const found = await M("find_captures", { query: "Styled by insertRule" });
check(found.data?.length >= 1 && found.data[0].collection_id === made.id, "MCP find_captures searches the words on screens");
const moved = await M("update_capture", { capture_id: steps[2].id, name: "Role picker", screen: 1 });
check(moved.data?.screen === 1 && moved.data?.name === "Role picker", "MCP update_capture renames and reorders");
const reordered = (await M("get_capture_collection", { collection_id: made.id })).data.screens.map((x) => x.id);
check(reordered.join() === [steps[2].id, steps[0].id, steps[1].id].join(), "steps renumbered after the move");
check((await M("delete_capture_collection", { collection_id: made.id, confirm_name: "wrong" })).error, "MCP delete needs the exact name");

// 4b. The capture session (extension 0.4), in the same session and tab (now on /devices, 3 screens).
const screens = async () => (await M("get_capture_collection", { collection_id: made.id })).data?.screens ?? [];
// Pause: clicks don't capture, and the bar says so.
await barClick(page, ".pause");
check(/Click to capture paused\. Click ▶ to resume capturing/.test(await waitBar(page, /paused/)), "Pause shows the paused notice");
await page.locator("#agree").click();
await page.waitForTimeout(1500);
check((await count()) === 3, "no capture while paused");
await barClick(page, ".pause");
await page.locator("#agree").click();
check((await waitCount(4)) === 4, "Resume: clicks capture again");
// Shift+click: captures, marks the element, and the click never reaches the app (no navigation).
await page.waitForTimeout(500);
const pagesBefore = ctx.pages().length;
await page.locator("nav a", { hasText: "Users" }).click({ modifiers: ["Shift"] });
check((await waitCount(5)) === 5, "Shift+click captures");
await page.waitForTimeout(800);
check(/\/devices$/.test(page.url()) && ctx.pages().length === pagesBefore, "Shift+click doesn't click through", page.url());
{
  const sc = await screens();
  check(/link “Users”/.test(sc.at(-1)?.clicked_next?.element ?? ""), "Shift+click marks what was clicked", JSON.stringify(sc.at(-1)?.clicked_next));
}
// The capture list: with thumbnails; write a step; delete a capture.
await barClick(page, '[data-k="list"]');
const listInfo = await inBar(page, (r) => ({ items: r.querySelectorAll(".panel .item").length, thumbs: r.querySelectorAll(".panel canvas.thumb").length }));
check(listInfo?.items === 5, "capture list shows this session's captures", JSON.stringify(listInfo));
await page.waitForTimeout(600);
// Every capture has a thumbnail (one taken as a link click leaves the page may miss).
check((await inBar(page, (r) => r.querySelectorAll(".panel canvas.thumb").length)) >= 4, "capture list has thumbnails");
if (shots) await page.screenshot({ path: `${shots}/bar-list.png` });
const sessionItems = await inBar(page, (r) => [...r.querySelectorAll(".panel .item")].map((b) => b.dataset.capture));
const [firstOfSession, shiftCap] = [sessionItems[0], sessionItems.at(-1)];
await barClick(page, `.item[data-capture="${firstOfSession}"]`);
{
  // A screen's details: its preview and Delete; no demo-tour step type or step text.
  const d = await inBar(page, (r) => ({ text: r.querySelector(".detail-panel")?.textContent ?? "", fields: r.querySelectorAll(".detail-panel textarea, .detail-panel input[type=radio]").length }));
  check(d.fields === 0 && !/Step type|Step text|Tooltip|Modal/.test(d.text) && /Delete capture/.test(d.text), "screen details have no step type or step text", JSON.stringify(d));
  await inBar(page, (r) => r.querySelector(".detail-panel .back").click()); // back to the list, still open
}
await barClick(page, `.item[data-capture="${shiftCap}"]`);
if (shots) await page.screenshot({ path: `${shots}/bar-step.png` });
await barClick(page, ".del");
check(/Capture deleted/.test(await waitBar(page, /Capture deleted/)), "Delete capture from the bar");
check((await waitCount(0)) === 4 && !(await screens()).some((x) => x.id === shiftCap), "deleted in Carmia too");
await barClick(page, '[data-k="list"]'); // close
// Ctrl+Shift+C captures the screen as it is; no simulation controls anywhere on the bar.
check(!(await inBar(page, (r) => !!r.querySelector('[data-k="newsim"], .sim'))), "no simulation controls on the bar");
await page.keyboard.press("Control+Shift+C");
check((await waitCount(5)) === 5, "Ctrl+Shift+C captures");
await page.waitForTimeout(700);
await page.keyboard.press("Control+Shift+C");
check((await waitCount(6)) === 6, "and again");
// Screenshot mode: a picture of the visible area, saved as an image capture.
await inBar(page, (r) => {
  const s = r.querySelector("select.mode");
  s.value = "screenshot";
  s.dispatchEvent(new Event("change"));
});
await page.waitForTimeout(400);
check(/Screenshot/.test(await inBar(page, (r) => r.querySelector(".snap").textContent)), "mode switch: Screenshot");
await barClick(page, ".snap");
check((await waitCount(7)) === 7, "Screenshot captures");
{
  const sc = (await screens()).at(-1);
  check(sc?.kind === "screenshot", "stored as an image capture", JSON.stringify(sc));
  const html = await (await sp.request.get(`${base}/api/captures/${sc.id}/render`)).text();
  const sha = /\/api\/captures\/assets\/([0-9a-f]{64})/.exec(html)?.[1];
  const png = sha && (await sp.request.get(`${base}/api/captures/assets/${sha}`));
  check(png?.ok() && png.headers()["content-type"] === "image/png" && (await png.body()).length > 5000, "screenshot is a PNG in Carmia");
  check(!(await (await sp.request.get(`${base}/api/captures/${sc.id}/render`)).text()).includes("carmia-capture-bar"), "no bar in the picture's document");
}
await inBar(page, (r) => {
  const s = r.querySelector("select.mode");
  s.value = "click-screenshot";
  s.dispatchEvent(new Event("change"));
});
await page.waitForTimeout(700);
await page.locator("#agree").click();
check((await waitCount(8)) === 8, "Click to screenshot captures on a click");
{
  const sc = (await screens()).at(-1);
  check(sc?.kind === "screenshot" && Array.isArray(sc.clicked_next?.at), "click screenshot keeps where it was clicked", JSON.stringify(sc?.clicked_next));
}
await sp.goto(`${base}/captures/${made.id}/${(await screens()).at(-1).id}`);
await sp.locator("iframe").first().waitFor();
check(await sp.getByText(/^Screenshot ·/).isVisible(), "studio viewer shows the screenshot capture");
if (shots) await sp.screenshot({ path: `${shots}/screenshot-capture.png` });
await inBar(page, (r) => {
  const s = r.querySelector("select.mode");
  s.value = "click";
  s.dispatchEvent(new Event("change"));
});
// Screen size panel: aspect ratio, presets, and the "larger than recommended" notice.
await barClick(page, '[data-k="menu"]');
await barClick(page, '[data-k="viewport"]');
const vp = await inBar(page, (r) => ({ ratio: r.querySelector(".vp .ratio").textContent, presets: [...r.querySelectorAll(".chip")].map((c) => c.textContent) }));
check(vp?.ratio === "16:10" && vp.presets[0] === "Collection (1280 × 800)", "screen size panel: ratio and Collection preset", JSON.stringify(vp));
await inBar(page, (r) => {
  r.querySelector("#cf-vw").value = "1600";
  r.querySelector("#cf-vh").value = "1000";
  r.querySelector(".resize").click();
});
await page.waitForFunction(() => innerWidth === 1600, null, { timeout: 8000 }).catch(() => {});
check(/Screen size larger than recommended/.test(await waitBar(page, /larger than recommended/)), "notice when larger than 1440 × 900");
await inBar(page, (r) => r.querySelector(".chip[data-preset=collection]").click());
await barClick(page, ".resize");
await page.waitForFunction(() => innerWidth === 1280 && innerHeight === 800, null, { timeout: 8000 }).catch(() => {});
check(await page.evaluate(() => innerWidth === 1280 && innerHeight === 800), "Collection preset resizes back");
// Cancel: the dialog, then Continue capturing keeps the session.
await barClick(page, '[data-k="menu"]');
await barClick(page, '[data-k="cancel"]');
const dlg = await inBar(page, (r) => r.querySelector(".cancel-dialog")?.textContent);
check(/Cancel session\?/.test(dlg ?? "") && /We've saved the captures you've taken so far/.test(dlg ?? ""), "Cancel session? dialog");
if (shots) await page.screenshot({ path: `${shots}/bar-cancel.png` });
await barClick(page, ".keep");
check(!(await inBar(page, (r) => !!r.querySelector(".cancel-dialog"))) && !!(await sw.evaluate(async () => (await chrome.storage.local.get("session")).session)), "Continue capturing keeps the session");
// Finish ends the session and opens the collection (signed in to Carmia in this browser).
{
  const lp = await ctx.newPage();
  await lp.goto(base + "/login");
  await lp.fill("#email", email);
  await lp.fill("#password", password);
  await lp.click("button:has-text('Sign in')");
  await lp.waitForURL(base + "/");
  await lp.close();
  await page.bringToFront();
}
const opened = ctx.waitForEvent("page");
await barClick(page, '[data-k="finish"]');
const colTab = await opened;
await colTab.waitForURL(`${base}/captures/${made.id}`, { timeout: 15000 }).catch(() => {});
check(colTab.url() === `${base}/captures/${made.id}`, "Finish opens the collection", colTab.url());
check(!(await sw.evaluate(async () => (await chrome.storage.local.get("session")).session)) && !(await inBar(page, () => true)), "session over, bar gone");
await colTab.close();
await sp.goto(`${base}/captures/${made.id}`);
check(!(await sp.locator("section[data-simulation]").count()) && !(await sp.getByText(/Simulation \d/).count()), "collection page lists screens without simulations");
check(!(await sp.getByText(/Tooltip:|Modal:|Capture only:/).count()), "collection page shows no step text or step type");
if (shots) await sp.screenshot({ path: `${shots}/collection.png`, fullPage: true });
// Cancel capturing ends a session and keeps what was captured.
{
  const n = await count();
  await toWorker({ type: "start", tabId: pageTab, collectionId: made.id, mode: "manual" });
  await page.locator("carmia-capture-bar").waitFor({ state: "attached", timeout: 10_000 });
  const hint = await waitBar(page, /to capture/);
  // The shortcut is Chrome's (Alt+Shift+C, or none in a test browser); never Ctrl+Shift+C, which opens DevTools.
  check(/Shift\+click( or (Alt|⌥|Option)\S*C)? to capture/.test(hint) && !/Ctrl\+Shift\+C/.test(hint), "manual mode hint", hint);
  await page.locator("#agree").click();
  await page.waitForTimeout(1200);
  check((await count()) === n, "manual mode: a plain click doesn't capture");
  await barClick(page, ".snap");
  check((await waitCount(n + 1)) === n + 1, "manual mode: Capture button");
  await barClick(page, '[data-k="menu"]');
  await barClick(page, '[data-k="cancel"]');
  await barClick(page, ".stop");
  await page.locator("carmia-capture-bar").waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  check(!(await page.locator("carmia-capture-bar").count()) && (await count()) === n + 1, "Cancel capturing ends the session and keeps the captures");
}
// The organization's blocklist: the bar says so and won't capture; Carmia refuses uploads too.
const setBlocklist = async (text) => {
  await sp.goto(`${base}/admin/settings`);
  await sp.waitForLoadState("networkidle");
  await sp.fill("#c-block", text);
  await sp.locator("form", { has: sp.locator("#c-block") }).getByRole("button", { name: "Save" }).click();
  await sp.locator("form", { has: sp.locator("#c-block") }).getByText("Saved").waitFor();
  return (await (await api("/api/captures/session")).json()).policy;
};
// Domain lists are owner-only (Admin > Settings): skipped when the test account is not an owner.
await sp.goto(`${base}/admin/settings`);
if (!(await sp.locator("#c-block").count())) console.log("- blocklist checks skipped: the test account is not an owner");
else {
  const pol = await setBlocklist("127.0.0.1");
  check(pol?.block?.join() === "127.0.0.1", "blocklist saved in Admin > Settings and sent with the session", JSON.stringify(pol));
  {
    const n = await count();
    await toWorker({ type: "start", tabId: pageTab, collectionId: made.id, mode: "click" });
    await page.locator("carmia-capture-bar").waitFor({ state: "attached", timeout: 10_000 });
    check(/Capturing is off on this site.*doesn't allow capturing 127\.0\.0\.1/.test(await waitBar(page, /Capturing is off/)), "blocked site: the bar says so");
    check(await inBar(page, (r) => r.querySelector(".snap").disabled), "blocked site: Capture is off");
    await page.locator("#agree").click();
    await page.keyboard.press("Control+Shift+C");
    await page.waitForTimeout(1500);
    check((await count()) === n, "blocked site: nothing captured");
    if (shots) await page.screenshot({ path: `${shots}/bar-blocked.png` });
    const r = await api(`/api/captures/collections/${made.id}/captures`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ format: "cf-capture/1", url: `http://127.0.0.1:${A}/`, title: "x", viewport: { width: 100, height: 100 }, html: '<html data-cf="1"></html>' }) });
    check(r.status === 403, "blocked site: Carmia refuses the upload", String(r.status));
    await toWorker({ type: "cancel" });
  }
  check((await setBlocklist(""))?.block?.length === 0, "blocklist cleared");
}

// 5. Starting from Carmia's start page, as Claude in Chrome would: real clicks and keys in a signed-in tab.
const cp = await ctx.newPage(); // this browser signed in to Carmia before Finish (4b)
const before = await count();
await cp.goto(`${base}/captures/${made.id}`);
await cp.waitForTimeout(1000);
check(!(await cp.evaluate(() => document.documentElement.dataset.cfCaptureExtension)), "bridge stays off other Carmia pages");
check(!(await page.evaluate(() => document.documentElement.dataset.cfCaptureExtension)), "bridge stays off other sites");
// In-app navigation (no page load), as a person or agent clicking through Carmia would.
await cp.getByRole("link", { name: "Capture more" }).click();
await cp.waitForURL(`${base}/captures/${made.id}/capture`);
await cp.waitForFunction(() => document.documentElement.dataset.cfCaptureExtension, null, { timeout: 10_000 });
await cp.getByText(/Carmia Capture [\d.]+ is ready/).waitFor();
check(true, "start page sees the extension");
if (shots) await cp.screenshot({ path: `${shots}/start-page.png` });
// A script on the page can't start a capture (its click is untrusted).
await cp.evaluate(() => document.querySelector("[data-cf-capture-start]").click());
await cp.waitForTimeout(1500);
check(/\/capture(\?|$)/.test(cp.url()) && !(await cp.evaluate(() => document.documentElement.dataset.cfCaptureState)), "a page script's click is ignored");
// A real click starts it in this same tab.
await cp.getByRole("button", { name: /Start capturing/ }).click();
await cp.waitForURL(`http://127.0.0.1:${A}/`, { timeout: 15_000 }).catch(async (e) => {
  console.log("start page state:", cp.url(), JSON.stringify(await cp.evaluate(() => ({ ...document.documentElement.dataset }))), await cp.locator("#cf-capture-url").inputValue().catch(() => "?"));
  throw e;
});
await cp.locator("carmia-capture-bar").waitFor({ state: "attached", timeout: 10_000 });
check(true, "start button opens the app in the same tab with the capture bar");
await cp.evaluate(() => document.fonts.ready);
await cp.locator("#agree").click();
check((await waitCount(before + 1)) === before + 1, "click to capture works in the started tab");
await cp.keyboard.press("Alt+Shift+C");
{ const k = await waitCount(before + 2); check(k === before + 2, "Alt+Shift+C typed by automation captures once", `${k - before} new`); }
await cp.waitForTimeout(1200);
{ const k = await count(); check(k === before + 2, "no double capture from the shortcut", `${k - before} new`); }
// Claude in Chrome's overlay (its frame, tag, pointer and their styles, as it injects them) is never captured.
await cp.evaluate(() => {
  const st = document.createElement("style");
  st.textContent = "#claude-agent-glow-border { box-shadow: inset 0 0 0 4px #d97757; } #claude-cursor-layer #claude-cursor-ring > div { border: 3px solid #ba5b3c; }";
  document.head.append(st);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync("#claude-page-tag { position: fixed; top: 8px; }");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  document.body.insertAdjacentHTML("beforeend", '<div id="claude-agent-glow-border" style="position:fixed;inset:0;pointer-events:none;z-index:2147483646"><div id="claude-agent-glow-border-inner"></div></div><div id="claude-page-tag" role="group" aria-label="Claude is working here"><span id="claude-page-tag-words">Claude is working here</span></div><div id="claude-cursor-layer"><svg id="claude-cursor"></svg></div><div id="claude-phantom-cursor"></div>');
});
// Ctrl+Shift+C captures too, and the page never sees it (Chrome's inspector doesn't open in the captured tab).
await cp.evaluate(() => { window.__pageSawKey = false; window.addEventListener("keydown", (e) => { if (e.shiftKey && e.code === "KeyC") window.__pageSawKey = true; }); });
await cp.keyboard.press("Control+Shift+C");
{ const k = await waitCount(before + 3); check(k === before + 3, "Ctrl+Shift+C captures", `${k - before} new`); }
{
  await sp.goto(`${base}/captures/${made.id}`);
  const links = sp.locator(`ol a[href^="/captures/${made.id}/"]`);
  const lastId = (await links.nth((await links.count()) - 1).getAttribute("href")).split("/").pop();
  const h = await (await sp.request.get(`${base}/api/captures/${lastId}/render`)).text();
  check(!/claude-|Claude is working here/.test(h) && /id="agree"/.test(h), "Claude in Chrome's frame, tag and pointer aren't captured");
}
check(!(await cp.evaluate(() => window.__pageSawKey)), "the app doesn't receive Ctrl+Shift+C while capturing");
await cp.waitForTimeout(800);
await cp.keyboard.press("Meta+Shift+C");
check((await waitCount(before + 4)) === before + 4, "Cmd+Shift+C captures (Mac)");
// Plain Ctrl+C still copies: no capture.
await cp.waitForTimeout(800);
await cp.keyboard.press("Control+C");
await cp.waitForTimeout(1500);
check((await count()) === before + 4, "plain Ctrl+C doesn't capture (copy still works)");
// Finish: the bar lives in a closed shadow root, so find the button the way a screen-driven agent would (by its box).
const cdp = await ctx.newCDPSession(cp);
const { root } = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
const findBtn = (n) => {
  if (n.nodeName === "BUTTON" && (n.children ?? []).some((c) => c.nodeValue?.trim() === "Finish")) return n;
  for (const k of [...(n.children ?? []), ...(n.shadowRoots ?? []), ...(n.contentDocument ? [n.contentDocument] : [])]) {
    const f = findBtn(k);
    if (f) return f;
  }
  return null;
};
const fin = findBtn(root);
const { model } = await cdp.send("DOM.getBoxModel", { backendNodeId: fin.backendNodeId });
const [x1, y1, , , x3, y3] = model.content;
await cp.mouse.click((x1 + x3) / 2, (y1 + y3) / 2);
await cp.waitForTimeout(500);
await barClick(cp, ".create");
await cp.waitForURL(`${base}/captures/${made.id}`, { timeout: 15_000 });
check(true, "Finish brings the same tab back to the collection");

// 5b. Recapture: a screen with edits is taken again; its edits carry over to the new screen; compare, then keep.
{
  const target = (await screens()).find((x) => x.kind === "web" && x.page_url === `http://127.0.0.1:${A}/`);
  check(!!target && target.recapture_link?.endsWith(`/captures/${made.id}/capture?recapture=${target?.id}`), "each screen has a recapture_link", JSON.stringify(target));
  const h = await (await api(`/api/captures/${target.id}/render`)).text();
  const h1 = /<h1[^>]*\bdata-cf="(\d+)"/.exec(h)?.[1];
  const h2 = /<h2[^>]*\bdata-cf="(\d+)"/.exec(h)?.[1];
  const json = (method, body) => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  await api(`/api/captures/${target.id}/draft`, json("PUT", { baseVersion: target.version, ops: [{ op: "TEXT", id: h1, text: "Recaptured heading" }, { op: "HIDE", id: h2, hidden: true }] }));
  const pub = await (await api(`/api/captures/${target.id}/publish`, { method: "POST" })).json();
  check(pub.version === target.version + 1, "two edits published on the screen", JSON.stringify(pub));
  const before = await count();
  await cp.goto(`${base}/captures/${made.id}/capture?recapture=${target.id}`);
  await cp.getByText(/Carmia Capture [\d.]+ is ready/).waitFor();
  check(/Recapture screen \d+/.test(await cp.locator("h1").textContent()) && (await cp.locator('input[data-cf-capture-mode][value="manual"]').isChecked()), "recapture start page: the screen, manual capture");
  if (shots) await cp.screenshot({ path: `${shots}/recapture-start.png` });
  await cp.getByRole("button", { name: /Start recapturing/ }).click();
  await cp.waitForURL(`http://127.0.0.1:${A}/`, { timeout: 15_000 });
  await cp.locator("carmia-capture-bar").waitFor({ state: "attached", timeout: 10_000 });
  check(/Recapturing screen \d+/.test(await waitBar(cp, /Recapturing screen/)), "the bar says which screen is being recaptured");
  if (shots) await cp.screenshot({ path: `${shots}/recapture-bar.png` });
  await cp.waitForTimeout(800);
  await barClick(cp, ".snap");
  check(/recaptured.*2 of 2 edits carried over/.test(await waitBar(cp, /edits carried over/, 20_000)), "Recapture: both edits carried over");
  const st = await (await api(`/api/captures/${target.id}/recapture`)).json();
  check(st.waiting && st.edits?.carried === 2 && st.edits.total === 2 && !st.edits.lost.length, "a recapture waits, with its edits", JSON.stringify(st));
  check((await count()) === before, "recapture doesn't add a screen");
  const ph = await (await api(`/api/captures/${target.id}/render?recapture=1`)).text();
  check(ph.includes("Recaptured heading") && /<h2[^>]*data-cf-hidden/.test(ph), "the new screen carries the edits");
  await barClick(cp, '[data-k="finish"]');
  await cp.waitForURL(`${base}/captures/${made.id}/${target.id}/recapture`, { timeout: 15_000 }).catch(() => {});
  check(cp.url() === `${base}/captures/${made.id}/${target.id}/recapture`, "Finish opens the comparison", cp.url());
  check(await cp.getByText("2 of 2 edits carried over.").isVisible(), "the comparison lists the edits");
  check((await cp.getByRole("radio", { name: "Before / after" }).getAttribute("aria-checked")) === "true", "Before / after is the default comparison");
  const slider = cp.getByRole("slider", { name: /before and after/ });
  await slider.focus();
  for (let i = 0; i < 20; i++) await cp.keyboard.press("ArrowLeft");
  check((await slider.inputValue()) === "30", "the divider moves with the arrow keys", await slider.inputValue());
  await cp.waitForTimeout(1500);
  if (shots) await cp.screenshot({ path: `${shots}/recapture-compare.png`, fullPage: true });
  await cp.getByRole("radio", { name: "Side by side" }).click();
  await cp.waitForTimeout(1000);
  if (shots) await cp.screenshot({ path: `${shots}/recapture-side.png`, fullPage: true });
  await cp.getByRole("button", { name: "Keep new screen" }).click();
  await cp.waitForURL(`${base}/captures/${made.id}/${target.id}`, { timeout: 15_000 }).catch(() => {});
  const es = await (await api(`/api/captures/${target.id}/edit`)).json();
  check(es.capture?.version === target.version + 2 && es.versions?.[0]?.source === "recapture", "Keep makes it a new version (source recapture)", JSON.stringify({ v: es.capture?.version, s: es.versions?.[0]?.source }));
  const kept = await (await api(`/api/captures/${target.id}/render`)).text();
  check(kept.includes("Recaptured heading") && !(await (await api(`/api/captures/${target.id}/recapture`)).json()).waiting, "the kept screen has the edits; nothing waits");
  // Save as image: the screen (with its edits) into the image library, for courses.
  await cp.goto(`${base}/captures/${made.id}/${target.id}`);
  await cp.getByRole("button", { name: "Save as image" }).click();
  const dlg = cp.getByRole("dialog", { name: "Save as image" });
  await dlg.getByLabel("Name").fill("E2E saved screen");
  await dlg.getByLabel("Alt text").fill("The fixture app's dashboard");
  await dlg.getByRole("button", { name: "Save image" }).click();
  await dlg.getByText("Saved to the image library").waitFor({ timeout: 60_000 });
  const size = await dlg.locator("p", { hasText: /× \d+ px/ }).textContent();
  const capVp = (await (await api(`/api/captures/${target.id}/edit`)).json()).capture.viewport;
  check((size ?? "").includes(`${capVp.width * 2} × ${capVp.height * 2} px`), `Save as image: rendered at 2× (${capVp.width * 2} × ${capVp.height * 2})`, size);
  if (shots) await cp.screenshot({ path: `${shots}/save-as-image.png` });
  await dlg.getByRole("link", { name: "Open in image library" }).click();
  await cp.waitForURL(/\/images\?.*open=i%3A/, { timeout: 15_000 });
  const det = cp.getByRole("dialog", { name: "E2E saved screen" });
  await det.waitFor({ timeout: 15_000 });
  check((await det.textContent()).includes("Saved from a capture") && (await det.getByRole("link", { name: /Screen \d+/ }).count()) === 1, "the library shows it, linked to its screen");
  if (shots) await cp.screenshot({ path: `${shots}/library-capture-image.png` });
  const src = await det.locator("img").first().getAttribute("src");
  const img = await fetch(new URL(src, base));
  check(img.ok && img.headers.get("content-type") === "image/webp", "the image is served (WebP)", `${img.status} ${img.headers.get("content-type")}`);
  const viaApi = await api(`/api/captures/${target.id}/image`, json("POST", { name: "E2E via API", showClick: true }));
  const vj = await viaApi.json();
  check(viaApi.status === 201 && vj.src?.startsWith("/assets/") && vj.version === target.version + 2, "POST /api/captures/:id/image saves the current version", JSON.stringify(vj));
}
await cp.close();

// 6. Site access: a copy with access to Carmia only (as after connecting) asks for a new site when a session starts.
{
  const ctx2 = await launch(extWith([`${new URL(base).origin}/*`]));
  const sw2 = ctx2.serviceWorkers()[0] ?? (await ctx2.waitForEvent("serviceworker"));
  const id2 = new URL(sw2.url()).host;
  await sw2.evaluate(async ({ server, token }) => chrome.storage.local.set({ connection: { server, token } }), { server: base, token });
  const p2 = await ctx2.newPage();
  await p2.goto(`http://127.0.0.2:${A2}/`);
  const tab2 = await sw2.evaluate(async (url) => (await chrome.tabs.query({ url }))[0]?.id, `http://127.0.0.2:${A2}/*`);
  const e2 = await ctx2.newPage();
  await e2.goto(`chrome-extension://${id2}/popup.html`);
  const access = ctx2.waitForEvent("page", { predicate: (pg) => pg.url().includes("site-access.html"), timeout: 10_000 }).catch(() => null);
  const r2 = await e2.evaluate((m) => chrome.runtime.sendMessage(m), { type: "start", tabId: tab2, collectionId: made.id, mode: "click" });
  check(r2?.ok, "session starts on a new site", JSON.stringify(r2));
  const ap = await access;
  check(!!ap && new URL(ap.url()).searchParams.get("origin") === `http://127.0.0.2:${A2}`, "a Grant site access page opens for the site", ap?.url());
  if (ap) {
    await ap.waitForLoadState();
    check(/Grant site access/.test(await ap.locator("h1").textContent()) && /127\.0\.0\.2/.test(await ap.locator("#why").textContent()), "it names the site");
    if (shots) await ap.screenshot({ path: `${shots}/site-access.png` });
  }
  check(!(await p2.locator("carmia-capture-bar").count()), "no bar until access is granted");
  await ctx2.close();
}

// Clean up: the collection and the token.
await client.close();
await sp.goto(`${base}/captures/${made.id}`);
await sp.getByRole("button", { name: "Delete collection" }).click();
await sp.getByRole("dialog").getByRole("button", { name: "Delete collection" }).click();
await sp.waitForURL(/\/captures\?deleted=/);
check(await sp.getByRole("status").filter({ hasText: "was deleted." }).isVisible(), "deleting the collection offers it back");
await ctx.close();
await browser.close();
app.close();
app2.close();
xo.close();
console.log(errors.length ? `errors: ${JSON.stringify(errors)}` : "errors: []");
process.exit(errors.length ? 1 : 0);
