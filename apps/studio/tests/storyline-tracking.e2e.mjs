// L4: "Track using a Storyline block". A stand-in Storyline LMS publish (index_lms.html + an lms/ driver that
// looks for a SCORM API like Storyline's scormdriver: its own window first, then its parents) is uploaded,
// the course is set to finish by it, exported as SCORM 1.2 and 2004, and run in the strict test LMS
// (tests/lms/scorm-lms.js). The Storyline content's result must become the course's result.
// Needs: the studio (STUDIO_URL, default :3100) with its collaboration server, a built player (pnpm --filter @carmia/player build).
// Usage: node tests/storyline-tracking.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { strToU8, unzipSync, zipSync } from "fflate";
import { readFileSync } from "node:fs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
let failures = 0;
const stamp = Date.now().toString(36);
const TITLE = `Storyline tracking e2e ${stamp}`;
const TOKEN = `Storyline tracking e2e ${stamp}`;
const check = (ok, msg) => (console.log(`${ok ? "✓" : "✗"} ${msg}`), ok || failures++);

// --- A stand-in Storyline 360 LMS publish.
// A publish targets one SCORM version, and its driver looks only for that version's API.
const DRIVER = (version) => `
var WANT = ${JSON.stringify(version)};
function findAPI(w){ for (var i=0; i<10 && w; i++){ try { if (WANT==="2004" && w.API_1484_11) return {v:"2004", api:w.API_1484_11}; if (WANT==="1.2" && w.API) return {v:"1.2", api:w.API}; } catch(e){} if (w.parent===w) break; w=w.parent; } return null; }
var found = findAPI(window);
var out = document.getElementById("out");
if (!found) { out.textContent = "no LMS API"; } else {
  var a = found.api, two = found.v === "2004";
  two ? a.Initialize("") : a.LMSInitialize("");
  out.textContent = "connected " + found.v + " status=" + (two ? a.GetValue("cmi.completion_status") : a.LMSGetValue("cmi.core.lesson_status"));
  function finish(score){
    if (two) { a.SetValue("cmi.score.raw", String(score)); a.SetValue("cmi.score.min","0"); a.SetValue("cmi.score.max","100"); a.SetValue("cmi.score.scaled", String(score/100)); a.SetValue("cmi.completion_status","completed"); a.SetValue("cmi.success_status", score>=80?"passed":"failed"); a.Commit(""); }
    else { a.LMSSetValue("cmi.core.score.raw", String(score)); a.LMSSetValue("cmi.core.score.min","0"); a.LMSSetValue("cmi.core.score.max","100"); a.LMSSetValue("cmi.core.lesson_status", score>=80?"passed":"failed"); a.LMSCommit(""); }
    out.textContent = "reported " + score;
  }
  document.getElementById("fail").onclick = function(){ finish(40); };
  document.getElementById("pass").onclick = function(){ finish(90); };
}`;
const INDEX_LMS = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Sim</title></head><body><h1>Simulation</h1><p id="out">starting</p>
<button id="fail">Finish badly</button> <button id="pass">Finish well</button><script src="lms/scormdriver.js"></script></body></html>`;
const zipFor = (version) => zipSync({
  "Sim - Storyline output/index_lms.html": strToU8(INDEX_LMS),
  "Sim - Storyline output/story.html": strToU8("<!DOCTYPE html><html><head></head><body>web player</body></html>"),
  "Sim - Storyline output/lms/scormdriver.js": strToU8(DRIVER(version)),
  "Sim - Storyline output/imsmanifest.xml": strToU8('<manifest><resources><resource identifier="r" href="index_lms.html"/></resources></manifest>'),
});

const browser = await browserType.launch();
const page = await (await browser.newContext()).newPage();
await page.goto(base + "/login");
await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections");
await page.fill("#t-name", TOKEN);
await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "storyline-tracking-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

// --- Upload: an LMS publish now opens on index_lms.html (the page with Storyline's SCORM driver).
const upload = async (version) => (await page.request.post(`${base}/api/storyline?name=sim.zip`, { data: Buffer.from(zipFor(version)), headers: { "content-type": "application/zip" } }));
const up = await upload("1.2");
const pkg = await up.json();
const pkg2004 = await (await upload("2004")).json();
check(up.ok() && /\/index_lms\.html$/.test(pkg.src ?? ""), `an LMS publish opens on index_lms.html (${pkg.src})`);
const served = await (await page.request.get(base + pkg.src)).text();
check(served.indexOf("data-cf-storyline-bridge") > 0 && served.indexOf("data-cf-storyline-bridge") < served.indexOf("lms/scormdriver.js"), "served pages carry the bridge before Storyline's driver");
const js = await page.request.get(base + pkg.src.replace("index_lms.html", "lms/scormdriver.js"));
check(!(await js.text()).includes("cf-storyline-bridge"), "other files are served untouched");

const course = await call("create_course", {
  title: TITLE,
  lessons: [
    { title: "Intro", blocks: [{ type: "text", variant: "heading-paragraph", content: { heading: "Before", body: "<p>Read this first.</p>" } }] },
    { title: "Practice", blocks: [{ type: "storyline", content: { title: "Simulation", package: { src: pkg.src, name: "sim.zip" }, aspect: "fixed", height: 320 } }] },
  ],
});
const full = await call("get_course", { course_id: course.id, detail: "full" });
const blockId = full.lessons[1].blocks[0].id;
let v = await call("validate_course", { course_id: course.id });
await call("update_course", { course_id: course.id, tracking: { completeBy: "storyline", report: "passed-failed", hideCover: true } });
v = await call("validate_course", { course_id: course.id });
check(!JSON.stringify(v).includes("tracking-storyline"), "validation is happy with a Storyline block deciding");
const t = (await call("get_course", { course_id: course.id, detail: "full" })).tracking;
check(t.completeBy === "storyline", `tracking saved: ${JSON.stringify(t)}`);

// --- The editor's tracking dialog offers the block.
await page.goto(`${base}/courses/${course.id}`);
await page.getByRole("button", { name: /Export/ }).first().click();
// "LMS package…" (not "LMS link (LTI)…", which comes first in the menu).
await page.getByRole("menuitem", { name: /LMS package/ }).click();
const by = page.locator("#t-by");
await by.waitFor({ timeout: 10000 }).catch(() => {});
if (await by.isVisible().catch(() => false)) {
  check((await by.inputValue()) === "storyline" && (await page.locator("#t-storyline option").count()) === 1, "Export for an LMS shows 'A Storyline block' and lists it");
  await page.keyboard.press("Escape");
} else check(false, "Export for an LMS dialog opened");

// --- Run the exported package in the strict LMS.
const exportOf = async (format) => unzipSync(new Uint8Array(await (await page.request.get(`${base}/api/courses/${course.id}/export?format=${format}`)).body()));
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", woff2: "font/woff2", webp: "image/webp", xml: "application/xml", json: "application/json" };
async function run(format, flavor, src) {
  await call("update_block", { course_id: course.id, block_id: blockId, content: { package: { src, name: "sim.zip" } } });
  const files = await exportOf(format);
  const inner = Object.keys(files).find((f) => f.endsWith("/index_lms.html"));
  check(!!inner && new TextDecoder().decode(files[inner]).includes("data-cf-storyline-bridge"), `${format}: the package's Storyline pages carry the bridge`);
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await c.route("http://lms.test/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/lms.html")
      return route.fulfill({ contentType: "text/html", body: `<!doctype html><html><head><script>window.__flavor=${JSON.stringify(flavor)};window.__stored={}</script><script src="/scorm-lms.js"></script></head><body style="margin:0"><iframe id="sco" src="/pkg/index.html" style="width:100%;height:900px;border:0"></iframe></body></html>` });
    if (url.pathname === "/scorm-lms.js") return route.fulfill({ contentType: "text/javascript", body: readFileSync(new URL("./lms/scorm-lms.js", import.meta.url)) });
    if (url.pathname.startsWith("/pkg/")) {
      const f = files[decodeURIComponent(url.pathname.slice(5))];
      return f ? route.fulfill({ contentType: TYPES[url.pathname.split(".").pop()] ?? "application/octet-stream", body: Buffer.from(f) }) : route.fulfill({ status: 404, body: "" });
    }
    return route.fulfill({ status: 404, body: "" });
  });
  const p = await c.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("http://lms.test/lms.html");
  const player = p.frameLocator("#sco");
  const status = () => p.evaluate((two) => (two ? `${window.__dm["cmi.completion_status"]}/${window.__dm["cmi.success_status"]}` : window.__dm["cmi.core.lesson_status"]), flavor === "2004");
  const score = () => p.evaluate((two) => window.__dm[two ? "cmi.score.raw" : "cmi.core.score.raw"], flavor === "2004");

  // Both lessons viewed, but the Storyline content hasn't reported: not finished.
  await player.locator(".cf-lesson-header__title", { hasText: "Intro" }).waitFor();
  await player.locator(".cf-next").click();
  await player.locator(".cf-lesson-header__title", { hasText: "Practice" }).waitFor();
  const sim = player.frameLocator("iframe[title='Simulation']");
  await sim.locator("#out", { hasText: "connected" }).waitFor({ timeout: 15000 });
  check((await sim.locator("#out").textContent()).includes(flavor === "2004" ? "connected 2004 status=unknown" : "connected 1.2 status=not attempted"), `${format}: Storyline's driver found the bridge's SCORM ${flavor} API`);
  await p.waitForTimeout(600);
  check(!/passed|completed/.test(await status()), `${format}: viewing every lesson isn't enough (${await status()})`);

  // A forged result from outside the Storyline frame is ignored.
  await p.evaluate(() => document.getElementById("sco").contentWindow.postMessage({ type: "cf-storyline-result", completed: true, success: "passed", score: 100 }, "*"));
  await p.waitForTimeout(600);
  check(!/passed/.test(await status()), `${format}: a forged message from another window is ignored`);

  await sim.getByRole("button", { name: "Finish badly" }).click();
  await p.waitForFunction((two) => (two ? window.__dm["cmi.success_status"] === "failed" : window.__dm["cmi.core.lesson_status"] === "failed"), flavor === "2004", { timeout: 8000 }).catch(() => {});
  check(/failed/.test(await status()) && (await score()) === "40", `${format}: a failing Storyline result reports failed, score 40 (${await status()}, ${await score()})`);

  await sim.getByRole("button", { name: "Finish well" }).click();
  await p.waitForFunction((two) => (two ? window.__dm["cmi.success_status"] === "passed" : window.__dm["cmi.core.lesson_status"] === "passed"), flavor === "2004", { timeout: 8000 }).catch(() => {});
  check(/passed/.test(await status()) && (await score()) === "90", `${format}: a passing retry reports passed, score 90 (${await status()}, ${await score()})`);
  const violations = await p.evaluate(() => window.__violations);
  check(violations.length === 0 && errors.length === 0, `${format}: no data-model violations or page errors ${JSON.stringify([...violations, ...errors]).slice(0, 300)}`);
  await c.close();
}
await run("scorm12", "1.2", pkg.src);
await run("scorm2004", "2004", pkg2004.src);

await call("delete_course", { course_id: course.id, confirm_title: TITLE });
await mcp.close();
await page.goto(base + "/settings/connections");
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
await browser.close();
void blockId;
console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exitCode = failures ? 1 : 0;
