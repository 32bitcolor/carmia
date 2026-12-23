// Live packages (Phase 5 step 6): an agent creates a SCORM 1.2 live package over
// MCP; it's served by a strict SCORM LMS on another origin (http://lms.test) and
// loads the course and player from the studio. A learner views a lesson and exits;
// the course changes (a lesson inserted before it, a heading rewritten) and the
// update is published; on relaunch the learner sees the new version and their
// progress follows the lesson that moved. Then the studio dialog (list, publish,
// create, turn off), the "withdrawn" and offline messages, and axe on the dialog.
// Needs studio :3100 + collab :3200 and the export player built. Usage: node tests/live.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); // Unique names: the test server is shared.
const run = Date.now(); const tokenName = `Live e2e ${run}`;
await page.fill("#t-name", tokenName); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "live-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

const TITLE = `Live package e2e ${run}`;
const text = (heading, body) => ({ type: "text", variant: "heading-paragraph", content: { heading, body: `<p>${body}</p>` } });
const course = await call("create_course", {
  title: TITLE,
  lessons: [
    { title: "One", blocks: [text("First version", "Read this.")] },
    { title: "Two", blocks: [text("Second", "And this.")] },
  ],
});

/* ------------------------------------------------------------ the package */
const created = await call("create_live_package", { course_id: course.id, standard: "scorm12" });
check(created.version === 1 && /\/live\/.+\?sig=/.test(created.download_url), "create_live_package returns a signed download link");
const dl = await fetch(created.download_url); // no cookies: the signature is the credential
check(dl.ok, `signed download works without a session (${dl.status})`);
const files = unzipSync(new Uint8Array(await dl.arrayBuffer()));
check(Object.keys(files).sort().join() === "imsmanifest.xml,index.html", `the package is just the shim and the manifest (${Object.keys(files).join(", ")})`);
const shim = new TextDecoder().decode(files["index.html"]);
check(!shim.includes("First version") && !shim.includes('id="cf-course"') && /\/api\/live\/[\w-]+\/course/.test(shim), "index.html holds no course content, only the live URL");
check(new TextDecoder().decode(files["imsmanifest.xml"]).includes('<file href="index.html"/>'), "imsmanifest.xml lists index.html");
const liveUrl = shim.match(/"(http[^"]+\/api\/live\/[\w-]+\/course)"/)[1];

await fetch(liveUrl.replace(/\/course$/, "/events"), { method: "POST", body: "{}" }); // compile the dev route now, so the player's last message isn't racing a cold start

const DM = { "cmi.core.lesson_status": "not attempted", "cmi.core.entry": "ab-initio", "cmi.core.student_name": "Lovelace, Ada", "cmi.core.lesson_mode": "normal", "cmi.interactions._count": "0" };
/** A strict SCORM 1.2 LMS at http://lms.test serving the package; the course itself comes from the studio. */
async function launch(stored, { offline = false } = {}) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  // The studio stands in as http://cf.test: Chrome won't let a public page (the LMS) call localhost
  // (Private Network Access). Still cross-origin, so the CORS headers are really checked.
  await c.route("http://cf.test/**", async (route) => {
    if (offline) return route.abort("internetdisconnected");
    const u = new URL(route.request().url());
    try {
      const res = await route.fetch({ url: base + u.pathname + u.search });
      const type = res.headers()["content-type"] ?? "";
      const body = /json|css|javascript/.test(type) ? Buffer.from((await res.text()).split(base).join("http://cf.test")) : await res.body();
      return await route.fulfill({ status: res.status(), headers: res.headers(), body });
    } catch {
      return; // the page closed mid-request
    }
  });
  const shell = `<!doctype html><html><head><title>LMS</title><script>window.__flavor="1.2";window.__stored=${JSON.stringify(stored)}</script><script src="/scorm-lms.js"></script></head><body style="margin:0"><iframe id="sco" src="/pkg/index.html" style="width:100%;height:900px;border:0"></iframe></body></html>`;
  await c.route("http://lms.test/**", (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/lms.html") return route.fulfill({ contentType: "text/html", body: shell });
    if (p === "/scorm-lms.js") return route.fulfill({ contentType: "text/javascript", body: readFileSync(new URL("./lms/scorm-lms.js", import.meta.url)) });
    if (p === "/pkg/index.html") return route.fulfill({ contentType: "text/html", body: new TextDecoder().decode(files["index.html"]).split(base).join("http://cf.test") });
    return route.fulfill({ status: 404, body: "" });
  });
  const p = await c.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && !/favicon|status of 404/.test(m.text()) && errors.push(m.text()));
  await p.goto("http://lms.test/lms.html");
  return { c, p, f: p.frameLocator("#sco"), errors };
}
const finish = async (s) => {
  await s.f.locator(".cf-sidebar").getByRole("button", { name: "Exit course" }).click();
  await s.p.waitForFunction(() => window.__finished === true, null, { timeout: 5000 });
  return s.p.evaluate(() => ({ dm: window.__dm, violations: window.__violations }));
};

