// LMS conformance harness (Phase 4 exit criterion, local part).
//   SCORM 1.2 and 2004: a strict runtime (tests/lms/scorm-lms.js) validates every call.
//   xAPI and cmi5: a real LRS (SQL LRS on :8090); this script plays the LMS/launcher,
//   then checks the stored statements against the cmi5 rules.
// Each package is built by the studio, unzipped, served at http://lms.test/pkg/, and
// taken by a "learner": fail the quiz, exit, relaunch, retry the missed question, pass.
// Needs: studio :3100, collab :3200, LRS :8090 (see docs/DEVELOPING.md). Usage: node tests/lms.e2e.mjs
// Against a hosted studio (STUDIO_URL, STUDIO_EMAIL, STUDIO_PASSWORD) the SCORM parts run as they are; the xAPI
// and cmi5 parts need the LRS on this machine and are skipped, with the reason, when it isn't running.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const LRS = process.env.LRS_URL ?? "http://127.0.0.1:8090/xapi/";
const LRS_AUTH = `Basic ${Buffer.from(process.env.LRS_CREDS ?? "cfkey:cfsecret").toString("base64")}`;
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(base);
const stamp = Date.now().toString(36);
const only = process.argv[2];
// Locally the LRS is part of the setup (a missing one fails the run); against a hosted studio it's optional.
const lrsUp = local || (await fetch(LRS + "about").then((r) => r.ok, () => false));
const lrsSkipped = (what) => (lrsUp ? false : (console.log(`- ${what} skipped: no LRS at ${LRS} (start SQL LRS on this machine to include it)`), true));
let failures = 0;
let lmsRequests = 0;
const check = (ok, msg) => { console.log(`  ${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };

const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
await page.goto(base + "/login"); await page.fill("#email", email); await page.fill("#password", password); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
const TOKEN_NAME = `LMS e2e ${stamp}`;
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN_NAME); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "lms-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

// Courses this run made, deleted at the end however it ends.
const made = [];
const TITLE = `LMS conformance ${stamp}`;
const course = await call("create_course", {
  title: TITLE,
  description: "<p>Two lessons and a quiz.</p>",
  lessons: [
    { title: "One", blocks: [{ type: "text", variant: "heading-paragraph", content: { heading: "First", body: "<p>Read this.</p>" } }] },
    { title: "Two", blocks: [{ type: "text", variant: "heading-paragraph", content: { heading: "Second", body: "<p>And this.</p>" } }] },
    { title: "Quiz", type: "quiz", quiz: { passingScore: 100, shuffleAnswers: false, questions: [
      { id: "qa", kind: "single", question: "<p>Which is right?</p>", choices: [{ id: "r", text: "<p>Right</p>", correct: true }, { id: "w", text: "<p>Wrong</p>" }] },
      { id: "qb", kind: "matching", question: "<p>Match them.</p>", pairs: [{ id: "p1", prompt: "Cat", match: "Meow" }, { id: "p2", prompt: "Dog", match: "Woof" }] },
    ] } },
  ],
});
made.push([course.id, TITLE]);
try {
  await call("update_course", { course_id: course.id, tracking: { completeBy: "quiz", report: "passed-failed" } });
  const stored = (await call("get_course", { course_id: course.id, detail: "full" })).tracking;
  check(stored?.completeBy === "quiz" && stored?.report === "passed-failed", `tracking saved: ${JSON.stringify(stored)}`);

  async function getPackage(format) {
    const r = await page.request.get(`${base}/api/courses/${course.id}/export?format=${format}`);
    if (!r.ok()) throw new Error(`export ${format}: ${r.status()} ${await r.text()}`);
    return unzipSync(new Uint8Array(await r.body()));
  }
  const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", woff2: "font/woff2", webp: "image/webp", jpg: "image/jpeg", xml: "application/xml", json: "application/json" };

  /** Serve the package and the LMS shell from http://lms.test (a fresh context per launch, like a new browser session). */
  async function launch(files, { shell, iframeSrc, fetchToken }) {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const close = c.close.bind(c);
    // Give keepalive requests from the closing page a moment to reach the LRS, like a real browser would.
    c.close = async () => (await new Promise((r) => setTimeout(r, 500)), close());
    let fetched = 0;
    let prefsRead = false;
    let firstStatementAfterPrefs;
    // A LearnUpon-style LRS on another origin (CORS allowed). Like LearnUpon's tincan_api it only
    // accepts requests carrying the launch's extra parameters (lup_tincandata_id, slt…), and an
    // array of statements breaks it (a 500 without CORS headers, so a network error to the page).
    await c.route("http://lrs.other.test/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, x-experience-api-version", "access-control-allow-methods": "GET, POST, PUT, OPTIONS" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      if (url.searchParams.get("lup_tincandata_id") !== "777" || url.searchParams.get("slt") !== "s3ss10n") return route.fulfill({ status: 401, headers: cors, json: { success: false, error_code: "006" } });
      if ((req.postData() ?? "").trimStart().startsWith("[")) return route.abort("failed");
      for (const k of ["enroll_id", "course_id", "component_id", "lup_tincandata_id", "slt", "lv"]) url.searchParams.delete(k);
      lmsRequests++;
      try {
        const r = await fetch(LRS + url.pathname.replace(/^\/tincan_api\//, "") + url.search, { method: req.method(), headers: { Authorization: req.headers()["authorization"], "X-Experience-API-Version": "1.0.3", ...(req.postData() ? { "Content-Type": "application/json" } : {}) }, body: req.postData() ?? undefined });
        return await route.fulfill({ status: r.status, headers: { ...cors, "content-type": r.headers.get("content-type") ?? "application/json" }, body: Buffer.from(await r.arrayBuffer()) });
      } catch {
        return; // the page closed mid-request
      }
    });
    await c.route("http://lms.test/**", async (route) => {
      const url = new URL(route.request().url());
      // The LRS, proxied through the LMS origin (browsers block public pages from calling loopback addresses).
      if (url.pathname.startsWith("/lrs/")) {
        // cmi5 §11 (enforced by SCORM Cloud): learner preferences are read before the first statement.
        if (url.pathname.endsWith("/agents/profile") && url.searchParams.get("profileId") === "cmi5LearnerPreferences") prefsRead = true;
        if (url.pathname.endsWith("/statements") && route.request().method() === "POST" && firstStatementAfterPrefs === undefined) firstStatementAfterPrefs = prefsRead;
        try {
          const r = await route.fetch({ url: LRS.replace(/xapi\/$/, "") + url.pathname.slice(5) + url.search });
          return await route.fulfill({ response: r });
        } catch {
          return; // the page (and its context) closed mid-request
        }
      }
      if (url.pathname === "/lms.html") return route.fulfill({ contentType: "text/html", body: shell });
      if (url.pathname === "/scorm-lms.js") return route.fulfill({ contentType: "text/javascript", body: readFileSync(new URL("./lms/scorm-lms.js", import.meta.url)) });
      if (url.pathname === "/returned.html") return route.fulfill({ contentType: "text/html", body: "<h1>Back in the LMS</h1>" });
      if (url.pathname === "/fetch") {
        fetched++;
        if (route.request().method() !== "POST") return route.fulfill({ status: 405, body: "" });
        return route.fulfill({ json: fetched === 1 ? { "auth-token": fetchToken } : { "error-code": "1", "error-text": "already used" } });
      }
      if (url.pathname.startsWith("/pkg/")) {
        const f = files[decodeURIComponent(url.pathname.slice(5))];
        if (!f) return route.fulfill({ status: 404, body: "not in package" });
        return route.fulfill({ contentType: TYPES[url.pathname.split(".").pop()] ?? "application/octet-stream", body: Buffer.from(f) });
      }
      return route.fulfill({ status: 404, body: "" });
    });
    const p = await c.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    // (A first launch's state lookup is a 404 by design; browsers log it.)
    p.on("console", (m) => m.type() === "error" && !/favicon|status of 404/.test(m.text()) && errors.push(m.text()));
    await p.goto("http://lms.test/lms.html");
    const course = p.frameLocator("#sco");
    return { c, p, course, errors, fetchCount: () => fetched, prefsFirst: () => firstStatementAfterPrefs, iframeSrc };
  }
  const shellFor = (src, head = "") => `<!doctype html><html><head><title>LMS</title>${head}</head><body style="margin:0"><iframe id="sco" src="${src}" style="width:100%;height:900px;border:0"></iframe></body></html>`;

  /** First session: both lessons, then fail the quiz (1 of 2 right), then Exit. */
  async function sessionOne(f) {
    await f.getByRole("button", { name: /Start course/ }).click();
    for (const title of ["One", "Two"]) {
      await f.locator(".cf-lesson-header__title", { hasText: title }).waitFor();
      await f.locator(".cf-next").waitFor();
      await f.locator("body").evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await f.locator(".cf-lesson-link[aria-current] .cf-ring__check").waitFor(); // lesson marked complete
      await f.locator(".cf-next").click();
    }
    await f.getByRole("button", { name: "Start quiz" }).click();
    await f.locator(".cf-choice", { hasText: "Right" }).click();
    await f.getByRole("button", { name: "Submit" }).click();
    await f.getByRole("button", { name: "Next question" }).click();
    await f.locator(".cf-quiz__progress-label", { hasText: "Question 2" }).waitFor();
    await f.locator(".cf-match select").nth(0).selectOption({ label: "Woof" });
    await f.locator(".cf-match select").nth(1).selectOption({ label: "Meow" });
    await f.getByRole("button", { name: "Submit" }).click();
    await f.getByRole("button", { name: "See results" }).click();
    await f.getByRole("heading", { name: "Not quite there yet" }).waitFor();
  }
  /** Second session: resume, go to the quiz, retry only the missed question, pass. */
  async function sessionTwo(f) {
    await f.getByRole("button", { name: /Resume course|Review course/ }).click();
    await f.locator(".cf-lesson-link", { hasText: "Quiz" }).click();
    await f.getByRole("heading", { name: "Not quite there yet" }).waitFor();
    await f.getByRole("button", { name: /Retry 1 missed question/ }).click();
    await f.locator(".cf-quiz__progress-label", { hasText: "Question 1 of 1" }).waitFor();
    await f.locator(".cf-match select").nth(0).selectOption({ label: "Meow" });
    await f.locator(".cf-match select").nth(1).selectOption({ label: "Woof" });
    await f.getByRole("button", { name: "Submit" }).click();
    await f.getByRole("button", { name: "See results" }).click();
    await f.getByRole("heading", { name: /You passed/ }).waitFor();
  }
  const exit = (f) => f.locator(".cf-sidebar").getByRole("button", { name: "Exit course" }).click();

  /* ------------------------------------------------------------------ SCORM */

  // SCORM 2004 editions (Rise offers 2nd, 3rd and 4th): the manifest declares the one chosen.
  if (!only || only === "scorm2004") {
    for (const [edition, version] of [["3rd", "2004 3rd Edition"], ["2nd", "CAM 1.3"]]) {
      await call("update_course", { course_id: course.id, tracking: { scormEdition: edition } });
      const m = new TextDecoder().decode((await getPackage("scorm2004"))["imsmanifest.xml"]);
      check(m.includes(`<schemaversion>${version}</schemaversion>`), `SCORM 2004 ${edition} edition: manifest declares ${version}`);
    }
    await call("update_course", { course_id: course.id, tracking: { scormEdition: "4th" } });
  }

  for (const [format, flavor] of [["scorm12", "1.2"], ["scorm2004", "2004"]]) {
    if (only && only !== format) continue;
    console.log(`\n${format}`);
    const files = await getPackage(format);
    const embedded = JSON.parse(new TextDecoder().decode(files["index.html"]).match(/<script id="cf-course" type="application\/json">([\s\S]*?)<\/script>/)[1]).course;
    check(embedded.tracking?.completeBy === "quiz", `package carries the tracking settings (${JSON.stringify(embedded.tracking)})`);
    const manifest = new TextDecoder().decode(files["imsmanifest.xml"]);
    check(manifest.includes(flavor === "1.2" ? "<schemaversion>1.2</schemaversion>" : "<schemaversion>2004 4th Edition</schemaversion>") && manifest.includes('href="index.html"'), "imsmanifest.xml: schema version and launch file");
    check(Object.keys(files).filter((f) => f !== "imsmanifest.xml").every((f) => manifest.includes(`href="${f}"`)), "imsmanifest.xml lists every file in the package");
    const k = flavor === "1.2"
      ? { status: "cmi.core.lesson_status", raw: "cmi.core.score.raw", entry: "cmi.core.entry", exit: "cmi.core.exit", fresh: { "cmi.core.lesson_status": "not attempted", "cmi.core.entry": "ab-initio", "cmi.core.student_name": "Lovelace, Ada", "cmi.core.lesson_mode": "normal", "cmi.interactions._count": "0" } }
      : { status: "cmi.success_status", raw: "cmi.score.raw", entry: "cmi.entry", exit: "cmi.exit", fresh: { "cmi.completion_status": "not attempted", "cmi.success_status": "unknown", "cmi.entry": "ab-initio", "cmi.learner_name": "Lovelace, Ada", "cmi.mode": "normal", "cmi.interactions._count": "0" } };

    // Session 1
    let s = await launch(files, { shell: shellFor("/pkg/index.html", `<script>window.__flavor=${JSON.stringify(flavor)};window.__stored=${JSON.stringify(k.fresh)}</script><script src="/scorm-lms.js"></script>`) });
    await sessionOne(s.course);
    await exit(s.course);
    await s.p.waitForFunction(() => window.__finished === true, null, { timeout: 5000 });
    let dm = await s.p.evaluate(() => window.__dm);
    let violations = await s.p.evaluate(() => window.__violations);
    check(violations.length === 0, `session 1: strict runtime saw no violations${violations.length ? `: ${violations.slice(0, 4).join("; ")}` : ""}`);
    check(dm[k.status] === "failed" && dm[k.raw] === "50", `session 1: ${k.status}=${dm[k.status]}, score ${dm[k.raw]} (expected failed, 50)`);
    if (flavor === "2004") check(dm["cmi.completion_status"] === "completed" && dm["cmi.progress_measure"] === "1.00", `completion ${dm["cmi.completion_status"]}, progress ${dm["cmi.progress_measure"]}`);
    check(dm[k.exit] === "suspend", `exit=suspend so the LMS resumes the attempt (got "${dm[k.exit]}")`);
    check(dm["cmi.interactions._count"] === "2", `2 interactions recorded (got ${dm["cmi.interactions._count"]})`);
    const resp = flavor === "1.2" ? "student_response" : "learner_response";
    check(dm[`cmi.interactions.1.type`] === "matching" && dm[`cmi.interactions.1.${resp}`] === (flavor === "1.2" ? "1.b,2.a" : "1[.]b[,]2[.]a") && dm[`cmi.interactions.1.result`] === (flavor === "1.2" ? "wrong" : "incorrect"), `matching interaction: ${dm[`cmi.interactions.1.${resp}`]} / ${dm["cmi.interactions.1.result"]}`);
    check(dm["cmi.suspend_data"].length < 4096, `suspend_data ${dm["cmi.suspend_data"].length} chars (< 4,096)`);
    check(s.errors.length === 0, `no page errors${s.errors.length ? `: ${s.errors[0]}` : ""}`);
    await s.c.close();

    // Session 2: the LMS hands back the stored data model with entry=resume (write-only values aren't kept).
    const stored = Object.fromEntries(Object.entries(dm).filter(([key]) => !/exit|session_time|adl\.nav/.test(key)));
    stored[k.entry] = "resume";
    s = await launch(files, { shell: shellFor("/pkg/index.html", `<script>window.__flavor=${JSON.stringify(flavor)};window.__stored=${JSON.stringify(stored)}</script><script src="/scorm-lms.js"></script>`) });
    await s.course.getByText("Welcome back, Ada.").waitFor();
    await sessionTwo(s.course);
    await exit(s.course);
    await s.p.waitForFunction(() => window.__finished === true, null, { timeout: 5000 });
    dm = await s.p.evaluate(() => window.__dm);
    violations = await s.p.evaluate(() => window.__violations);
    check(violations.length === 0, `session 2: no violations${violations.length ? `: ${violations.slice(0, 4).join("; ")}` : ""}`);
    check(dm[k.status] === "passed" && dm[k.raw] === "100", `session 2: resumed, retried the missed question: ${k.status}=${dm[k.status]}, score ${dm[k.raw]}`);
    check(dm[k.exit] === (flavor === "1.2" ? "" : "normal"), `exit="${dm[k.exit]}" (attempt finished)`);
    check(dm["cmi.interactions._count"] === "3", `3 interactions across both sessions (got ${dm["cmi.interactions._count"]})`);
    await s.c.close();
  }

  /* ---------------------------------------------------------- xAPI and cmi5 */

  async function lrs(path, init = {}) {
    const r = await fetch(LRS + path, { ...init, headers: { Authorization: LRS_AUTH, "X-Experience-API-Version": "1.0.3", "Content-Type": "application/json", ...(init.headers ?? {}) } });
    if (!r.ok && r.status !== 204) throw new Error(`LRS ${path}: ${r.status} ${await r.text()}`);
    return r.status === 204 ? null : r.json();
  }
  async function statementsFor(registration) {
    await new Promise((r) => setTimeout(r, 800)); // keepalive requests from the closed page land
    const out = [];
    let next = `statements?registration=${registration}&ascending=true&limit=500`;
    while (next) {
      const r = await lrs(next.replace(/^\/xapi\//, ""));
      out.push(...r.statements);
      next = r.more || "";
    }
    return out;
  }
  const v = (s) => s.verb.id.split("/").pop();

  if ((!only || only === "xapi") && !lrsSkipped("xAPI")) {
    console.log("\nxapi");
    const files = await getPackage("xapi");
    const tincan = new TextDecoder().decode(files["tincan.xml"]);
    const activityId = tincan.match(/activity id="([^"]+)"/)[1];
    check(/<launch lang="en[^"]*">index.html<\/launch>/.test(tincan), `tincan.xml: activity ${activityId}`);
    const registration = randomUUID();
    const actor = { mbox: ["mailto:ada@example.com"], name: ["Ada Lovelace"], objectType: "Agent" };
    const q = new URLSearchParams({ endpoint: "http://lms.test/lrs/xapi/", auth: LRS_AUTH, actor: JSON.stringify(actor), registration, activity_id: activityId });
    for (const session of [1, 2]) {
      const s = await launch(files, { shell: shellFor(`/pkg/index.html?${q}`) });
      if (session === 1) await sessionOne(s.course);
      else {
        await s.course.getByText("Welcome back, Ada.").waitFor();
        await sessionTwo(s.course);
      }
      await exit(s.course);
      await s.p.waitForTimeout(500);
      check(s.errors.length === 0, `session ${session}: no page errors${s.errors.length ? `: ${s.errors[0]}` : ""}`);
      await s.c.close();
      if (process.env.DEBUG_LMS) console.log("    state:", JSON.stringify(await lrs(`activities/state?${new URLSearchParams({ stateId: "cf-progress", activityId, agent: JSON.stringify({ objectType: "Agent", mbox: "mailto:ada@example.com", name: "Ada Lovelace" }), registration })}`)));
    }
    const st = await statementsFor(registration);
    const verbs = st.map(v);
    console.log(`    ${verbs.join(" → ")}`);
    check(verbs[0] === "initialized" && verbs.includes("resumed"), "initialized, then resumed in session 2");
    check(st.filter((s) => v(s) === "answered").length === 3 && st.find((s) => v(s) === "answered").object.definition.interactionType === "choice", "3 answered statements with interaction definitions");
    check(st.some((s) => v(s) === "failed" && s.object.id === activityId && s.result.score.scaled === 0.5), "course failed at 50% after session 1");
    check(st.some((s) => v(s) === "passed" && s.object.id === activityId && s.result.score.scaled === 1), "course passed at 100% in session 2");
    check(verbs.at(-1) === "terminated" && verbs.includes("suspended"), "suspended at the end of session 1, terminated at the end of session 2");
    check(st.every((s) => s.context?.registration === registration && s.actor.mbox === "mailto:ada@example.com"), "every statement carries the registration and the launch actor");
  }

  if ((!only || only === "learnupon") && !lrsSkipped("LearnUpon (xAPI)")) {
    // LearnUpon's Tin Can launch: the LRS is on another origin, needs the extra launch parameters
    // back on every request, can't take statement arrays, and every launch brings a new
    // registration. Progress must still resume and the result must still land.
    console.log("\nlearnupon (xAPI)");
    const files = await getPackage("xapi");
    const activityId = new TextDecoder().decode(files["tincan.xml"]).match(/activity id="([^"]+)"/)[1];
    const actor = { mbox: ["mailto:grace@example.com"], name: ["Grace Hopper"] };
    const regs = [randomUUID(), randomUUID()];
    for (const [i, registration] of regs.entries()) {
      const q = new URLSearchParams({ endpoint: "http://lrs.other.test/tincan_api/", actor: JSON.stringify(actor), auth: LRS_AUTH, activity_id: activityId, registration, enroll_id: "42", course_id: "7", component_id: "9", lup_tincandata_id: "777", slt: "s3ss10n", lv: "null" });
      const s = await launch(files, { shell: shellFor(`/pkg/index.html?${q}`) });
      if (i === 0) await sessionOne(s.course);
      else {
        await s.course.getByText("Welcome back, Grace.").waitFor();
        await sessionTwo(s.course);
      }
      await exit(s.course);
      await s.p.waitForTimeout(500);
      check(s.errors.length === 0, `session ${i + 1}: no page errors${s.errors.length ? `: ${s.errors[0]}` : ""}`);
      await s.c.close();
    }
    check(lmsRequests > 0, `every LRS request carried the launch's extra parameters (${lmsRequests} accepted)`);
    const st = [...(await statementsFor(regs[0])), ...(await statementsFor(regs[1]))];
    console.log(`    ${st.map(v).join(" → ")}`);
    check(st.some((s) => v(s) === "failed" && s.object.id === activityId) && st.some((s) => v(s) === "resumed" && s.context.registration === regs[1]), "failed in launch 1; resumed under launch 2's new registration");
    check(st.some((s) => v(s) === "passed" && s.object.id === activityId && s.result.score.scaled === 1), "course passed at 100% in launch 2");
  }

  if ((!only || only === "cmi5") && !lrsSkipped("cmi5")) {
    console.log("\ncmi5");
    const files = await getPackage("cmi5");
    const xml = new TextDecoder().decode(files["cmi5.xml"]);
    const auId = xml.match(/<au id="([^"]+)"/)[1];
    check(/moveOn="Passed"/.test(xml) && /masteryScore="1.00"/.test(xml), `cmi5.xml: AU ${auId}, moveOn Passed, masteryScore 1.00`);
    let registration = randomUUID();
    const actor = { objectType: "Agent", account: { homePage: "http://lms.test", name: "ada" }, name: "Ada Lovelace" };
    const sessionIds = [];
    const launchAu = async (mode) => {
      const sessionid = randomUUID();
      sessionIds.push(sessionid);
      const launchData = {
        contextTemplate: { contextActivities: { grouping: [{ objectType: "Activity", id: auId.replace(/\/au$/, "") }] }, extensions: { "https://w3id.org/xapi/cmi5/context/extensions/sessionid": sessionid } },
        launchMode: mode, moveOn: "Passed", masteryScore: 1, returnURL: "http://lms.test/returned.html",
      };
      const sq = new URLSearchParams({ stateId: "LMS.LaunchData", activityId: auId, agent: JSON.stringify(actor), registration });
      await lrs(`activities/state?${sq}`, { method: "POST", body: JSON.stringify(launchData) });
      const q = new URLSearchParams({ endpoint: "http://lms.test/lrs/xapi/", fetch: "http://lms.test/fetch", actor: JSON.stringify(actor), registration, activityId: auId });
      return launch(files, { shell: shellFor(`/pkg/index.html?${q}`), fetchToken: Buffer.from(process.env.LRS_CREDS ?? "cfkey:cfsecret").toString("base64") });
    };

    // Session 1: fail; then (same session) retry and pass. cmi5 allows one judgment per session,
    // so the pass must be reported at the next launch.
    let s = await launchAu("Normal");
    await sessionOne(s.course);
    await s.course.getByRole("button", { name: /Retry 1 missed question/ }).click();
    await s.course.locator(".cf-quiz__progress-label", { hasText: "Question 1 of 1" }).waitFor();
    await s.course.locator(".cf-match select").nth(0).selectOption({ label: "Meow" });
    await s.course.locator(".cf-match select").nth(1).selectOption({ label: "Woof" });
    await s.course.getByRole("button", { name: "Submit" }).click();
    await s.course.getByRole("button", { name: "See results" }).click();
    await s.course.getByRole("heading", { name: /You passed/ }).waitFor();
    await exit(s.course);
    // The AU's own window/frame goes to the returnURL.
    await s.course.getByRole("heading", { name: "Back in the LMS" }).waitFor({ timeout: 5000 }).catch(() => {});
    check(s.p.frames().some((f) => f.url() === "http://lms.test/returned.html"), "Exit sends the AU to the LMS's returnURL");
    // A reload of an ended session (same session id) must send nothing and must not re-use the fetch URL.
    await s.p.reload();
    await s.course.getByText("This session has ended.", { exact: false }).waitFor();
    check(s.fetchCount() === 1, `fetch URL called once in the session (reload reused the token): ${s.fetchCount()}`);
    check(s.prefsFirst() === true, "learner preferences (agent profile) read before the first statement");
    check(s.errors.length === 0, `no page errors${s.errors.length ? `: ${s.errors[0]}` : ""}`);
    await s.c.close();
    // Session 2: nothing new to do; the pass from session 1 is reported now.
    s = await launchAu("Normal");
    await s.course.getByRole("button", { name: /Review course|Resume course/ }).click();
    await exit(s.course);
    await s.course.getByRole("heading", { name: "Back in the LMS" }).waitFor({ timeout: 5000 });
    await s.c.close();
    // Session 3: Browse mode must not judge anything.
    s = await launchAu("Browse");
    await s.course.getByText("Review mode: your progress isn't recorded.").waitFor();
    await s.course.getByRole("button", { name: /Review course|Resume course/ }).click();
    await exit(s.course);
    await s.course.getByRole("heading", { name: "Back in the LMS" }).waitFor({ timeout: 5000 });
    await s.c.close();

    // A second registration: fail → Exit → relaunch → pass. The pass must be reported in session 2,
    // and resuming must not re-send the old failure (that would use up session 2's one judgment).
    const reg1 = registration;
    registration = randomUUID();
    s = await launchAu("Normal");
    await sessionOne(s.course);
    await exit(s.course);
    await s.course.getByRole("heading", { name: "Back in the LMS" }).waitFor({ timeout: 5000 });
    await s.c.close();
    s = await launchAu("Normal");
    await sessionTwo(s.course);
    await exit(s.course);
    await s.course.getByRole("heading", { name: "Back in the LMS" }).waitFor({ timeout: 5000 });
    await s.c.close();
    const st2 = await statementsFor(registration);
    console.log(`    fail-then-pass registration: ${st2.map(v).join(" → ")}`);
    const sess2 = st2.filter((x) => (x.context?.extensions ?? {})["https://w3id.org/xapi/cmi5/context/extensions/sessionid"] === sessionIds.at(-1));
    check(sess2.some((x) => v(x) === "passed") && !sess2.some((x) => v(x) === "failed"), "fail → exit → relaunch → pass: passed reported in session 2, the old failure not re-sent");
    sessionIds.splice(-2, 2);
    registration = reg1;

    const st = await statementsFor(registration);
    console.log(`    ${st.map(v).join(" → ")}`);
    const CMI5 = "https://w3id.org/xapi/cmi5/context/categories/cmi5";
    const MOVEON = "https://w3id.org/xapi/cmi5/context/categories/moveon";
    const cats = (s) => (s.context?.contextActivities?.category ?? []).map((c) => c.id);
    const defined = (s) => cats(s).includes(CMI5);
    const sid = (s) => s.context?.extensions?.["https://w3id.org/xapi/cmi5/context/extensions/sessionid"];
    for (const [i, id] of sessionIds.entries()) {
      const ss = st.filter((s) => sid(s) === id);
      const verbs = ss.map(v);
      check(verbs[0] === "initialized" && defined(ss[0]) && verbs.at(-1) === "terminated" && defined(ss.at(-1)), `session ${i + 1}: initialized first, terminated last (${verbs.join(", ")})`);
      check(ss.filter((s) => defined(s) && ["passed", "failed"].includes(v(s))).length <= 1, `session ${i + 1}: at most one passed/failed`);
    }
    check(st.every((s) => s.context?.registration === registration && sid(s)), "every statement has the registration and a session id");
    check(st.filter((s) => defined(s) && v(s) === "passed").length === 1 && st.filter((s) => defined(s) && v(s) === "completed").length === 1, "exactly one passed and one completed for the registration");
    const passedAt = st.findIndex((s) => defined(s) && v(s) === "passed");
    check(passedAt > -1 && !st.slice(passedAt).some((s) => defined(s) && v(s) === "failed"), "no failed after passed");
    check(st.filter((s) => ["passed", "failed", "completed"].includes(v(s)) && defined(s)).every((s) => cats(s).includes(MOVEON) && s.result?.duration), "passed/failed/completed carry the moveOn category and a duration");
    check(st.filter((s) => defined(s) && !["passed", "failed", "completed"].includes(v(s))).every((s) => !cats(s).includes(MOVEON) && !s.result?.score), "other cmi5 statements have no moveOn category or score");
    check(st.filter((s) => defined(s) && ["passed", "failed"].includes(v(s))).every((s) => (v(s) === "passed" ? s.result.score.scaled >= 1 : s.result.score.scaled < 1) && s.context.extensions["https://w3id.org/xapi/cmi5/context/extensions/masteryscore"] === 1), "scores agree with masteryScore, which is reported in context");
    check(st.filter((s) => !defined(s)).every((s) => !cats(s).includes(MOVEON)), "cmi5-allowed statements (answered, experienced) have neither cmi5 nor moveOn category");
    const browse = st.filter((s) => sid(s) === sessionIds[2]);
    check(browse.every((s) => !["passed", "failed", "completed"].includes(v(s))), "Browse mode: no completed/passed/failed");
  }

  /* ------------------------------------------- Tier-2 question kinds (Phase 5) */

  if (!only || only === "tier2") {
    console.log("\ntier-2 questions");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#cde"/><path d="M200 20 L260 280 H140 Z" fill="#456"/></svg>`;
    const img = { src: `data:image/svg+xml,${encodeURIComponent(svg)}`, alt: "A tall tower" };
    const T2 = `LMS tier-2 ${stamp}`;
    const t2 = await call("create_course", {
      title: T2,
      lessons: [
        { title: "Quiz", type: "quiz", quiz: { passingScore: 100, shuffleAnswers: false, questions: [
          { id: "h", kind: "hotspot", question: "<p>Click the top.</p>", image: img, regions: [{ id: "top", label: "The top", x: 0.3, y: 0, w: 0.4, h: 0.3, correct: true }, { id: "base", label: "The base", x: 0.1, y: 0.7, w: 0.8, h: 0.3 }] },
          { id: "n", kind: "numeric", confidence: true, question: "<p>How tall is it, in meters?</p>", numeric: { answer: 330, tolerance: 10, input: "field", min: 0, max: 1000, step: 1, unit: "m" } },
          { id: "l", kind: "likert", question: "<p>I'd like to visit.</p>", scale: { points: 5, low: "No", high: "Yes" } },
          { id: "r", kind: "reflection", question: "<p>Why?</p>" },
        ] } },
      ],
    });
    made.push([t2.id, T2]);
    const takeQuiz = async (f) => {
      await f.getByRole("button", { name: /Start course/ }).click();
      await f.getByRole("button", { name: "Start quiz" }).click();
      const pick = async (name) => { const r = f.getByRole("radio", { name, exact: true }); await r.focus(); await r.press("Space"); };
      const next = () => f.getByRole("button", { name: /Next question|See results/ }).click();
      await pick("The top"); await f.getByRole("button", { name: "Submit" }).click(); await next();
      await f.getByRole("spinbutton").fill("325"); await pick("Certain"); await f.getByRole("button", { name: "Submit" }).click(); await next();
      await pick("4"); await f.getByRole("button", { name: "Submit" }).click(); await next();
      await f.getByRole("textbox", { name: "Your response" }).fill("The view from the top, at night."); await f.getByRole("button", { name: "Submit" }).click(); await next();
      await f.getByRole("heading", { name: /You passed/ }).waitFor();
    };
    const exportOf = async (format) => {
      const r = await page.request.get(`${base}/api/courses/${t2.id}/export?format=${format}`);
      return unzipSync(new Uint8Array(await r.body()));
    };
    for (const flavor of ["1.2", "2004"]) {
      const files = await exportOf(flavor === "1.2" ? "scorm12" : "scorm2004");
      const fresh = flavor === "1.2"
        ? { "cmi.core.lesson_status": "not attempted", "cmi.core.entry": "ab-initio", "cmi.core.student_name": "Lovelace, Ada", "cmi.core.lesson_mode": "normal", "cmi.interactions._count": "0" }
        : { "cmi.completion_status": "not attempted", "cmi.success_status": "unknown", "cmi.entry": "ab-initio", "cmi.learner_name": "Lovelace, Ada", "cmi.mode": "normal", "cmi.interactions._count": "0" };
      const s = await launch(files, { shell: shellFor("/pkg/index.html", `<script>window.__flavor=${JSON.stringify(flavor)};window.__stored=${JSON.stringify(fresh)}</script><script src="/scorm-lms.js"></script>`) });
      await takeQuiz(s.course);
      await exit(s.course);
      await s.p.waitForFunction(() => window.__finished === true, null, { timeout: 5000 });
      const dm = await s.p.evaluate(() => window.__dm);
      const violations = await s.p.evaluate(() => window.__violations);
      const resp = flavor === "1.2" ? "student_response" : "learner_response";
      const i = (n, f) => dm[`cmi.interactions.${n}.${f}`];
      check(violations.length === 0, `SCORM ${flavor}: strict runtime saw no violations${violations.length ? `: ${violations.slice(0, 4).join("; ")}` : ""}`);
      check(dm[flavor === "1.2" ? "cmi.core.score.raw" : "cmi.score.raw"] === "100", `SCORM ${flavor}: 100% (the two unscored questions don't count)`);
      check(i(0, "type") === "choice" && i(0, resp) === "a" && i(0, "result") === "correct", `hotspot → choice "${i(0, resp)}" ${i(0, "result")}`);
      check(i(1, "type") === "numeric" && i(1, resp) === "325" && i(1, "correct_responses.0.pattern") === (flavor === "1.2" ? "330" : "320[:]340") && i(1, "result") === "correct", `numeric ${i(1, resp)}, key ${i(1, "correct_responses.0.pattern")}`);
      check(i(2, "type") === "likert" && i(2, resp) === "4" && i(2, "result") === "neutral" && i(2, "correct_responses.0.pattern") === undefined && i(2, "weighting") === "0", `likert ${i(2, resp)}, neutral, no key, weight 0`);
      check(i(3, "type") === (flavor === "1.2" ? "fill-in" : "long-fill-in") && i(3, resp) === "The view from the top, at night." && i(3, "result") === "neutral", `reflection → ${i(3, "type")}, neutral`);
      check(s.errors.length === 0, `no page errors${s.errors.length ? `: ${s.errors[0]}` : ""}`);
      await s.c.close();
    }
    if (!lrsSkipped("tier-2 xAPI")) {
      const files = await exportOf("xapi");
      const activityId = new TextDecoder().decode(files["tincan.xml"]).match(/activity id="([^"]+)"/)[1];
      const registration = randomUUID();
      const q = new URLSearchParams({ endpoint: "http://lms.test/lrs/xapi/", auth: LRS_AUTH, actor: JSON.stringify({ mbox: ["mailto:ada@example.com"], name: ["Ada Lovelace"], objectType: "Agent" }), registration, activity_id: activityId });
      const s = await launch(files, { shell: shellFor(`/pkg/index.html?${q}`) });
      await takeQuiz(s.course);
      await exit(s.course);
      await s.p.waitForTimeout(500);
      await s.c.close();
      const st = await statementsFor(registration);
      const answered = st.filter((x) => v(x) === "answered");
      const def = (n) => answered[n]?.object.definition ?? {};
      check(answered.length === 4, `xAPI: 4 answered statements accepted by the LRS (got ${answered.length})`);
      check(def(0).interactionType === "choice" && def(0).choices?.some((c) => c.description["en-US"] === "The top"), "hotspot: choice with the region labels");
      check(def(1).interactionType === "numeric" && def(1).correctResponsesPattern?.[0] === "320[:]340" && answered[1].result.extensions?.["https://courseforge.dev/xapi/extensions/confidence"] === 3, "numeric: range pattern, confidence extension 3");
      check(def(2).interactionType === "likert" && def(2).scale?.length === 5 && !("correctResponsesPattern" in def(2)) && !("success" in answered[2].result), "likert: scale, no key, no success");
      check(def(3).interactionType === "long-fill-in" && answered[3].result.response.startsWith("The view") && !("success" in answered[3].result), "reflection: long-fill-in, no success");
      check(st.some((x) => v(x) === "passed" && x.result.score.scaled === 1), "course passed at 100%");
    }
  }
} finally {
  for (const [id, title] of made) await call("delete_course", { course_id: id, confirm_title: title }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  // Revoke the token this run made.
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN_NAME}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click()).catch((e) => console.log("cleanup:", e.message));
  await page.waitForTimeout(500);
  await browser.close();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exitCode = failures ? 1 : 0;
