// Storyline block: upload (+ hostile zips), sandboxed serving, validation, web export, and the rendered iframe.
// Needs the studio (STUDIO_URL, default :3100) with its collaboration server, and a built export player. Usage: node tests/storyline.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { strToU8, unzipSync, zipSync } from "fflate";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const stamp = Date.now().toString(36);
const TOKEN = `Storyline ${stamp}`;
let pass = 0, failN = 0;
const check = (name, cond, extra = "") => { (cond ? pass++ : failN++); console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : " " + extra}`); };

// A stand-in for a Storyline web publish: story.html + story_content/, wrapped in one folder like "Compress folder" does.
const STORY = `<!doctype html><html><head><meta charset="utf-8"><title>Stand-in</title></head><body><h1 id="t">Storyline stand-in</h1><div id="out">loading</div>
<script src="story_content/user.js"></script></body></html>`;
const USER = `var r=[];
try{ void window.parent.document.title; r.push("parent-readable"); }catch(e){ r.push("parent-blocked"); }
try{ void document.cookie; r.push("cookie-readable"); }catch(e){ r.push("cookie-blocked"); }
document.getElementById("out").textContent = "ready " + r.join(" ");
fetch("story_content/data.json").then(x=>x.json()).then(d=>{document.getElementById("out").textContent += " data:"+d.ok}).catch(()=>{document.getElementById("out").textContent += " data:fail"});`;
const good = zipSync({
  "My Story/story.html": strToU8(STORY),
  "My Story/story_content/user.js": strToU8(USER),
  "My Story/story_content/data.json": strToU8('{"ok":1}'),
  "My Story/story_content/clip.bin": new Uint8Array(1000).map((_, i) => i % 251),
  "__MACOSX/My Story/._story.html": strToU8("junk"),
  "My Story/.DS_Store": strToU8("junk"),
});
const evil = zipSync({ "../../escape.html": strToU8("x"), "C:\\win.html": strToU8("x") });
const absolute = zipSync({ "/abs/story.html": strToU8("<html><body>abs</body></html>") }); // a leading slash is neutralized, not honored
const empty = zipSync({ "notes/readme.txt": strToU8("no html here") });
const manifestOnly = zipSync({
  "imsmanifest.xml": strToU8('<manifest><resources><resource identifier="r" type="webcontent" href="launch/start.html"><file href="launch/start.html"/></resource></resources></manifest>'),
  "launch/start.html": strToU8("<html><body>launched</body></html>"),
});

const browser = await browserType.launch();
const ctx = await browser.newContext(); const page = await ctx.newPage();
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
const upload = (body, name = "story.zip") => page.request.post(`${base}/api/storyline?name=${encodeURIComponent(name)}`, { data: Buffer.from(body), headers: { "content-type": "application/zip" } });

// --- upload
const up = await upload(good); const j = await up.json();
check("upload good zip", up.ok() && /^\/storyline\/[0-9a-f]{24}\/story\.html$/.test(j.src), JSON.stringify(j));
check("top-level folder stripped, junk skipped", j.files === 4, `files=${j.files}`);
check("traversal and drive paths rejected", (await upload(evil)).status() === 422);
const ab = await (await upload(absolute)).json(); check("absolute path is made relative (and its single folder stripped)", /\/storyline\/[0-9a-f]{24}\/story\.html$/.test(ab.src ?? ""), JSON.stringify(ab));
const e2 = await upload(empty); check("zip without web content rejected with a hint", e2.status() === 422 && /story\.html|imsmanifest/.test((await e2.json()).error));
check("not a zip rejected", (await upload(strToU8("hello"))).status() === 422);
check("wrong extension rejected", (await upload(good, "story.txt")).status() === 415);
const mf = await (await upload(manifestOnly)).json(); check("entry from imsmanifest.xml", mf.src?.endsWith("/launch/start.html"), JSON.stringify(mf));
const anon = await (await browser.newContext()).request.post(`${base}/api/storyline?name=a.zip`, { data: Buffer.from(good) });
check("signed-out upload refused", anon.status() === 401);

// --- serving
const id = j.src.split("/")[2];
const anonReq = (await browser.newContext()).request;
const html = await anonReq.get(base + j.src);
check("served without a session", html.ok() && (await html.text()).includes("Storyline stand-in"));
check("sandbox CSP + nosniff + CORS", /sandbox allow-scripts/.test(html.headers()["content-security-policy"] ?? "") && html.headers()["x-content-type-options"] === "nosniff" && html.headers()["access-control-allow-origin"] === "*");
check("js content-type", /javascript/.test((await anonReq.get(`${base}/storyline/${id}/story_content/user.js`)).headers()["content-type"]));
for (const bad of [`/storyline/${id}/..%2f..%2fpackage.json`, `/storyline/${id}/story_content`, `/storyline/zzzz/story.html`, `/storyline/${"0".repeat(24)}/story.html`]) {
  check(`404 for ${bad.replace(id, "<id>")}`, (await anonReq.get(base + bad)).status() === 404);
}
const rng = await anonReq.get(`${base}/storyline/${id}/story_content/clip.bin`, { headers: { range: "bytes=10-19" } });
check("byte range", rng.status() === 206 && rng.headers()["content-range"] === "bytes 10-19/1000" && (await rng.body()).length === 10);
check("unsatisfiable range", (await anonReq.get(`${base}/storyline/${id}/story_content/clip.bin`, { headers: { range: "bytes=5000-6000" } })).status() === 416);

const norm = await anonReq.get(`${base}/storyline/${id}/%2e%2e/%2e%2e/%2e%2e/etc/passwd`);
check("dot-dot via %2e%2e never reads outside the package", !(await norm.text()).includes("root:"));
const enc = await anonReq.get(`${base}/storyline/${id}/..%5c..%5cpackage.json`);
check("backslash traversal blocked", enc.status() === 404);

// --- course with the block, validation, export
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const client = new Client({ name: "sl", version: "1" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }); const text = r.content.map((c) => c.text ?? "").join("\n"); const i = text.search(/[{[]/); let data = null; try { data = JSON.parse(text.slice(i)); } catch {} return { error: !!r.isError, text, data }; };
const made = await call("create_course", { title: `Storyline course ${stamp}`, lessons: [{ title: "Interaction", blocks: [
  { type: "storyline", content: { package: { src: j.src, name: "story.zip", size: 1 }, title: "Stand-in interaction", aspect: "16:9", caption: "A caption" } },
  { type: "storyline", content: { title: "Empty one" } },
] }] });
check("create_course accepts storyline blocks", !made.error, made.text.slice(0, 200));
const cid = made.data.id;
const v = await call("validate_course", { course_id: cid });
check("validate flags the empty block, not the good one", /storyline-package/.test(v.text) && (v.text.match(/storyline-package/g) ?? []).length === 1, v.text.slice(0, 400));
check("tool list mentions the block type", (await call("list_block_types")).text.includes("storyline"));
const bad = await call("add_blocks", { course_id: cid, lesson_id: made.data.lessons[0].id, blocks: [{ type: "storyline", content: { aspect: "21:9" } }] });
check("bad aspect is a precise error", bad.error && /aspect/.test(bad.text));
await call("delete_block", { course_id: cid, block_id: made.data.lessons[0].blocks[1].id }); // drop the empty one for the export

const ex = await page.request.get(`${base}/api/courses/${cid}/export?format=web`);
check("web export downloads", ex.ok(), String(ex.status()));
const files = unzipSync(new Uint8Array(await ex.body()));
const names = Object.keys(files);
check("export bundles the package", [`media/storyline/${id}/story.html`, `media/storyline/${id}/story_content/user.js`, `media/storyline/${id}/story_content/data.json`].every((n) => names.includes(n)));
const indexHtml = new TextDecoder().decode(files["index.html"]);
check("export rewrites src to a relative path", indexHtml.includes(`media/storyline/${id}/story.html`) && !indexHtml.includes(`/storyline/${id}/story.html"`.replace("media", "")) || indexHtml.includes(`"media/storyline/${id}/story.html"`));
const dir = mkdtempSync(join(tmpdir(), "sl-export-"));
for (const [n, d] of Object.entries(files)) { const f = join(dir, n); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, d); }