// Session 1: lesson One, then exit.
let s = await launch(DM);
await s.f.getByRole("button", { name: /Start course/ }).click();
await s.f.getByRole("heading", { name: "First version" }).waitFor();
check(true, "the live package launches inside the LMS and shows the course");
const look = await s.f.locator(".cf-lesson-header__title").evaluate(async (e) => {
  await document.fonts.ready;
  return { font: getComputedStyle(e).fontFamily.split(",")[0], styled: !!document.querySelector(".cf-theme"), loaded: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family) };
});
check(look.styled && look.loaded.length > 0, `the player's styles and web fonts load cross-origin (heading in ${look.font}; loaded: ${[...new Set(look.loaded)].join(", ")})`);
await s.f.locator("body").evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await s.f.locator(".cf-lesson-link[aria-current] .cf-ring__check").waitFor();
let r = await finish(s);
check(r.violations.length === 0, `strict SCORM runtime: no violations${r.violations.length ? `: ${r.violations.slice(0, 3).join("; ")}` : ""}`);
check(r.dm["cmi.core.lesson_status"] === "incomplete" && r.dm["cmi.core.exit"] === "suspend", `session 1 reported incomplete, suspended (${r.dm["cmi.core.lesson_status"]})`);
check(s.errors.length === 0, `no page errors${s.errors.length ? `: ${s.errors[0]}` : ""}`);
await new Promise((r) => setTimeout(r, 500));
await s.c.close();

