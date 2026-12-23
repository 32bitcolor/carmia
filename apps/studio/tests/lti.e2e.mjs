// LTI 1.3 against a real LMS: the lab Moodle on Proxmox (LXC 114, http://10.0.1.237, see docs/DEVELOPING.md).
// The owner offers a course to LMSs and makes a registration link; Moodle's admin pastes it (dynamic registration)
// and activates the tool; the teacher adds the course with deep linking ("Select content"); the learner fails the
// quiz (Moodle's gradebook shows 50), then comes back in a fresh browser (another device: progress is kept by
// Carmia), retries the missed question and passes (100). Plus: the launch refuses replays, the anonymous
// live endpoints refuse an LTI package, and the results page names the learner.
// Moodle must reach the studio, so run the studio on the LAN address:
//   PUBLIC_URL=http://<this machine's LAN IP>:3100 pnpm --filter @carmia/studio dev
//   MOODLE_LAB_KEY=… node tests/lti.e2e.mjs
// (The studio UI is driven at localhost: next dev serves its scripts only there. Moodle uses PUBLIC_URL.)
// Each run adds an activity to Moodle course 2 and, the first time, registers the tool (harmless clutter).
// Against a hosted studio (STUDIO_URL, STUDIO_EMAIL, STUDIO_PASSWORD) the Moodle part is skipped (the lab is on the
// LAN and usually shut down); offering the course, Admin → LMS connections for non-owners, and the launch and
// endpoint refusals still run.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";

