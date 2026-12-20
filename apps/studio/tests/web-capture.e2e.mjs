// Carmia Capture end to end: the built extension (apps/capture-extension/dist) loaded in headless Chromium,
// connected with a personal token, captures the fixture app (click to capture, across a page load) into
// the studio; then the captures are checked through the API and looked at in the studio.
// Needs the studio on :3100 (STUDIO_URL) with the owner account, and `pnpm --filter @carmia/capture-extension build`.
// Usage: node tests/web-capture.e2e.mjs [screenshot dir]
import { chromium } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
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
const [app, A] = await listen((req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  const file = p === "/" ? "index.html" : p === "/devices" ? "index.html" : p.slice(1);
  try {
    let body = readFileSync(join(FIX, file));
    if (file.endsWith(".html")) body = body.toString().replaceAll("__XO__", String(B)).replace("<title>Capture fixture</title>", `<title>${p === "/devices" ? "Devices" : "Capture fixture"}</title>`);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
}, "127.0.0.1");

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
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "cf-ext-")), {
  channel: "chromium",
  headless: true,
  viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
check(/background\.js$/.test(sw.url()), "extension service worker running");
const session = await (await api("/api/captures/session")).json();
check(session.email === email, `token connects (${session.name}, ${session.org})`);
const made = await (await api("/api/captures/collections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "E2E fixture app", appUrl: `http://127.0.0.1:${A}/`, viewport: { width: 1280, height: 800 } }) })).json();
check(!!made.id, "collection created");

const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:${A}/`);
await page.evaluate(() => document.fonts.ready);
await sw.evaluate(async ({ server, token, collectionId, url }) => {
  await chrome.storage.local.set({ connection: { server, token } });
  const [tab] = await chrome.tabs.query({ url });
  await chrome.storage.local.set({ session: { tabId: tab.id, collectionId, collectionName: "E2E fixture app", count: 0, clickToCapture: true } });
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
}, { server: base, token, collectionId: made.id, url: `http://127.0.0.1:${A}/*` });
await page.locator("carmia-capture-bar").waitFor({ state: "attached" });
check(true, "capture bar injected");
if (shots) await page.screenshot({ path: `${shots}/bar.png` });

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
const moved = await M("update_capture", { capture_id: steps[2].id, name: "Role picker", step: 1 });
check(moved.data?.step === 1 && moved.data?.name === "Role picker", "MCP update_capture renames and reorders");
const reordered = (await M("get_capture_collection", { collection_id: made.id })).data.screens.map((x) => x.id);
check(reordered.join() === [steps[2].id, steps[0].id, steps[1].id].join(), "steps renumbered after the move");
check((await M("delete_capture_collection", { collection_id: made.id, confirm_name: "wrong" })).error, "MCP delete needs the exact name");
await client.close();

// 5. Starting from Carmia's start page, as Claude in Chrome would: real clicks and keys in a signed-in tab.
const cp = await ctx.newPage();
await cp.goto(base + "/login");
await cp.fill("#email", email);
await cp.fill("#password", password);
await cp.click("button:has-text('Sign in')");
await cp.waitForURL(base + "/");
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
check((await waitCount(before + 2)) === before + 2, "Alt+Shift+C typed by automation captures once");
await cp.waitForTimeout(1200);
check((await count()) === before + 2, "no double capture from the shortcut");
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
check((await waitCount(before + 3)) === before + 3, "Ctrl+Shift+C captures");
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
await cp.waitForURL(`${base}/captures/${made.id}`, { timeout: 15_000 });
check(true, "Finish brings the same tab back to the collection");
await cp.close();

// Clean up: the collection and the token.
await sp.goto(`${base}/captures/${made.id}`);
await sp.getByRole("button", { name: "Delete collection" }).click();
await sp.waitForURL(base + "/captures");
await ctx.close();
await browser.close();
app.close();
xo.close();
console.log(errors.length ? `errors: ${JSON.stringify(errors)}` : "errors: []");
process.exit(errors.length ? 1 : 0);
