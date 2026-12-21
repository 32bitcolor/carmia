// Screenshots of Carmia Capture for the product site (www.carmia.io), from the current release.
// A sample admin app ("Acme Admin", served here) is captured with the real extension, edited, changed and
// recaptured, then saved as an image; each step is photographed at 1440 × 900. Run it against a test
// server: the collection and the saved image stay there.
// Usage: STUDIO_URL=… STUDIO_EMAIL=… STUDIO_PASSWORD=… node tests/site-capture-screens.mjs <out dir>
// Needs the extension built (apps/capture-extension: npm run build).
// Optional, for store screenshots: APP_HOST=admin.acme.example serves the sample app at that address (a Chromium
// host mapping, so no hosts file or port shows), DEMO_NAME="Jordan Lee" shows that name for the signed-in account
// (restored afterwards), and NAV=collapsed collapses the studio sidebar so the account's email isn't on screen.
import { chromium } from "@playwright/test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
const out = process.argv[2];
if (!out) throw new Error("usage: node tests/site-capture-screens.mjs <out dir>");
mkdirSync(out, { recursive: true });
const EXT = new URL("../../capture-extension/dist/", import.meta.url).pathname;

/* ---------------------------------------------------------------- the sample app, before and after a release */
let release = 1;
const page = (v) => {
  const users = [
    ["Jane Doe", "jane.doe@acme.example", "Active", "Today, 9:12 AM"],
    ["Raj Patel", "raj.patel@acme.example", "Active", "Yesterday"],
    ["Maria Garcia", "maria.garcia@acme.example", "Suspended", "Nov 30"],
    ["Wei Chen", "wei.chen@acme.example", "Active", "Today, 8:40 AM"],
    ...(v === 2 ? [["Ama Owusu", "ama.owusu@acme.example", "Invited", "Never"]] : []),
  ];
  const nav = ["Home", "Users", "Devices", "Groups", ...(v === 2 ? ["Reports"] : []), "Settings"];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Users · Acme Admin</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d2230;background:#f6f7fb}
.app{display:grid;grid-template-columns:240px 1fr;min-height:100vh}
aside{background:#151b2e;color:#c9cfe2;padding:22px 14px}.logo{display:flex;align-items:center;gap:10px;color:#fff;font-weight:700;font-size:18px;margin:0 8px 26px}
.logo i{width:28px;height:28px;border-radius:8px;background:linear-gradient(135deg,#7c8cff,#4b5cf0)}
aside a{display:block;padding:9px 12px;border-radius:9px;color:inherit;text-decoration:none;margin-bottom:3px}aside a.on{background:#2a3352;color:#fff}
main{padding:30px 40px}.top{display:flex;align-items:center;gap:12px;margin-bottom:26px}
.search{flex:1;max-width:440px;height:40px;border:1px solid #dde1ea;border-radius:10px;padding:0 14px;background:#fff;color:#7a8194;display:flex;align-items:center}
.avatar{width:36px;height:36px;border-radius:50%;background:#5b6cff;color:#fff;display:grid;place-items:center;font-weight:700;margin-left:auto}
h1{font-size:28px;margin:0 0 2px}.sub{color:#687087;margin:0 0 20px}
.banner{background:#eef1ff;border:1px solid #cfd6ff;color:#2a3aa8;border-radius:12px;padding:13px 18px;margin-bottom:20px}
.bar{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px}.btn{background:#5b6cff;color:#fff;border:0;border-radius:10px;padding:10px 18px;font:inherit;font-weight:600;cursor:pointer}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e3e6ee;border-radius:14px;overflow:hidden}
th,td{text-align:left;padding:14px 18px;border-bottom:1px solid #eef0f5}th{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:#7a8194;background:#fafbfd}
.pill{display:inline-block;padding:2px 10px;border-radius:999px;font-size:12.5px;font-weight:600}.Active{background:#e3f6ea;color:#1c7a45}.Suspended{background:#f1f2f5;color:#687087}.Invited{background:#fff4dd;color:#8a5a00}
</style></head><body><div class="app"><aside><div class="logo"><i></i>Acme Admin</div><nav>${nav.map((n) => `<a href="/${n.toLowerCase()}"${n === "Users" ? ' class="on"' : ""}>${n}</a>`).join("")}</nav></aside>
<main><div class="top"><div class="search">Search users, devices…</div><div class="avatar">JD</div></div>
<h1 id="title">Users</h1><p class="sub">Last synced ${v === 2 ? "Dec 20" : "Dec 18"}, 2026 from your directory</p>
<div class="banner" id="promo">${v === 2 ? "New: reports are here. See sign-ins and device health at a glance." : "New: try the redesigned dashboard. It’s faster and easier to read."}</div>
<div class="bar"><strong>${users.length} users</strong><button class="btn" id="add">${v === 2 ? "Invite user" : "Add user"}</button></div>
<table><thead><tr><th>Name</th><th>Email</th><th>Status</th>${v === 2 ? "<th>Last sign-in</th>" : ""}</tr></thead><tbody>
${users.map(([n, e, s, l]) => `<tr><td>${n}</td><td>${e}</td><td><span class="pill ${s}">${s}</span></td>${v === 2 ? `<td>${l}</td>` : ""}</tr>`).join("\n")}
</tbody></table></main></div></body></html>`;
};
const server = createServer((req, res) => res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page(release)));
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const appHost = process.env.APP_HOST;
const APP = appHost ? `http://${appHost}/users` : `http://127.0.0.1:${server.address().port}/users`;
const hostRule = appHost && `--host-resolver-rules=MAP ${appHost}:80 127.0.0.1:${server.address().port}`;
const demoName = process.env.DEMO_NAME;
let realName;
async function setName(p, name) {
  await p.goto(base + "/settings/account");
  const f = p.locator("#p-name");
  const was = await f.inputValue();
  await f.fill(name);
  await p.getByRole("button", { name: "Save profile" }).click();
  await p.waitForTimeout(1500);
  return was;
}

/* ---------------------------------------------------------------- the extension, with access to the sample app */
const ext = mkdtempSync(join(tmpdir(), "cf-ext-site-"));
cpSync(EXT, ext, { recursive: true });
const m = JSON.parse(readFileSync(join(ext, "manifest.json"), "utf8"));
m.host_permissions = ["<all_urls>"];
writeFileSync(join(ext, "manifest.json"), JSON.stringify(m));
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "cf-ext-")), {
  channel: "chromium",
  headless: true,
  viewport: null,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--window-size=1440,987", "--screen-info={1920x1080}", ...(hostRule ? [hostRule] : [])],
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));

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
    return r.result.value;
  } finally {
    await cdp.detach().catch(() => {});
  }
}
const barText = (p) => inBar(p, (r) => [...r.children].filter((n) => n.tagName !== "STYLE").map((n) => n.textContent).join(" ").replace(/\s+/g, " "));
const waitBar = async (p, re, ms = 20_000) => {
  for (let t = 0; t < ms; t += 250) {
    if (re.test((await barText(p).catch(() => "")) ?? "")) return;
    await p.waitForTimeout(250);
  }
  throw new Error(`bar never said ${re}: ${await barText(p)}`);
};
const dismissNotices = (p) => inBar(p, (r) => r.querySelectorAll("button.close").forEach((b) => b.click()));

/* ---------------------------------------------------------------- sign in (the extension's browser), connect */
const cp = await ctx.newPage();
await cp.goto(base + "/login");
await cp.fill("#email", email);
await cp.fill("#password", password);
await cp.click("button:has-text('Sign in')");
await cp.waitForURL(base + "/");
if (demoName) realName = await setName(cp, demoName);
await cp.goto(base + "/settings/connections");
await cp.fill("#t-name", "Site screenshots");
await cp.click("button:has-text('Create token')");
const token = (await cp.locator('[role="status"] code').first().textContent()).trim();
const api = (path, init = {}) => fetch(base + path, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) } });
await sw.evaluate(async ({ server, token }) => chrome.storage.local.set({ connection: { server, token } }), { server: base, token });
const vp = await cp.evaluate(() => ({ width: innerWidth, height: innerHeight }));
const col = await (await api("/api/captures/collections", { method: "POST", body: JSON.stringify({ name: "Acme Admin: managing users", appUrl: APP, viewport: vp }) })).json();
console.log("collection", col.id, vp);

/* ---------------------------------------------------------------- 1. capture in Chrome */
await cp.goto(`${base}/captures/${col.id}/capture`);
await cp.getByText(/Carmia Capture [\d.]+ is ready/).waitFor();
await cp.locator("[data-cf-capture-url]").fill(APP);
await cp.getByRole("button", { name: /Start capturing/ }).click();
await cp.waitForURL(APP, { timeout: 15_000 });
await cp.locator("carmia-capture-bar").waitFor({ state: "attached" });
await cp.waitForTimeout(1200);
await dismissNotices(cp);
await cp.mouse.move(1200, 150);
await cp.waitForTimeout(600);
await cp.screenshot({ path: `${out}/capture-bar.png` });
console.log("✓ capture-bar");
await inBar(cp, (r) => r.querySelector(".snap").click());
let capId;
for (let t = 0; t < 40 && !capId; t++) {
  await cp.waitForTimeout(500);
  capId = (await (await api(`/api/captures/collections/${col.id}?recapture=all`)).json()).recapture?.[0]?.id;
}
if (!capId) throw new Error(`no capture; bar: ${await barText(cp)}`);
await inBar(cp, (r) => r.querySelector('[data-k="finish"]')?.click());
await cp.waitForTimeout(2000);

/* ---------------------------------------------------------------- 2. edit without retaking */
const html = await (await api(`/api/captures/${capId}/render`)).text();
/** The data-cf id of the first opening tag matching test (its attributes), or followed by text. */
const cfOf = (tag, test) => {
  for (const mm of html.matchAll(new RegExp(`<${tag}\\b([^>]*)>([^<]*)`, "g"))) if (test(mm[1], mm[2])) return /data-cf="([^"]+)"/.exec(mm[1])?.[1];
};
const jane = cfOf("td", (_, t) => t === "Jane Doe");
const promo = cfOf("div", (a) => /id="promo"/.test(a));
const jemail = cfOf("td", (_, t) => t.startsWith("jane.doe@"));
if (!jane || !promo || !jemail) throw new Error(`elements not found: ${jane} ${promo} ${jemail}`);
const st = await (await api(`/api/captures/${capId}/edit`)).json();
await api(`/api/captures/${capId}/draft`, { method: "PUT", body: JSON.stringify({ baseVersion: st.capture.version, ops: [{ op: "HIDE", id: promo, hidden: true }, { op: "TEXT", id: jane, text: "Alex Rivera" }, { op: "TEXT", id: jemail, text: "alex.rivera@acme.example" }] }) });
const pub = await (await api(`/api/captures/${capId}/publish`, { method: "POST" })).json();
console.log("published v", pub.version);

const b = await chromium.launch();
const sc = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
if (process.env.NAV === "collapsed") await sc.addCookies([{ name: "cf_nav", value: "collapsed", url: base }]);
const sp = await sc.newPage();
await sp.emulateMedia({ reducedMotion: "reduce" });
await sp.goto(base + "/login");
await sp.fill("#email", email);
await sp.fill("#password", password);
await sp.click("button:has-text('Sign in')");
await sp.waitForURL(base + "/");
await sp.goto(`${base}/captures/${col.id}/${capId}/edit`);
const frame = sp.frameLocator('iframe[title^="Capture:"]');
await frame.locator(`[data-cf="${jane}"]`).waitFor();
await sp.waitForTimeout(800);
await frame.locator(`[data-cf="${jane}"]`).click();
await sp.waitForTimeout(800);
await sp.screenshot({ path: `${out}/capture-editor.png` });
console.log("✓ capture-editor");

/* ---------------------------------------------------------------- 3. the app changes: recapture, compare */
release = 2;
await cp.goto(`${base}/captures/${col.id}/capture?recapture=${capId}`);
await cp.getByText(/Carmia Capture [\d.]+ is ready/).waitFor();
await cp.getByRole("button", { name: /Start recapturing/ }).click();
await cp.waitForURL(APP, { timeout: 15_000 });
await cp.locator("carmia-capture-bar").waitFor({ state: "attached" });
await waitBar(cp, /Recapturing screen/);
await cp.waitForTimeout(800);
await cp.screenshot({ path: `${out}/recapture-bar.png` });
console.log("✓ recapture-bar");
await inBar(cp, (r) => r.querySelector(".snap").click());
await waitBar(cp, /edits carried over/);
console.log("bar:", (await barText(cp)).slice(0, 160));
await inBar(cp, (r) => r.querySelector('[data-k="finish"]')?.click());
await cp.waitForTimeout(1500);

await sp.goto(`${base}/captures/${col.id}/${capId}/recapture`);
await sp.getByRole("radio", { name: "Before / after" }).waitFor();
await sp.waitForTimeout(2500);
const slider = sp.getByRole("slider", { name: /before and after/ });
await slider.focus();
for (let i = 0; i < 5; i++) await sp.keyboard.press("ArrowRight");
await sp.locator("body").click({ position: { x: 5, y: 5 } }).catch(() => {});
await sp.waitForTimeout(1500);
await sp.screenshot({ path: `${out}/recapture-compare.png` });
console.log("✓ recapture-compare");
await sp.getByRole("button", { name: "Keep new screen" }).click();
await sp.waitForURL(`${base}/captures/${col.id}/${capId}`, { timeout: 15_000 });

/* ---------------------------------------------------------------- 4. into the image library, for courses */
await sp.getByRole("button", { name: "Save as image" }).click();
const dlg = sp.getByRole("dialog", { name: "Save as image" });
await dlg.getByLabel("Name").fill("Acme Admin: the Users page");
await dlg.getByLabel("Alt text").fill("The Users page in Acme Admin, listing five users and their status.");
await dlg.getByRole("button", { name: "Save image" }).click();
await dlg.getByText("Saved to the image library").waitFor({ timeout: 60_000 });
await sp.waitForTimeout(1500);
await sp.screenshot({ path: `${out}/save-as-image.png` });
console.log("✓ save-as-image");

/* ---------------------------------------------------------------- clean up */
if (realName) await setName(cp, realName);
await b.close();
await ctx.close();
server.close();
