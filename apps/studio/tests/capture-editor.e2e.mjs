// The capture editor end to end (docs/capture/EDITOR-CONTRACT.md): a fixture screen is uploaded as a capture,
// then edited in the full-screen editor like a person would: select, arrow-key traversal, inline text edit,
// hide, undo/redo, autosave across a reload, publish, and restoring an older version.
//
// Needs the studio (STUDIO_URL, default :3100) with the owner account.
// The edit API (draft, publish, restore) comes with the capture engine. When the server doesn't have it yet
// (GET /api/captures/:id/edit is a 404), the test fakes those routes in the browser (MOCK) so the UI is still
// covered; set MOCK_EDIT_API=0 to require the real API, =1 to force the fake.
// Usage: node tests/capture-editor.e2e.mjs [screenshot dir]
import { browserType, cutOff } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const errors = [];
const check = (ok, msg, extra = "") => (ok ? console.log("✓", msg) : (errors.push(msg), console.log("✗", msg, extra)));
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/editor-${name}.png` });

/* ------------------------------------------------------------------ the fixture screen */
// An admin console page; every element gets a data-cf id, like Carmia Capture writes.
const FIXTURE = `<!doctype html><html><head><title>Users · Acme Admin</title><style>
*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d2230;background:#f6f7fb}
.app{display:grid;grid-template-columns:232px 1fr;min-height:800px}
aside{background:#151b2e;color:#c9cfe2;padding:20px 14px}aside .logo{color:#fff;font-weight:700;font-size:17px;margin:0 8px 22px}
aside a{display:block;padding:8px 10px;border-radius:8px;color:inherit;text-decoration:none;margin-bottom:2px}aside a.on{background:#2a3352;color:#fff}
main{padding:28px 36px}.top{display:flex;align-items:center;gap:12px;margin-bottom:22px}
.search{flex:1;max-width:420px;height:36px;border:1px solid #dde1ea;border-radius:9px;padding:0 12px;background:#fff;color:#7a8194;display:flex;align-items:center}
.avatar{width:34px;height:34px;border-radius:50%;background:#5b6cff;color:#fff;display:grid;place-items:center;font-weight:700;margin-left:auto}
h1{font-size:26px;margin:0 0 2px}.sub{color:#687087;margin:0 0 18px}
.banner{background:#eef1ff;border:1px solid #cfd6ff;color:#2a3aa8;border-radius:10px;padding:12px 16px;margin-bottom:18px}
.bar{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.btn{background:#5b6cff;color:#fff;border:0;border-radius:9px;padding:9px 16px;font-weight:600}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e3e6ee;border-radius:12px;overflow:hidden}
th,td{text-align:left;padding:12px 16px;border-bottom:1px solid #eef0f5}th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#7a8194;background:#fafbfd}
.pill{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600}.ok{background:#e3f6ea;color:#1c7a45}.off{background:#f1f2f5;color:#687087}
</style></head><body><div class="app"><aside><div class="logo">Acme Admin</div><nav><a href="/home">Home</a><a class="on" href="/users">Users</a><a href="/devices">Devices</a><a href="/groups">Groups</a><a href="/settings">Settings</a></nav></aside>
<main><div class="top"><div class="search">Search users, devices…</div><div class="avatar">JD</div></div>
<h1 id="title">Users</h1><p class="sub">Last synced Dec 18, 2026 from your directory</p>
<div class="banner" id="promo">New: try the redesigned dashboard. It’s faster and easier to read.</div>
<div class="bar"><strong>4 users</strong><button class="btn" id="add">Add user</button></div>
<table><thead><tr><th>Name</th><th>Email</th><th>Status</th></tr></thead><tbody>
<tr><td>Jane Doe</td><td>jane.doe@acme.example</td><td><span class="pill ok">Active</span></td></tr>
<tr><td>Raj Patel</td><td>raj.patel@acme.example</td><td><span class="pill ok">Active</span></td></tr>
<tr><td>Maria Garcia</td><td>maria.garcia@acme.example</td><td><span class="pill off">Suspended</span></td></tr>
<tr><td>Wei Chen</td><td>wei.chen@acme.example</td><td><span class="pill ok">Active</span></td></tr>
</tbody></table></main></div></body></html>`;
let next = 0;
const html = FIXTURE.replace(/<([a-z][a-z0-9]*)\b/g, (m) => `${m} data-cf="${++next}"`);
const cfOf = (attr) => new RegExp(`<[a-z0-9]+ data-cf="(\\d+)"[^>]*${attr}`).exec(html)[1];
const TITLE = cfOf('id="title"');
const PROMO = cfOf('id="promo"');

/* ------------------------------------------------------------------ sign in, upload the capture */
const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => !cutOff(e) && errors.push(`page error: ${e.message}`) && console.log("✗ page error", e.message));
await page.goto(base + "/login");
await page.fill("#email", email);
await page.fill("#password", password);
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");

const made = await (await page.request.post(`${base}/api/captures/collections`, { data: { name: "Editor e2e", appUrl: "https://admin.acme.example/", viewport: { width: 1280, height: 800 } } })).json();
check(!!made.id, "collection created");
const up = await page.request.post(`${base}/api/captures/collections/${made.id}/captures`, {
  data: { format: "cf-capture/1", url: "https://admin.acme.example/users", title: "Users", viewport: { width: 1280, height: 800, dpr: 1 }, html, scroll: [], click: null, assets: [], capturedAt: new Date().toISOString(), extension: "e2e" },
});
const capId = (await up.json()).id;
check(up.ok() && !!capId, "capture uploaded");

/* ------------------------------------------------------------------ the edit API: real, or faked */
const hasApi = (await page.request.get(`${base}/api/captures/${capId}/edit`)).status() !== 404;
const MOCK = process.env.MOCK_EDIT_API === "1" || (process.env.MOCK_EDIT_API !== "0" && !hasApi);
console.log(MOCK ? "• edit API faked in the browser (not on this server yet)" : "• real edit API");
if (!MOCK && !hasApi) check(false, "edit API present (MOCK_EDIT_API=0)");

if (MOCK) {
  // A faithful-enough stand-in for the contract's routes: drafts, 409 on a stale base, publish, restore.
  const s = { version: 1, draft: null, html: {}, versions: [{ n: 1, source: "capture", createdAt: new Date().toISOString(), createdBy: { name: "Owner", email } }] };
  const applyStr = (h, ops) => {
    for (const o of ops) {
      const start = new RegExp(`(<[a-z0-9]+[^>]*\\sdata-cf="${o.id}"[^>]*?)(\\s?/?>)([^<]*)`);
      if (o.op === "TEXT") h = h.replace(start, (_m, a, b) => `${a}${b}${o.text}`);
      else if (o.op === "HIDE" && o.hidden) h = h.replace(start, (_m, a, b, t) => `${a} data-cf-hidden=""${b}${t}`);
    }
    return h;
  };
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await ctx.route(new RegExp(`/api/captures/${capId}/(edit|draft|publish|versions/\\d+/restore|render)(\\?.*)?$`), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const what = url.pathname.split(`/api/captures/${capId}/`)[1];
    if (what === "render") {
      const n = Number(url.searchParams.get("v") ?? s.version);
      if (!s.html[1]) s.html[1] = await (await route.fetch({ url: `${base}/api/captures/${capId}/render?v=1` })).text();
      if (n === 1) return route.fallback();
      return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: s.html[n] ?? "Not found" });
    }
    if (what === "edit") return json(route, { capture: { id: capId, title: "Users", url: "https://admin.acme.example/users", viewport: { width: 1280, height: 800 }, version: s.version, collectionId: made.id }, draft: s.draft, versions: s.versions });
    if (what === "draft" && req.method() === "PUT") {
      const b = req.postDataJSON();
      if (b.baseVersion !== s.version) return json(route, { error: "stale", version: s.version }, 409);
      s.draft = { captureId: capId, baseVersion: b.baseVersion, ops: b.ops, updatedAt: new Date().toISOString() };
      return json(route, { draft: s.draft });
    }
    if (what === "draft" && req.method() === "DELETE") return (s.draft = null), route.fulfill({ status: 204 });
    if (what === "publish") {
      if (!s.html[1]) s.html[1] = await (await route.fetch({ url: `${base}/api/captures/${capId}/render?v=1` })).text();
      const n = ++s.version;
      s.html[n] = applyStr(s.html[s.draft.baseVersion], s.draft.ops);
      s.versions.push({ n, source: "edit", createdAt: new Date().toISOString(), createdBy: { name: "Owner", email } });
      s.draft = null;
      return json(route, { version: n });
    }
    const from = Number(/versions\/(\d+)/.exec(what)[1]);
    const n = ++s.version;
    s.html[n] = s.html[from];
    s.versions.push({ n, source: "restore", createdAt: new Date().toISOString(), createdBy: { name: "Owner", email } });
    return json(route, { version: n });
  });
}

/* ------------------------------------------------------------------ open the editor */
await page.goto(`${base}/captures/${made.id}/${capId}`);
await page.getByRole("link", { name: "Edit capture" }).click();
await page.waitForURL(new RegExp(`/captures/${made.id}/${capId}/edit$`));
const frame = page.frameLocator('iframe[title^="Capture:"]');
await frame.locator(`[data-cf="${TITLE}"]`).waitFor();
await page.waitForTimeout(500);
check(await page.getByText("to search").isVisible(), "top bar says Ctrl F to search before anything is selected");
check(await page.getByRole("button", { name: "Find and replace" }).isVisible(), "bottom bar offers Find and replace");
await shot(page, "empty");

// Select by clicking.
await frame.locator(`[data-cf="${TITLE}"]`).click();
check(await page.getByText("Selected:").isVisible(), "clicking selects (Selected: h1)");
check((await page.locator("header code").textContent()) === "h1", "the selected tag is h1");
check(await page.getByRole("toolbar", { name: "Edit the selected element" }).isVisible(), "the floating toolbar appears");
check((await page.locator('nav[aria-label="Selected element and its ancestors"] [aria-current="true"]').textContent()).includes("Users"), "the breadcrumb ends at the selection");
await shot(page, "select");

// Arrow keys traverse.
await page.keyboard.press("ArrowUp");
check((await page.locator("header code").textContent()) === "main", "ArrowUp selects the parent");
await page.keyboard.press("ArrowDown");
check((await page.locator("header code").textContent()) === "div", "ArrowDown selects the first child");
await page.keyboard.press("ArrowRight");
check((await page.locator("header code").textContent()) === "h1", "ArrowRight selects the next sibling");
await page.keyboard.press("Escape");
check(await page.getByText("to search").isVisible(), "Escape deselects");

// Clicks inside the capture never navigate.
await frame.locator("nav a", { hasText: "Devices" }).click();
check(page.url().endsWith("/edit") && (await frame.locator(`[data-cf="${TITLE}"]`).count()) === 1, "clicking a link in the capture doesn't navigate");

// Edit text inline.
await frame.locator(`[data-cf="${TITLE}"]`).click();
await page.getByRole("button", { name: "Edit text" }).click();
check(await page.getByRole("toolbar", { name: "Text formatting" }).isVisible(), "Edit text shows the text bar");
await shot(page, "edit-text");
await page.keyboard.type("Team members");
await page.keyboard.press("Enter");
check((await frame.locator(`[data-cf="${TITLE}"]`).textContent()) === "Team members", "the new text is in the capture");
check((await frame.locator("[contenteditable]").count()) === 0, "nothing is left editable");

// Hide via More.
await frame.locator(`[data-cf="${PROMO}"]`).click();
await page.getByRole("button", { name: "More", exact: true }).click();
await page.getByRole("menuitem", { name: "Hide" }).click();
check(!(await frame.locator(`[data-cf="${PROMO}"]`).isVisible()), "Hide hides the banner");

// Undo and redo.
await page.locator("[data-canvas]").focus();
await page.keyboard.press("Control+z");
check(await frame.locator(`[data-cf="${PROMO}"]`).isVisible(), "Ctrl+Z undoes the hide");
check((await frame.locator(`[data-cf="${TITLE}"]`).textContent()) === "Team members", "…and keeps the text edit");
await page.keyboard.press("Control+y");
check(!(await frame.locator(`[data-cf="${PROMO}"]`).isVisible()), "Ctrl+Y redoes it");
await page.keyboard.press("Control+z");
await page.keyboard.press("Control+Shift+z");
check(!(await frame.locator(`[data-cf="${PROMO}"]`).isVisible()), "Ctrl+Shift+Z redoes too");

// Show elements: the tree follows the selection.
await page.getByRole("button", { name: "Show elements" }).click();
await page.locator('[role="treeitem"][aria-selected="true"]').waitFor({ timeout: 3000 }).catch(() => {});
check((await page.locator('[role="treeitem"][aria-selected="true"]').count()) === 1, "Show elements highlights the selection in the tree");
await shot(page, "tree");
await page.getByRole("button", { name: "Hide elements" }).click();

// Edit HTML panel.
await frame.locator(`[data-cf="${cfOf('id="add"')}"]`).click();
await page.getByRole("button", { name: "Edit HTML" }).click();
check(await page.getByRole("heading", { name: /Edit HTML/ }).isVisible(), "Edit HTML opens its panel");
await page.getByRole("tab", { name: /Style/ }).click();
await shot(page, "html-style");
await page.getByRole("button", { name: "Close Edit HTML · button" }).click();

// Find and replace.
await page.keyboard.press("Escape");
await page.keyboard.press("Control+f");
await page.getByLabel("Find", { exact: true }).fill("acme.example");
await page.waitForTimeout(200);
check(/4 matches/.test(await page.getByRole("status").filter({ hasText: "match" }).first().textContent()), "Find lists the matches");
await shot(page, "find");
await page.getByRole("button", { name: "Close Find and replace" }).click();

// Autosave, then reload: the draft comes back.
await page.getByText("Draft saved").waitFor({ timeout: 10_000 });
check(true, "autosaved (Draft saved)");
await page.reload();
await frame.locator(`[data-cf="${TITLE}"]`).waitFor();
// The draft is applied once it loads (slower from far away): wait for it rather than a fixed pause.
const draftShows = async () => {
  for (let i = 0; i < 40; i++) {
    if ((await frame.locator(`[data-cf="${TITLE}"]`).textContent()) === "Team members" && !(await frame.locator(`[data-cf="${PROMO}"]`).isVisible())) return true;
    await page.waitForTimeout(250);
  }
  return false;
};
const draftBack = await draftShows();
check(draftBack, "the draft is back after a reload");
// The draft can arrive after the screen itself (a slow connection): its edits are drawn then.
const slowDraft = (u) => /\/api\/captures\/[^/]+\/(edit|draft)$/.test(u.pathname);
await page.route(slowDraft, async (r) => { if (r.request().method() === "GET") await new Promise((done) => setTimeout(done, 2000)); await r.continue(); });
await page.reload();
await frame.locator(`[data-cf="${TITLE}"]`).waitFor();
check(await draftShows(), "the draft shows even when it loads after the screen");
await page.unroute(slowDraft);
check(await page.getByRole("button", { name: /Publish changes/ }).isEnabled(), "Publish is offered");

// Publish.
await page.getByRole("button", { name: /Publish changes/ }).click();
await page.getByText("Published as version 2").waitFor({ timeout: 10_000 });
check(true, "published as version 2");
const v2 = await (await page.request.get(`${base}/api/captures/${capId}/render?v=2`)).text();
check(MOCK || (v2.includes("Team members") && v2.includes("data-cf-hidden")), "version 2 has the edits", MOCK ? "" : v2.slice(0, 200));
check(await page.getByRole("button", { name: /Publish changes/ }).isDisabled(), "nothing left to publish");

// Restore version 1.
await page.getByRole("button", { name: "View changes" }).click();
await page.getByRole("radio", { name: /Version 1/ }).check();
await frame.locator(`[data-cf="${TITLE}"]`).waitFor();
await page.waitForTimeout(400);
check((await frame.locator(`[data-cf="${TITLE}"]`).textContent()) === "Users", "choosing version 1 shows it");
await shot(page, "versions");
await page.getByRole("button", { name: "Restore version 1" }).first().click();
await page.getByText("restored as version 3").waitFor({ timeout: 10_000 });
await page.waitForTimeout(500);
check((await frame.locator(`[data-cf="${TITLE}"]`).textContent()) === "Users" && (await frame.locator(`[data-cf="${PROMO}"]`).isVisible()), "restoring version 1 makes version 3 with its content");

/* ------------------------------------------------------------------ a stale draft (409) */
// Someone restores a version elsewhere while this editor has a draft: the next save is refused, and the
// editor offers to move the changes onto the new version.
await frame.locator(`[data-cf="${PROMO}"]`).click();
await page.getByRole("button", { name: "More", exact: true }).click();
await page.getByRole("menuitem", { name: "Hide" }).click();
await page.getByText("Draft saved").waitFor({ timeout: 10_000 });
const elsewhere = await page.evaluate(async (u) => (await fetch(u, { method: "POST" })).json(), `/api/captures/${capId}/versions/2/restore`);
check(elsewhere.version === 4, "a restore elsewhere made version 4", JSON.stringify(elsewhere));
await frame.locator(`[data-cf="${TITLE}"]`).click();
await page.getByRole("button", { name: "More", exact: true }).click();
await page.getByRole("menuitem", { name: "Blur" }).click().catch(() => {});
if (await page.getByRole("button", { name: "Blur anyway" }).isVisible()) await page.getByRole("button", { name: "Blur anyway" }).click();
await page.getByLabel("Amount").fill("4");
await page.getByRole("heading", { name: "This capture has a newer version" }).waitFor({ timeout: 10_000 });
check(true, "a stale draft is caught (409)");
await shot(page, "stale");
await page.getByRole("button", { name: "Apply my changes to version 4" }).click();
await page.getByText("Draft saved").waitFor({ timeout: 10_000 });
await page.waitForTimeout(400);
check((await frame.locator(`[data-cf="${TITLE}"]`).textContent()) === "Team members" && !(await frame.locator(`[data-cf="${PROMO}"]`).isVisible()), "the changes now sit on version 4");
await page.getByRole("button", { name: "Close Blur" }).click().catch(() => {});

/* ------------------------------------------------------------------ more edits (live preview; not published) */
const cell = frame.locator("tbody tr").first().locator("td").nth(1);
await cell.click();
await page.getByRole("button", { name: "More", exact: true }).click();
await page.getByRole("menuitem", { name: "Redact" }).click();
{
  const t = (await cell.textContent()) ?? "";
  check(t.length === "jane.doe@acme.example".length && /^[xX0•.@\s-]+$/.test(t) && !/[a-wyzA-WYZ]/.test(t), "Redact replaces the text with placeholder letters");
}
await page.getByRole("button", { name: "Undo" }).first().click();
check((await cell.textContent()) === "jane.doe@acme.example", "the toast's Undo brings it back");
await frame.locator(`[data-cf="${cfOf('id="add"')}"]`).click();
await page.getByRole("button", { name: "More", exact: true }).click();
await page.getByRole("menuitem", { name: "Duplicate" }).click();
check((await frame.locator("button", { hasText: "Add user" }).count()) === 2, "Duplicate copies the element");
await page.getByRole("button", { name: "More", exact: true }).click();
await page.getByRole("menuitem", { name: "Delete element" }).click();
check((await frame.locator("button", { hasText: "Add user" }).count()) === 1, "Delete element removes it");
await page.keyboard.press("Escape");

// Overlay drilling: a transparent layer over the whole screen takes every click until it's opened.
const veil = html.replace("</main></div>", `</main></div><div id="veil" style="position:fixed;inset:0;background:rgba(0,0,0,.02)"></div>`).replace(/(<div id="veil")/, `$1 data-cf="9999"`);
const up2 = await page.request.post(`${base}/api/captures/collections/${made.id}/captures`, {
  data: { format: "cf-capture/1", url: "https://admin.acme.example/users", title: "Users (veiled)", viewport: { width: 1280, height: 800, dpr: 1 }, html: veil, scroll: [], click: null, assets: [], capturedAt: new Date().toISOString(), extension: "e2e" },
});
const cap2 = (await up2.json()).id;
await page.goto(`${base}/captures/${made.id}/${cap2}/edit`);
await frame.locator(`[data-cf="${TITLE}"]`).waitFor();
await page.waitForTimeout(500);
await frame.locator(`[data-cf="${TITLE}"]`).click({ force: true });
check((await page.locator("header code").textContent()) === "div" && (await page.getByText("This element is likely an overlay").isVisible()), "a full-screen layer is flagged as an overlay");
await shot(page, "overlay");
await page.getByRole("button", { name: "Open overlay editor" }).click();
await frame.locator(`[data-cf="${TITLE}"]`).click();
check((await page.locator("header code").textContent()) === "h1", "after opening it, what's behind can be selected");
await page.getByRole("button", { name: "Discard", exact: false }).first().click();
await page.getByRole("button", { name: /^Discard \d+ change/ }).click();
await page.waitForTimeout(300);

/* ------------------------------------------------------------------ clean up */
await page.request.delete(`${base}/api/captures/collections/${made.id}`).catch(() => {});
await browser.close();
console.log(errors.length ? `\n${errors.length} failed` : "\nall good");
process.exit(errors.length ? 1 : 0);