// --- rendered, from file:// (the exported player): the frame runs the content, isolated
const reveal = async (pg) => { const sel = "iframe[title='Stand-in interaction']"; if (await pg.waitForSelector(sel, { timeout: 8000 }).catch(() => null)) return; for (const t of ["Start", "Begin", "Continue", "Interaction"]) { const b = pg.getByRole("button", { name: t }).first(); if (await b.count()) { await b.click().catch(() => {}); if (await pg.waitForSelector(sel, { timeout: 4000 }).catch(() => null)) return; } } for (const t of ["Interaction"]) await pg.getByText(t).first().click().catch(() => {}); await pg.waitForSelector(sel, { timeout: 15000 }); };
const p2 = await (await browser.newContext()).newPage();
const errs = []; p2.on("pageerror", (e) => errs.push(String(e)));
await p2.goto("file://" + join(dir, "index.html"));
await reveal(p2);
const frame = p2.frameLocator("iframe[title='Stand-in interaction']");
await frame.locator("#t").waitFor({ timeout: 15000 });
check("exported player runs the Storyline page", (await frame.locator("#t").textContent()) === "Storyline stand-in");
await p2.waitForTimeout(500);
const out = await frame.locator("#out").textContent();
check("content scripts ran from file://", /^ready /.test(out), out);

