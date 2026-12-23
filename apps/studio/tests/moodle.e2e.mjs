// Needs the Moodle lab (LXC 114 on the LAN, usually shut down: `pct start 114`). Without MOODLE_LAB_KEY against a
// hosted STUDIO_URL it exits 0 with that reason. Hosted (STUDIO_URL, STUDIO_EMAIL, STUDIO_PASSWORD, e.g. test.carmia.io)
// it builds the packages there, with its own course and token, both removed afterwards.
// Real-LMS check against Moodle (Phase 5 step 6): the lab Moodle on Proxmox
// (LXC 114, http://10.0.1.237, see docs/DEVELOPING.md). For each package
// (SCORM 1.2, SCORM 2004, live SCORM 1.2) the teacher adds a SCORM activity
// through Moodle's own form, uploading the zip the studio built; the learner
// fails the quiz, exits, comes back, resumes, retries the missed question and
// passes; Moodle's own pages must show the grade and status.
// Lab users sign in through the lab's key-locked helper (cflab-login.php), so
// no passwords are typed. Needs studio :3100 + collab :3200 and the lab.
// Usage: MOODLE_LAB_KEY=… node tests/moodle.e2e.mjs [scorm12|scorm2004|live]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const base = (process.env.STUDIO_URL ?? "http://localhost:3100").replace(/\/$/, "");
const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(base);
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
if (!local && !process.env.MOODLE_LAB_KEY) {
  console.log("- moodle e2e skipped: set MOODLE_LAB_KEY (the lab's /var/moodledata/cflab.key) with the lab running");
  process.exit(0);
}
const MOODLE = (process.env.MOODLE_URL ?? "http://10.0.1.237").replace(/\/$/, "");
const KEY = process.env.MOODLE_LAB_KEY;
const COURSE = process.env.MOODLE_COURSE ?? "2";
const only = process.argv[2];
if (!KEY) throw new Error("Set MOODLE_LAB_KEY (the lab's /var/moodledata/cflab.key).");
let failures = 0;
const check = (ok, msg) => { console.log(`  ${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };
const stamp = new Date().toISOString().slice(5, 16).replace("T", " ");

const browser = await browserType.launch();
const studio = await (await browser.newContext()).newPage();
await studio.goto(base + "/login"); await studio.fill("#email", email); await studio.fill("#password", password); await studio.click("button:has-text('Sign in')"); await studio.waitForURL(base + "/");
const TOKEN_NAME = `Moodle e2e ${Date.now().toString(36)}`;
await studio.goto(base + "/settings/connections"); await studio.fill("#t-name", TOKEN_NAME); await studio.click("button:has-text('Create token')");
const token = await studio.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "moodle-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

const TITLE = `Moodle check ${stamp}`;
const course = await call("create_course", {
  title: TITLE,
  lessons: [
    { title: "One", blocks: [{ type: "text", variant: "heading-paragraph", content: { heading: "First", body: "<p>Read this.</p>" } }] },
    { title: "Two", blocks: [{ type: "text", variant: "heading-paragraph", content: { heading: "Second", body: "<p>And this.</p>" } }] },
    { title: "Quiz", type: "quiz", quiz: { passingScore: 100, shuffleAnswers: false, questions: [
      { id: "qa", kind: "single", question: "<p>Which is right?</p>", choices: [{ id: "r", text: "<p>Right</p>", correct: true }, { id: "w", text: "<p>Wrong</p>" }] },
      { id: "qb", kind: "matching", question: "<p>Match them.</p>", pairs: [{ id: "p1", prompt: "Cat", match: "Meow" }, { id: "p2", prompt: "Dog", match: "Woof" }] },
    ] } },
  ],
});
await call("update_course", { course_id: course.id, tracking: { completeBy: "quiz", report: "passed-failed" } });

// A local studio stands in as http://cf.test for live packages: Chrome won't let the LMS page (a private address)
// call localhost (Local Network Access). Hosted studios are public https origins and need no stand-in.
const STAND_IN = "http://cf.test";
async function routeStandIn(ctx) {
  if (!local) return;
  await ctx.route(`${STAND_IN}/**`, async (route) => {
    const u = new URL(route.request().url());
    try {
      const r = await route.fetch({ url: base + u.pathname + u.search });
      const type = r.headers()["content-type"] ?? "";
      const body = /json|css|javascript/.test(type) ? Buffer.from((await r.text()).split(base).join(STAND_IN)) : await r.body();
      return await route.fulfill({ status: r.status(), headers: r.headers(), body });
    } catch {
      return;
    }
  });
}

let livePackageId = null;
async function packageFor(kind) {
  if (kind === "live") {
    const live = await call("create_live_package", { course_id: course.id, standard: "scorm12" });
    livePackageId = live.id;
    const r = await studio.request.get(live.download_url);
    const files = unzipSync(new Uint8Array(await r.body()));
    if (!local) return new Uint8Array(await r.body());
    files["index.html"] = strToU8(strFromU8(files["index.html"]).split(base).join(STAND_IN));
    return zipSync(files);
  }
  const r = await studio.request.get(`${base}/api/courses/${course.id}/export?format=${kind}`);
  if (!r.ok()) throw new Error(`export ${kind}: ${r.status()}`);
  return new Uint8Array(await r.body());
}

/** A fresh browser session signed in as a lab user. */
async function session(user) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await routeStandIn(ctx);
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(`${MOODLE}/cflab-login.php?key=${KEY}&user=${user}&next=/course/view.php?id=${COURSE}`);
  await p.waitForURL(/course\/view\.php/);
  return { ctx, p, errors };
}

/** Teacher: add a SCORM activity with the package through Moodle's form. Returns the course module id. */
async function addActivity(name, zip) {
  const { ctx, p } = await session("teacher");
  await p.goto(`${MOODLE}/course/modedit.php?add=scorm&course=${COURSE}&section=0&return=0`);
  await p.locator("#id_name").fill(name);
  // Moodle's file picker: Add… → Upload a file → choose → Upload this file.
  await p.locator("#fitem_id_packagefile .fp-btn-add a, #fitem_id_packagefile a[title='Add...']").first().click();
  const dlg = p.locator(".moodle-dialogue-base:visible, [role=dialog]:visible").filter({ hasText: "File picker" }).last();
  await dlg.waitFor();
  const upload = dlg.getByText("Upload a file", { exact: true }).first();
  if (await upload.isVisible().catch(() => false)) await upload.click();
  await dlg.locator("input[type=file]").setInputFiles({ name: `${name.replace(/\W+/g, "-")}.zip`, mimeType: "application/zip", buffer: Buffer.from(zip) });
  await dlg.getByRole("button", { name: "Upload this file" }).click();
  await p.locator("#fitem_id_packagefile .fp-file .fp-filename, #fitem_id_packagefile .fp-filename").filter({ hasText: ".zip" }).first().waitFor({ timeout: 30_000 });
  await p.locator("#id_submitbutton").click(); // Save and display
  await p.waitForURL(/mod\/scorm\/view\.php\?id=\d+/, { timeout: 60_000 });
  const cmid = new URL(p.url()).searchParams.get("id");
  const errorsShown = await p.locator(".alert-danger, .error").allTextContents();
  await ctx.close();
  return { cmid, errorsShown };
}

/** Learner: open the activity and enter the course; returns the SCO frame. */
async function enter(s, cmid, { newAttempt = false } = {}) {
  await s.p.goto(`${MOODLE}/mod/scorm/view.php?id=${cmid}`);
  if (newAttempt) await s.p.getByLabel("Start a new attempt").check();
  await s.p.getByRole("button", { name: /^Enter$/ }).click();
  await s.p.waitForURL(/mod\/scorm\/player\.php/);
  return s.p.frameLocator("#scorm_object");
}

async function sessionOne(f) {
  await f.getByRole("button", { name: /Start course/ }).click({ timeout: 30_000 });
  for (const title of ["One", "Two"]) {
    await f.locator(".cf-lesson-header__title", { hasText: title }).waitFor();
    await f.locator(".cf-next").waitFor();
    await f.locator("body").evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await f.locator(".cf-lesson-link[aria-current] .cf-ring__check").waitFor();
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
async function sessionTwo(f) {
  await f.getByText(/Welcome back/).waitFor({ timeout: 30_000 });
  await f.getByRole("button", { name: /Resume course|Review course/ }).click();
  await openLesson(f, "Quiz");
  await f.getByRole("heading", { name: "Not quite there yet" }).waitFor();
  await f.getByRole("button", { name: /Retry 1 missed question/ }).click();
  await f.locator(".cf-quiz__progress-label", { hasText: "Question 1 of 1" }).waitFor();
  await f.locator(".cf-match select").nth(0).selectOption({ label: "Meow" });
  await f.locator(".cf-match select").nth(1).selectOption({ label: "Woof" });
  await f.getByRole("button", { name: "Submit" }).click();
  await f.getByRole("button", { name: "See results" }).click();
  await f.getByRole("heading", { name: /You passed/ }).waitFor();
}
/** Moodle's embedded frame is narrow, so the player uses its compact layout: the menu is behind "Open course menu". */
async function openLesson(f, title) {
  const toggle = f.getByRole("button", { name: "Open course menu" });
  const compact = await toggle.waitFor({ timeout: 5000 }).then(() => true, () => false);
  if (compact) {
    await toggle.click();
    await f.locator('.cf-sidebar[data-open]').waitFor();
    await f.locator("body").evaluate(() => new Promise((r) => setTimeout(r, 400))); // drawer slide-in
  }
  await f.locator(".cf-lesson-link", { hasText: title }).click();
}
const exitCourse = async (s, f) => {
  await f.getByRole("button", { name: "Exit course" }).filter({ visible: true }).first().click();
  await s.p.waitForTimeout(2500); // let the LMS commit
};
/** What Moodle tells the learner about their attempts on the activity page. */
const learnerView = async (cmid) => {
  const s = await session("learner");
  await s.p.goto(`${MOODLE}/mod/scorm/view.php?id=${cmid}`);
  const text = (await s.p.locator("#region-main").textContent()).replace(/\s+/g, " ");
  await s.ctx.close();
  return text;
};

const attemptsLine = (view) => (view.match(/Number of attempts you have made[^]*?Grade reported:?\s*[\d.]+\s*%/i)?.[0] ?? view.slice(0, 200));
const setReport = (report) => call("update_course", { course_id: course.id, tracking: { completeBy: "quiz", report } });

/** Passed/Incomplete: a failing learner stays incomplete, so Moodle resumes the same attempt. */
async function resumeFlow(kind) {
  await setReport("passed-incomplete");
  const { cmid, errorsShown } = await addActivity(`Carmia ${kind} (passed-incomplete) ${stamp}`, await packageFor(kind));
  check(!!cmid && errorsShown.length === 0, `Moodle accepted the package (activity ${cmid})${errorsShown.length ? `: ${errorsShown.join(" | ")}` : ""}`);
  let s = await session("learner");
  let f = await enter(s, cmid);
  await sessionOne(f);
  await exitCourse(s, f);
  check(s.errors.length === 0, `session 1: no page errors${s.errors.length ? `: ${s.errors[0]}` : ""}`);
  await s.ctx.close();
  let view = await learnerView(cmid);
  check(/Grade reported:?\s*50(\.0+)?\s*%/i.test(view), `after failing, Moodle shows 50%: "${attemptsLine(view)}"`);
  s = await session("learner");
  f = await enter(s, cmid);
  await sessionTwo(f);
  await exitCourse(s, f);
  await s.ctx.close();
  view = await learnerView(cmid);
  check(/Grade reported:?\s*100(\.0+)?\s*%/i.test(view) && /attempts you have made:?\s*1(?!\d)/i.test(view), `resumed the same attempt, retried the missed question, passed: "${attemptsLine(view)}"`);
  return cmid;
}

/** Passed/Failed: Moodle closes a failed attempt; reopening it is review-only until the learner starts a new attempt. */
async function newAttemptFlow(kind) {
  await setReport("passed-failed");
  const { cmid, errorsShown } = await addActivity(`Carmia ${kind} (passed-failed) ${stamp}`, await packageFor(kind));
  check(!!cmid && errorsShown.length === 0, `Moodle accepted the package (activity ${cmid})`);
  let s = await session("learner");
  let f = await enter(s, cmid);
  await sessionOne(f);
  await exitCourse(s, f);
  await s.ctx.close();
  s = await session("learner");
  f = await enter(s, cmid);
  await f.getByText("Review mode: your progress isn't recorded.").waitFor({ timeout: 30_000 });
  await f.getByRole("button", { name: /Resume course|Review course/ }).click();
  await openLesson(f, "Quiz");
  const quizNote = await f.locator(".cf-lesson-notice").textContent();
  check(/start a new attempt/.test(quizNote), "reopening the failed attempt: review mode is announced on the cover and above the quiz");
  await s.ctx.close();
  s = await session("learner");
  f = await enter(s, cmid, { newAttempt: true });
  await f.getByRole("button", { name: /Start course/ }).waitFor({ timeout: 30_000 });
  check(!(await f.getByText(/Welcome back/).isVisible()), "Start a new attempt: the course starts fresh");
  await sessionOne(f).catch(() => {}); // takes the lessons again, fails…
  await openLesson(f, "Quiz");
  await f.getByRole("button", { name: /Retry 1 missed question/ }).click();
  await f.locator(".cf-match select").nth(0).selectOption({ label: "Meow" });
  await f.locator(".cf-match select").nth(1).selectOption({ label: "Woof" });
  await f.getByRole("button", { name: "Submit" }).click();
  await f.getByRole("button", { name: "See results" }).click();
  await f.getByRole("heading", { name: /You passed/ }).waitFor();
  await exitCourse(s, f);
  await s.ctx.close();
  const view = await learnerView(cmid);
  check(/attempts you have made:?\s*2(?!\d)/i.test(view) && /Grade reported:?\s*100(\.0+)?\s*%/i.test(view), `second attempt recorded, highest grade 100%: "${attemptsLine(view)}"`);
}

/**
 * Live package updates (gap plan A2), after the learner has passed: an update published with "notify learners"
 * shows the banner and keeps their progress; one with "reset progress after updates" starts them again from the
 * beginning, and Moodle keeps the pass and grade it already recorded. No re-upload either time.
 */
async function liveUpdateFlow(cmid) {
  const options = (notify, reset) => call("set_live_package_options", { course_id: course.id, package_id: livePackageId, notify_updates: notify, reset_on_update: reset });
  const cover = async (f) => {
    await f.getByRole("button", { name: /Start course|Resume course|Review course/ }).first().waitFor({ timeout: 30_000 });
    const banner = (await f.locator(".cf-update").textContent({ timeout: 5000 }).catch(() => ""))?.trim() ?? "";
    const back = await f.getByText(/Welcome back/).isVisible();
    return { banner, back };
  };

  await options(true, false);
  let v = await call("publish_live_package", { course_id: course.id, package_id: livePackageId });
  let s = await session("learner");
  let f = await enter(s, cmid);
  let c = await cover(f);
  check(c.banner === "This course has been updated since your last visit." && c.back, `notify: version ${v.version} shows the update notice and keeps progress (banner "${c.banner}", welcome back: ${c.back})`);
  await s.ctx.close();

  await options(true, true);
  v = await call("publish_live_package", { course_id: course.id, package_id: livePackageId });
  s = await session("learner");
  f = await enter(s, cmid);
  c = await cover(f);
  check(/starts again from the beginning/.test(c.banner) && !c.back, `reset: version ${v.version} says so and starts again (banner "${c.banner}", welcome back: ${c.back})`);
  await f.getByRole("button", { name: /Start course/ }).click();
  await f.locator(".cf-lesson-header__title", { hasText: "One" }).waitFor();
  check(!(await f.locator(".cf-lesson-link .cf-ring__check").count()), "reset: no lesson is marked done");
  await exitCourse(s, f);
  check(s.errors.length === 0, `reset session: no page errors${s.errors.length ? `: ${s.errors[0]}` : ""}`);
  await s.ctx.close();
  const view = await learnerView(cmid);
  check(/Grade reported:?\s*100(\.0+)?\s*%/i.test(view), `Moodle keeps the pass it recorded: "${attemptsLine(view)}"`);

  // The next launch of the same version doesn't reset again.
  s = await session("learner");
  f = await enter(s, cmid);
  c = await cover(f);
  check(!c.banner, `the launch after that has no notice (banner "${c.banner}")`);
  await s.ctx.close();
}

for (const kind of ["scorm12", "scorm2004", "live"]) {
  if (only && only !== kind) continue;
  console.log(`\n${kind}: Passed/Incomplete`);
  const cmid = await resumeFlow(kind);
  const t = await session("teacher");
  await t.p.goto(`${MOODLE}/mod/scorm/report.php?id=${cmid}`);
  const report = (await t.p.locator("#region-main").textContent()).replace(/\s+/g, " ");
  check(/Lee Learner/.test(report) && /100/.test(report), "teacher's report lists the learner with the score");
  await t.ctx.close();
  if (kind === "live") {
    console.log("live: updates (notify, then reset)");
    await liveUpdateFlow(cmid);
  }
  if (kind !== "live") {
    console.log(`${kind}: Passed/Failed`);
    await newAttemptFlow(kind);
  }
}

await call("delete_course", { course_id: course.id, confirm_title: TITLE }).catch((e) => console.log("cleanup:", e.message));
await mcp.close();
await studio.goto(base + "/settings/connections");
await studio.getByRole("button", { name: `Revoke ${TOKEN_NAME}`, exact: true }).click().then(() => studio.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click()).catch((e) => console.log("cleanup:", e.message));
await studio.waitForTimeout(500);
await browser.close();
if (failures) process.exitCode = 1;