const base = (process.env.STUDIO_URL ?? "http://localhost:3100").replace(/\/$/, "");
const MOODLE = (process.env.MOODLE_URL ?? "http://10.0.1.237").replace(/\/$/, "");
const KEY = process.env.MOODLE_LAB_KEY;
const COURSE = process.env.MOODLE_COURSE ?? "2";
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(base);
if (local && !KEY) throw new Error("Set MOODLE_LAB_KEY (the lab's /var/moodledata/cflab.key).");
let failures = 0;
const check = (ok, msg) => { console.log(`  ${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };
const stamp = new Date().toISOString().slice(5, 16).replace("T", " ");
const as = (user, next) => `${MOODLE}/cflab-login.php?key=${KEY}&user=${user}&next=${encodeURIComponent(next)}`;

const browser = await browserType.launch();
const studioCtx = await browser.newContext();
const studio = await studioCtx.newPage();
await studio.goto(base + "/login"); await studio.fill("#email", email); await studio.fill("#password", password); await studio.click("button:has-text('Sign in')"); await studio.waitForURL(base + "/");
const TOKEN_NAME = `LTI e2e ${Date.now().toString(36)}`;
await studio.goto(base + "/settings/connections"); await studio.fill("#t-name", TOKEN_NAME); await studio.click("button:has-text('Create token')");
const token = await studio.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "lti-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

// Seconds plus a random tag: two runs in the same minute must not open one another's Moodle activity.
const TITLE = `LTI check ${stamp}:${new Date().toISOString().slice(17, 19)} ${Math.random().toString(36).slice(2, 6)}`;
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

try {
  /* ---------------------------------------------------------- the studio offers the course */
  await studio.goto(`${base}/courses/${course.id}`);
  await studio.getByRole("button", { name: "Export" }).click();
  await studio.getByRole("menuitem", { name: /LMS link \(LTI\)/ }).click();
  const dialog = studio.getByRole("dialog", { name: /LMS link/ });
  const offer = dialog.getByRole("button", { name: "Offer to LMSs" });
  const empty = dialog.getByText("No LMS is connected yet");
  await offer.or(empty).first().waitFor();
  if (await empty.isVisible()) {
    // No LMS connected in this organization (the shared test server): the dialog says so instead of offering.
    check(!(await offer.isVisible()) && (await dialog.getByRole("link", { name: "How to connect an LMS" }).count()) === 1, "with no LMS connected, the LMS link dialog explains how to connect one and offers nothing");
    await studio.keyboard.press("Escape");
    await call("offer_course_to_lms", { course_id: course.id });
    console.log("- offered through MCP instead (no LMS connected here)");
  } else {
    await offer.click();
    await dialog.getByText("The course is now offered to your LMSs.").waitFor();
    const row = (await dialog.locator(".rounded-xl").first().innerText()).replace(/\s+/g, " ");
    check(/Version 1 · 0 launches/.test(row), `Export → LMS link (LTI) offers the course to LMSs: "${row}"`);
    await studio.keyboard.press("Escape");
  }

  // The lab Moodle is on the LAN (and usually shut down): only a local run drives it.
  if (!local) {
    await studio.goto(base + "/admin/lti");
    if (new URL(studio.url()).pathname.startsWith("/admin")) console.log("- Moodle registration, deep linking and grade passback skipped: the Moodle lab is local only");
    else {
      check(new URL(studio.url()).pathname === "/", `a non-owner asking for Admin → LMS connections lands on the dashboard (${new URL(studio.url()).pathname})`);
      console.log("- Moodle registration, deep linking and grade passback skipped: the Moodle lab is local only, and the test account is not an owner");
    }
  } else {
    /* ---------------------------------------------------------- Moodle registers Carmia */
    const admin = await (await browser.newContext()).newPage();
    await studio.goto(base + "/admin/lti");
    const issuerKnown = (await studio.locator("tbody tr", { hasText: MOODLE }).count()) > 0;
    if (!issuerKnown) {
      await studio.getByRole("button", { name: "Make a registration link" }).click();
      const reg = await studio.locator('[role="status"] code').first().textContent();
      check(/\/api\/lti\/register\?token=/.test(reg), "Admin → LMS connections makes a one-time registration link");
      await admin.goto(as("admin", "/mod/lti/toolconfigure.php"));
      await admin.fill("#tool-url", reg);
      await admin.getByRole("button", { name: "Add LTI Advantage" }).click();
      const activate = admin.locator(":text-is('Activate')");
      await activate.first().waitFor({ timeout: 30_000 });
      await activate.first().click();
      await admin.waitForTimeout(2000);
      await studio.reload();
      check((await studio.locator("tbody tr", { hasText: MOODLE }).count()) === 1, "Moodle registered Carmia from the link (dynamic registration)");
      const again = await (await fetch(reg + "&openid_configuration=" + encodeURIComponent(`${MOODLE}/mod/lti/openid-configuration.php`))).text();
      check(/expired or was already used/.test(again), "a registration link works only once");
    }
    // The tool's id in Moodle: the newest active Carmia tool.
    await admin.goto(as("admin", "/mod/lti/toolconfigure.php"));
    const edit = admin.locator(".tool-card", { hasText: "Carmia" }).locator("a[href*='typessettings'], a[href*='typeid=']").last();
    await edit.waitFor({ timeout: 20_000 }).catch(() => undefined);
    const typeid = (await edit.getAttribute("href").catch(() => ""))?.match(/(?:id|typeid)=(\d+)/)?.[1] ?? process.env.MOODLE_TOOL_ID;
    check(!!typeid, `the tool is active in Moodle (type ${typeid})`);

    /* ---------------------------------------------------------- the teacher adds it (deep linking) */
    const teacher = await (await browser.newContext()).newPage();
    await teacher.goto(as("teacher", `/course/modedit.php?add=lti&typeid=${typeid}&course=${COURSE}&section=0&return=0`));
    // Moodle wires "Select content" up with JavaScript after load: a click before that does nothing, so wait for the
    // page to settle and click once more if no picker turns up.
    await teacher.waitForLoadState("networkidle");
    let picker;
    for (let attempt = 0; attempt < 2 && !picker; attempt++) {
      await teacher.getByRole("button", { name: "Select content" }).click();
      for (let i = 0; i < 40 && !picker; i++) {
        picker = teacher.frames().find((f) => f.url().includes("/api/lti/launch"));
        if (!picker) await teacher.waitForTimeout(500);
      }
      if (!picker) await teacher.keyboard.press("Escape");
    }
    if (!picker) console.log("frames:", teacher.frames().map((f) => f.url()));
    check(!!picker, "Select content opens Carmia's course picker inside Moodle");
    if (!picker) throw new Error("No course picker: see the frames above.");
    await picker.getByText(TITLE).click();
    await picker.getByRole("button", { name: "Add course" }).click();
    await teacher.waitForFunction((t) => document.querySelector("#id_name")?.value === t, TITLE, { timeout: 30_000 }).catch(async (e) => {
      await teacher.screenshot({ path: "/tmp/lti-deeplink-fail.png", fullPage: true });
      for (const f of teacher.frames()) console.log("frame", f.url(), ((await f.locator("body").innerText().catch(() => "")) ?? "").slice(0, 400));
      throw e;
    });
    check(true, "choosing the course fills in the activity (deep-linking response accepted)");
    await teacher.getByRole("button", { name: "Save and return to course" }).click();
    await teacher.waitForURL(/course\/view\.php/);
    const href = await teacher.locator(`a[href*="mod/lti/view.php"]`, { hasText: TITLE }).first().getAttribute("href");
    const cmid = href?.match(/id=(\d+)/)?.[1];
    check(!!cmid, `the activity is in the Moodle course (${cmid})`);

    /* ---------------------------------------------------------- the learner, first visit: fails */
    const launchFrame = async (p) => {
      for (let i = 0; i < 60; i++) {
        const f = p.frames().find((x) => x.url().includes("/api/lti/launch"));
        if (f && (await f.locator(".cf-shell, .cf-cover, .cf-app, #root > *").count().catch(() => 0))) return f;
        await p.waitForTimeout(500);
      }
      return p.frames().find((x) => x.url().includes("/api/lti/launch"));
    };
    // Moodle's frame is short (470 px) and the player's top bar is sticky: Playwright may scroll a button to the frame's
    // top edge, under the bar, and wait for it forever. Center it first, as a learner would see it.
    // Moodle's page has a sticky footer (Previous / Next) and the player a sticky top bar, and Moodle scrolls inside its
    // own container: a pointer click can land on either bar. This test is about LTI, not hit-testing, so press the button
    // from the keyboard, as a keyboard learner would.
    const clickCentered = async (_p, loc) => {
      await loc.waitFor();
      await loc.focus();
      await loc.press("Enter");
    };
    const learner1 = await (await browser.newContext()).newPage();
    const errors = [];
    learner1.on("pageerror", (e) => errors.push(e.message));
    await learner1.goto(as("learner", `/mod/lti/view.php?id=${cmid}`));
    const f1 = await launchFrame(learner1);
    check(!!f1, "the learner's launch opens the course inside Moodle");
    await f1.getByRole("button", { name: /Start course/ }).click({ timeout: 30_000 }).catch(async (e) => {
      console.log("first launch shows:", ((await f1.locator("body").innerText().catch(() => "?")) ?? "").slice(0, 300).replace(/\n+/g, " | "));
      await learner1.screenshot({ path: "/tmp/lti-start-fail.png" });
      throw e;
    });
    for (const title of ["One", "Two"]) {
      await f1.locator(".cf-lesson-header__title", { hasText: title }).waitFor();
      await f1.locator("body").evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await f1.locator(".cf-next").click();
    }
    await f1.getByRole("button", { name: "Start quiz" }).click();
    await f1.locator(".cf-choice", { hasText: "Right" }).click();
    await f1.getByRole("button", { name: "Submit" }).click();
    await f1.getByRole("button", { name: "Next question" }).click();
    await f1.locator(".cf-quiz__progress-label", { hasText: "Question 2" }).waitFor();
    await f1.locator(".cf-match select").nth(0).selectOption({ label: "Woof" });
    await f1.locator(".cf-match select").nth(1).selectOption({ label: "Meow" });
    await f1.getByRole("button", { name: "Submit" }).click();
    await clickCentered(learner1, f1.getByRole("button", { name: "See results" }));
    await f1.getByRole("heading", { name: "Not quite there yet" }).waitFor();
    check(errors.length === 0, `no page errors${errors.length ? `: ${errors[0]}` : ""}`);

    const gradeOf = async () => {
      const g = await (await browser.newContext()).newPage();
      for (let i = 0; i < 20; i++) {
        await g.goto(as("learner", `/grade/report/user/index.php?id=${COURSE}`));
        const row = ((await g.locator("tr", { hasText: TITLE }).first().innerText().catch(() => "")) ?? "").replace(/\s+/g, " ");
        // "… 5.00 % 50.00 Actions 0–100 50.00 % …": the percentage after the range is the grade out of 100.
        const m = row.match(/0[–-]100 (\d+(?:\.\d+)?) %/);
        if (m) { await g.context().close(); return Number(m[1]); }
        await g.waitForTimeout(1000);
      }
      await g.context().close();
      return null;
    };
    check((await gradeOf()) === 50, "Moodle's gradebook shows 50 after the failed attempt (grade passback)");

    /* ---------------------------------------------------------- second visit, another device: passes */
    const learner2 = await (await browser.newContext()).newPage();
    await learner2.goto(as("learner", `/mod/lti/view.php?id=${cmid}`));
    const f2 = await launchFrame(learner2);
    await f2.getByText(/[1-9]\d*% complete/).waitFor({ timeout: 30_000 }).catch(async (e) => {
      await learner2.screenshot({ path: "/tmp/lti-relaunch-fail.png" });
      throw e;
    });
    check(true, "a new browser picks up where the learner left off (progress kept by Carmia)");
    await f2.getByRole("button", { name: /Resume course|Review course/ }).click();
    const toggle = f2.getByRole("button", { name: "Open course menu" });
    if (await toggle.waitFor({ timeout: 4000 }).then(() => true, () => false)) {
      await toggle.click();
      await f2.locator(".cf-sidebar[data-open]").waitFor();
      await f2.locator("body").evaluate(() => new Promise((r) => setTimeout(r, 400)));
    }
    await f2.locator(".cf-lesson-link", { hasText: "Quiz" }).click();
    await f2.getByRole("button", { name: /Retry 1 missed question/ }).click();
    await f2.locator(".cf-match select").nth(0).selectOption({ label: "Meow" });
    await f2.locator(".cf-match select").nth(1).selectOption({ label: "Woof" });
    await f2.getByRole("button", { name: "Submit" }).click();
    await clickCentered(learner2, f2.getByRole("button", { name: "See results" }));
    await f2.getByRole("heading", { name: /You passed/ }).waitFor();
    check((await gradeOf()) === 100, "Moodle's gradebook shows 100 after passing");

    /* ---------------------------------------------------------- the studio's side */
    await studio.goto(`${base}/courses/${course.id}`);
    await studio.getByRole("button", { name: "Export" }).click();
    await studio.getByRole("menuitem", { name: /LMS link \(LTI\)/ }).click();
    await studio.getByRole("link", { name: "Results" }).click();
    await studio.getByRole("heading", { name: "LMS link results" }).waitFor();
    const learnerRow = ((await studio.locator("tbody tr").first().innerText().catch(() => "")) ?? "").replace(/\s+/g, " ");
    check(/Lee/.test(learnerRow) && /Passed/.test(learnerRow) && /100%/.test(learnerRow), `LMS link results name the learner (from Moodle), passed, 100%: "${learnerRow}"`);
  }

  /* ---------------------------------------------------------- security */
  const bad = await fetch(base + "/api/lti/launch", { method: "POST", body: new URLSearchParams({ id_token: "x.y.z", state: "nope" }) });
  check(bad.status === 400 && /expired/.test(await bad.text()), "a launch with an unknown state is refused");
  const forged = await fetch(base + "/api/lti/events", { method: "POST", body: JSON.stringify({ t: "forged", status: "passed", progress: 1, score: 100 }) });
  check(forged.status === 401, "progress without a signed session token is refused");
  const shim = await studio.evaluate(async (u) => {
    const r = await fetch(u + "/api/live/" + "x".repeat(24) + "/events", { method: "POST", body: "{}" });
    return r.status;
  }, base);
  check(shim === 400 || shim === 404, "the anonymous live endpoint refuses unknown packages");
  const jwks = await (await fetch(base + "/api/lti/jwks")).json();
  check(jwks.keys?.[0]?.kty === "RSA" && !("d" in jwks.keys[0]), "the public keyset has the RSA key and no private part");
} finally {
  await call("delete_course", { course_id: course.id, confirm_title: TITLE }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  // Revoke the token this run made.
  await studio.goto(base + "/settings/connections");
  await studio.getByRole("button", { name: `Revoke ${TOKEN_NAME}`, exact: true }).click().then(() => studio.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click()).catch((e) => console.log("cleanup:", e.message));
  await studio.waitForTimeout(500);
  await browser.close();
}
console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exitCode = failures ? 1 : 0;