// --- the same export served over http (an LMS / web host): isolated
const { createServer } = await import("node:http"); const { readFile } = await import("node:fs/promises");
const mime = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json" };
const srv = createServer(async (req, res) => { const f = join(dir, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/$/, "/index.html")); try { const body = await readFile(f); res.writeHead(200, { "content-type": mime[f.split(".").pop()] ?? "application/octet-stream" }); res.end(body); } catch { res.writeHead(404); res.end(); } }).listen(0);
const port = srv.address().port;
const p3 = await (await browser.newContext()).newPage();
await p3.goto(`http://localhost:${port}/index.html`);
await reveal(p3);
const f3 = p3.frameLocator("iframe[title='Stand-in interaction']");
await f3.locator("#out").filter({ hasText: "ready" }).waitFor({ timeout: 15000 });
const out3 = await f3.locator("#out").textContent();
check("over http: scripts run, parent + cookies isolated", /ready parent-blocked cookie-blocked/.test(out3), out3);
const sb = await p3.locator("iframe[title='Stand-in interaction']").getAttribute("sandbox");
check("over http: iframe sandbox has no same-origin", !!sb && !/allow-same-origin/.test(sb) && /allow-scripts/.test(sb), sb);
srv.close();

// Served by the studio itself (CORS open), the sandboxed frame can also fetch its own files, as XHR-using content needs.
const p4 = await (await browser.newContext()).newPage();
await p4.setContent(`<iframe id=f src="${base + j.src}" sandbox="allow-scripts allow-forms allow-popups allow-downloads allow-presentation" style="width:600px;height:300px"></iframe>`);
await p4.frameLocator("#f").locator("#out").filter({ hasText: "data:" }).waitFor({ timeout: 15000 });
check("studio-served frame: isolated and can fetch its own data", /ready parent-blocked cookie-blocked data:1/.test(await p4.frameLocator("#f").locator("#out").textContent()));
// (WebKit lets no page opened from disk fetch a file beside it, the package's own included. From a server it does: below.)
const pageErrs = errs.filter((e) => !(process.env.BROWSER === "webkit" && /Fetch API cannot load file:/.test(e)));
check("no page errors", pageErrs.length === 0, pageErrs.join("|"));

// --- the editor: block card on the canvas, Inspector upload
const ed = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await ed.goto(base + "/login"); await ed.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await ed.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await ed.click("button:has-text('Sign in')"); await ed.waitForURL(base + "/");
await ed.goto(`${base}/courses/${cid}`);
const card = ed.getByText("Stand-in interaction · story.zip").first();
await card.waitFor({ timeout: 30000 });
check("editor shows a card, not a running frame", (await ed.locator("iframe[title='Stand-in interaction']").count()) === 0);
await card.click();
if (!(await ed.locator('aside[aria-label="Block settings"]').isVisible().catch(() => false)) || !(await ed.getByLabel("Upload Storyline zip").count())) await ed.locator('button[aria-label="Block settings"]').first().click();
const field = ed.getByLabel("Upload Storyline zip");
await field.waitFor({ state: "attached", timeout: 10000 });
check("Inspector offers the Storyline upload", (await ed.getByText("Storyline package").count()) > 0);
await field.setInputFiles({ name: "Replacement.zip", mimeType: "application/zip", buffer: Buffer.from(good) });
await ed.getByText("Replacement.zip").first().waitFor({ timeout: 15000 });
check("uploading from the Inspector replaces the package", true);
const bad2 = ed.getByLabel("Upload Storyline zip");
await bad2.setInputFiles({ name: "nope.zip", mimeType: "application/zip", buffer: Buffer.from(empty) });
await ed.getByRole("alert").filter({ hasText: /No Storyline web content/ }).waitFor({ timeout: 15000 });
check("a bad zip shows a helpful error", true);

// --- cleanup
await call("delete_course", { course_id: cid, confirm_title: `Storyline course ${stamp}` });
await client.close();
await page.goto(base + "/settings/connections");
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
console.log(`\n${pass} passed, ${failN} failed`);
await browser.close();
process.exit(failN ? 1 : 0);