// Suite step 5: the player reported this launch, anonymously, to the course server.
{
  let res = null;
  for (let i = 0; i < 20 && !res; i++) {
    res = (await call("list_live_packages", { course_id: course.id }))[0]?.results;
    if (!res) await new Promise((r) => setTimeout(r, 250));
  }
  check(res?.launches_reported === 1 && res.finished === 0 && res.passed === 0, `the player reported session 1 as in progress (${JSON.stringify(res)})`);
  const ev = liveUrl.replace(/\/course$/, "/events");
  const post = (body, url = ev) => fetch(url, { method: "POST", headers: { "content-type": "text/plain" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const ok = await post({ session: "e2e-session-0001", status: "passed", progress: 1, score: 90 });
  check(ok.status === 204 && ok.headers.get("access-control-allow-origin") === "*", `events accepts a report with CORS (${ok.status})`);
  await post({ session: "e2e-session-0001", status: "incomplete", progress: 0.2 }); // late and out of order
  await post({ session: "e2e-session-0002", status: "failed", progress: 1, score: 40 });
  const after = (await call("list_live_packages", { course_id: course.id }))[0].results;
  check(after.launches_reported === 3 && after.finished === 2 && after.passed === 1 && after.failed === 1 && after.average_score === 65, `results roll up and a late message doesn't un-pass a launch (${JSON.stringify(after)})`);
  check((await post("not json")).status === 400 && (await post({ session: "x", status: "passed", progress: 1 })).status === 400 && (await post({ session: "e2e-session-0003", status: "bogus", progress: 1 })).status === 400, "events rejects bad bodies");
  check((await post({ session: "e2e-session-0004", status: "completed", progress: 7, score: 900 })).status === 204, "events clamps out-of-range numbers instead of failing");
  const clamped = (await call("list_live_packages", { course_id: course.id }))[0].results;
  check(clamped.launches_reported === 4 && clamped.finished === 3, "the clamped report counted as finished");
  check((await post({ session: "e2e-session-0005", status: "passed", progress: 1 }, ev.replace(/\/live\/[\w-]+\//, "/live/aaaaaaaaaaaaaaaaaaaa/"))).status === 404, "events for an unknown token is 404");
  check((await fetch(ev, { method: "OPTIONS" })).status === 204, "events answers CORS preflight");
}

// The course changes: a new lesson goes in front of One, and One's heading is rewritten. Publish.
await call("add_lesson", { course_id: course.id, position: 0, lesson: { title: "Zero", blocks: [text("Welcome", "New first lesson.")] } });
await call("find_replace", { course_id: course.id, find: "First version", replace: "Second version" });
const before = await (await fetch(liveUrl)).json();
check(before.version === 1 && JSON.stringify(before.course).includes("First version"), "until published, learners keep getting version 1");
const [pkg] = await call("list_live_packages", { course_id: course.id });
const pub = await call("publish_live_package", { course_id: course.id, package_id: pkg.id });
check(pub.version === 2, "publish_live_package → version 2");

// Session 2: resume. The new heading shows, and One is still done even though it moved.
const stored = Object.fromEntries(Object.entries(r.dm).filter(([k]) => !/exit|session_time/.test(k)));
stored["cmi.core.entry"] = "resume";
s = await launch(stored);
await s.f.getByRole("button", { name: /Resume course/ }).click();
await s.f.locator(".cf-lesson-link").nth(2).waitFor();
const resumedAt = await s.f.locator(".cf-lesson-header__title").textContent();
check(resumedAt === "Zero", `resume goes to the first unfinished lesson: the new one (${resumedAt})`);
const done = await s.f.locator(".cf-lesson-link").evaluateAll((els) => els.map((e) => `${e.textContent.replace(/\s+/g, " ").trim()}:${!!e.querySelector(".cf-ring__check")}`));
// By position, One's old slot (0) would now be Zero, and One would show as unfinished.
check(done.length === 3 && /One.*:true/.test(done[1]) && /Two.*:false/.test(done[2]), `progress follows the moved lesson (${done.join(" | ")})`);
await s.f.locator(".cf-lesson-link", { hasText: "One" }).click();
await s.f.getByRole("heading", { name: "Second version" }).waitFor();
check(true, "the relaunch shows the published update");
r = await finish(s);
check(r.violations.length === 0 && s.errors.length === 0, "session 2: no runtime violations or page errors");
await s.c.close();

/* ------------------------------------------------------------ the studio */
page.on("dialog", (d) => d.accept());
await page.goto(`${base}/courses/${course.id}`);
await page.getByRole("button", { name: "Export" }).click();
await page.getByRole("menuitem", { name: /LMS package/ }).click();
const dialog = page.getByRole("dialog", { name: "Export for an LMS" });
await dialog.getByText("Live package", { exact: true }).click();
const row = dialog.locator("li", { hasText: "SCORM 1.2" }).first();
await row.getByText(/version 2/).waitFor();
check(/[2-9] launches/.test(await row.textContent()), `the dialog lists the package: ${(await row.locator("p").nth(1).textContent()).trim()}`);
const axe = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(TAGS).analyze();
check(axe.violations.length === 0, `axe: live package dialog${axe.violations.length ? ` (${axe.violations.map((v) => v.id + ": " + v.nodes.map((n) => n.html.slice(0, 90)).join(" | ")).join(", ")})` : ""}`);
await call("find_replace", { course_id: course.id, find: "Second version", replace: "Third version" });
await row.getByRole("button", { name: "Publish update" }).click();
await dialog.getByRole("status").filter({ hasText: "version 3" }).waitFor();
check(((await (await fetch(liveUrl)).json()).course.lessons[1].blocks[0].content.heading) === "Third version", "Publish update in the dialog publishes version 3");

// "Tell learners about updates": a learner whose progress was saved on version 2 is told about version 3.
await row.getByLabel("Tell learners about updates").click();
await dialog.getByRole("status").filter({ hasText: "next launch" }).waitFor();
await row.locator("input[type=checkbox]:checked").first().waitFor();
check(((await (await fetch(liveUrl)).json()).live?.notify) === true, "the launch carries the notify option");
const stored3 = Object.fromEntries(Object.entries(r.dm).filter(([k]) => !/exit|session_time/.test(k)));
stored3["cmi.core.entry"] = "resume";
s = await launch(stored3);
await s.f.getByText("This course has been updated since your last visit.").waitFor({ timeout: 15000 }).catch(() => check(false, "update notice shown"));
check(true, "a returning learner sees the update notice");
// Let the cover's entrance finish (axe reads a title that is still fading in as low contrast).
await s.f.locator(".cf-cover__title").evaluate((e) => new Promise((r) => { const t = setInterval(() => getComputedStyle(e).opacity === "1" && (clearInterval(t), r()), 100); setTimeout(() => (clearInterval(t), r()), 5000); })).catch(() => undefined);
// (frame-title and html-has-lang would flag this test's stand-in LMS page, not the course.)
const axeU = await new AxeBuilder({ page: s.p }).withTags(TAGS).disableRules(["frame-title", "html-has-lang"]).analyze();
check(axeU.violations.length === 0, `axe: update notice${axeU.violations.length ? ` (${axeU.violations.map((v) => v.id).join(", ")})` : ""}`);
await s.c.close();

// Create a cmi5 one from the dialog: it downloads straight away.
await dialog.getByText("cmi5", { exact: true }).click();
const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Create live package" }).click()]);
check(/-cmi5-live\.zip$/.test(download.suggestedFilename()), `Create live package downloads ${download.suggestedFilename()}`);
await dialog.locator("li", { hasText: "cmi5" }).waitFor();
const zip = unzipSync(new Uint8Array(readFileSync(await download.path())));
check(!!zip["cmi5.xml"] && !!zip["index.html"], "the cmi5 live package has cmi5.xml and the shim");

// Turn the SCORM one off: launches now say the course was withdrawn.
await row.getByRole("button", { name: "Turn off" }).click();
await row.getByText(/turned off/).waitFor();
s = await launch(DM);
await s.f.getByRole("alert").waitFor();
check(/withdrawn/.test(await s.f.getByRole("alert").textContent()), "a turned-off package tells learners the course was withdrawn");
await s.c.close();
const gone = await fetch(liveUrl);
check(gone.status === 410 && gone.headers.get("access-control-allow-origin") === "*", `the live URL answers 410 with CORS (${gone.status})`);

// Can't reach the server: a plain message and a retry button.
s = await launch(DM, { offline: true });
await s.f.getByRole("alert").waitFor();
check(/internet connection/.test(await s.f.getByRole("alert").textContent()) && (await s.f.getByRole("button", { name: "Try again" }).count()) === 1, "offline launch explains and offers Try again");
await s.c.close();

await call("delete_course", { course_id: course.id, confirm_title: TITLE });
await mcp.close();
await page.goto(base + "/settings/connections"); await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
await browser.close();
