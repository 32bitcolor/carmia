// Share links. An agent shares a course as a public web link;
// a learner opens it with no LMS and their progress reaches the results (one learner per browser, however
// often they come back). A guestbook link asks for a name and email first, remembers the learner, and
// shows them on the results page and in the CSV (formulas neutralized). Expiry and turning off close the
// link (and its events); delete removes what it collected. Then the studio: Export → Share link…, the
// results page, /analytics, signed-out access, and axe on each.
// Needs studio :3100 + collab :3200 and the player built, or a hosted studio (STUDIO_URL, STUDIO_EMAIL,
// STUDIO_PASSWORD). Usage: node tests/share-links.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
const stamp = Date.now().toString(36);
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const axe = async (p, include) => {
  let b = new AxeBuilder({ page: p }).withTags(TAGS);
  if (include) b = b.include(include);
  return (await b.analyze()).violations.map((v) => `${v.id} (${v.nodes.length})`);
};

const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", email); await page.fill("#password", password); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); const TOKEN_NAME = `Share e2e ${stamp}`;
await page.fill("#t-name", TOKEN_NAME); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "share-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
const callErr = async (name, args) => { try { await call(name, args); return null; } catch (e) { return String(e.message); } };

const TITLE = `Share link e2e ${stamp}`;
const text = (heading, body) => ({ type: "text", variant: "heading-paragraph", content: { heading, body: `<p>${body}</p>` } });
const course = await call("create_course", { title: TITLE, lessons: [{ title: "One", blocks: [text("First lesson", "Read this.")] }, { title: "Two", blocks: [text("Second lesson", "And this.")] }] });

try {
  /* ------------------------------------------------------------ an open link */
  const open = await call("create_share_link", { course_id: course.id, expected_audience: 4 });
  check(/\/s\/[\w-]{16,64}$/.test(open.url), `create_share_link returns a /s/ URL (${open.url})`);
  check((await call("list_live_packages", { course_id: course.id })).length === 0, "share links aren't listed as live LMS packages");
  const head = await fetch(open.url);
  const html = await head.text();
  check(head.ok && head.headers.get("x-robots-tag") === "noindex" && /"standard":"web"/.test(html), `the link serves the web loader, not indexed (${head.status})`);
  check(!html.includes("First lesson"), "the page holds no course content, only the live URL");

  const learner = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const lp = await learner.newPage();
  const errors = [];
  lp.on("pageerror", (e) => errors.push(String(e)));
  await lp.goto(open.url);
  await lp.getByRole("button", { name: /Start course/ }).click();
  await lp.getByRole("heading", { name: "First lesson" }).waitFor();
  check(true, "a learner takes the course in the browser, with no LMS");
  await lp.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await lp.locator(".cf-lesson-link[aria-current] .cf-ring__check").waitFor();
  let res = null;
  for (let i = 0; i < 30 && !(res?.learners >= 1); i++) { res = (await call("list_share_links", { course_id: course.id }))[0]?.results; if (!(res?.learners >= 1)) await sleep(250); }
  check(res?.learners === 1 && res.finished === 0, `their progress is reported (${JSON.stringify(res)})`);
  await lp.goto("about:blank");
  await lp.goto(open.url);
  await lp.getByRole("button", { name: /Resume course|Start course/ }).waitFor();
  check(await lp.getByRole("button", { name: /Resume course/ }).count() === 1, "coming back resumes where they were");
  await sleep(1000);
  const again = (await call("list_share_links", { course_id: course.id }))[0];
  check(again.views === 2 && again.results.learners === 1, `a return visit is a view, not a new learner (views ${again.views}, learners ${again.results.learners})`);
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await learner.close();

  /* ------------------------------------------------------------ the page's policy */
  // A course of its own, so these visits don't change the counts checked elsewhere.
  const coded = await call("create_course", { title: `${TITLE} code`, lessons: [{ title: "One", blocks: [text("Before", "Read this."), { type: "code-block", content: { title: "Try it", height: 200, html: '<p id="out">waiting</p>', css: "", js: 'let reach; try { reach = parent.document.title } catch { reach = "apart" } document.getElementById("out").textContent = `${origin} ${reach}`; parent.postMessage({ type: "resize", height: 333 }, "*");' } }] }] });
  try {
    const link = await call("create_share_link", { course_id: coded.id });
    const policyOf = async (url) => (await fetch(url)).headers.get("content-security-policy") ?? "";
    const [p1, p2] = [await policyOf(link.url), await policyOf(link.url)];
    const nonce = (p) => /script-src[^;]*'nonce-([^']{20,})'/.exec(p)?.[1];
    check(nonce(p1) && nonce(p1) !== nonce(p2) && !/unsafe/.test(p1) && /object-src 'none'/.test(p1) && /frame-ancestors 'self'/.test(p1), `each visit has a policy with a nonce of its own (${p1})`);
    check(nonce(await policyOf(link.url.replace(/.{6}$/, "zzzzzz"))), "so does the page for a link that doesn't exist");
    const visitor = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const vp = await visitor.newPage();
    const stopped = [];
    await vp.exposeFunction("__stopped", (w) => void stopped.push(w));
    await vp.addInitScript(() => addEventListener("securitypolicyviolation", (e) => window.__stopped(`${e.effectiveDirective} ${e.blockedURI} ${e.sourceFile}`)));
    await vp.goto(link.url);
    await vp.getByRole("button", { name: /Start course/ }).click();
    await vp.locator(".cf-codeblock").scrollIntoViewIfNeeded();
    const out = vp.frameLocator(".cf-codeblock iframe").locator("#out");
    await out.filter({ hasText: "null" }).waitFor({ timeout: 15_000 }).catch(() => {});
    const said = await out.textContent({ timeout: 5000 }).catch(() => "nothing");
    check(said === "null apart", `a code block runs, kept apart from the page (${said})`);
    await vp.waitForFunction(() => document.querySelector(".cf-codeblock iframe")?.offsetHeight === 333, null, { timeout: 5000 }).catch(() => {});
    check((await vp.locator(".cf-codeblock iframe").evaluate((f) => f.offsetHeight)) === 333, "and still sets its own height");
    check(stopped.length === 0, `the policy stops nothing the course does${stopped.length ? `: ${stopped.join("; ")}` : ""}`);
    const ran = await vp.evaluate(async () => {
      window.__ran = [];
      const div = document.createElement("div");
      div.innerHTML = '<img src="/none.png" onerror="__ran.push(1)"><iframe srcdoc="<script>parent.__ran.push(2)</' + 'script>"></iframe>';
      document.body.append(div);
      await new Promise((r) => setTimeout(r, 1000));
      return window.__ran;
    });
    check(ran.length === 0 && stopped.length >= 2, `script that got into the page doesn't run (${ran.length} ran, ${stopped.length} stopped)`);
    await visitor.close();
  } finally {
    await call("delete_course", { course_id: coded.id, confirm_title: `${TITLE} code` }).catch((e) => console.log("cleanup:", String(e).slice(0, 200)));
  }

  /* ------------------------------------------------------------ analytics notice and opt-out */
  // Its own link, so these visits don't change the counts checked below.
  const noticeLink = await call("create_share_link", { course_id: course.id, title: `Notice ${Date.now()}` });
  const learnersNow = async () => (await call("list_share_links", { course_id: course.id })).find((l) => l.id === noticeLink.id).results?.learners ?? 0;
  const before = await learnersNow();
  const shy = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const sp = await shy.newPage();
  const posts = [];
  sp.on("request", (r) => r.method() === "POST" && /\/(events|answers|survey)$/.test(new URL(r.url()).pathname) && posts.push(r.url()));
  await sp.goto(noticeLink.url);
  const notice = sp.locator(".cf-analytics");
  await notice.waitFor();
  check((await notice.textContent()).includes("anonymously"), "a share link says what it records");
  // Let the notice finish fading in (mid-fade text fails color contrast on a slow machine).
  await sp.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"), null, { timeout: 10_000 }).catch(() => {});
  const noticeAxe = await axe(sp);
  check(noticeAxe.length === 0, `the analytics notice has no axe violations ${noticeAxe.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`).join("; ")}`);
  await notice.getByRole("button", { name: "Don't record my visit" }).click();
  check((await notice.textContent()).includes("isn't being recorded"), "declining confirms the visit isn't recorded");
  await sp.getByRole("button", { name: /Start course/ }).click();
  await sp.getByRole("heading", { name: "First lesson" }).waitFor();
  await sp.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await sp.locator(".cf-lesson-link[aria-current] .cf-ring__check").waitFor();
  await sleep(1500);
  check(posts.length === 0 && (await learnersNow()) === before, `a learner who declines sends no reports (${posts.length} sent)`);
  await sp.goto(noticeLink.url);
  await sp.locator(".cf-analytics").waitFor();
  check((await sp.locator(".cf-analytics").textContent()).includes("isn't being recorded"), "the choice is remembered, and said, on the next visit");
  await shy.close();
  const gpcCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await gpcCtx.addInitScript(() => Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true }));
  const gpcPage = await gpcCtx.newPage();
  await gpcPage.goto(noticeLink.url);
  await gpcPage.locator(".cf-analytics").waitFor();
  check((await gpcPage.locator(".cf-analytics").textContent()).includes("isn't being recorded"), "a browser sending Global Privacy Control starts opted out");
  await gpcCtx.close();
  const okCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const okPage = await okCtx.newPage();
  await okPage.goto(noticeLink.url);
  await okPage.locator(".cf-analytics").getByRole("button", { name: "OK" }).click();
  check(await okPage.locator(".cf-analytics").count() === 0, "accepting closes the notice");
  await okPage.reload();
  await okPage.getByRole("button", { name: /Start course/ }).waitFor();
  check(await okPage.locator(".cf-analytics").count() === 0, "after accepting, the notice doesn't come back");
  await okCtx.close();
  await call("turn_off_share_link", { course_id: course.id, share_id: noticeLink.id, delete: true });

  // Two more learners report straight to the events endpoint: one passes, one fails.
  const ev = html.match(/"events":"([^"]+)"/)[1];
  for (const [session, status, score] of [["a".repeat(32), "passed", 90], ["b".repeat(32), "failed", 50]]) await fetch(ev, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ session, status, progress: 1, score }) });
  const r1 = await call("get_share_results", { course_id: course.id, share_id: open.id });
  check(r1.learners === 3 && r1.finished === 2 && r1.completion_rate === 0.5 && r1.average_score === 70, `results: 3 learners, 2 of the 4 expected finished, average 70 (${JSON.stringify({ l: r1.learners, f: r1.finished, c: r1.completion_rate, s: r1.average_score })})`);

  /* ------------------------------------------------------------ guestbook */
  const book = await call("create_share_link", { course_id: course.id, guestbook: "email" });
  const g = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const gp = await g.newPage();
  await gp.goto(book.url);
  await gp.getByRole("heading", { name: TITLE }).waitFor();
  check(await gp.getByLabel("Your name").count() === 1 && await gp.getByLabel("Email").count() === 1, "a guestbook link asks for a name and email first");
  check((await axe(gp)).length === 0, `axe: guestbook form ${(await axe(gp)).join(", ")}`);
  const bad = await fetch(book.url, { method: "POST", body: new URLSearchParams({ name: "Ada", email: "nope" }) });
  check(bad.status === 400 && (await bad.text()).includes("Enter a valid email address."), `a bad email is refused with a message (${bad.status})`);
  await gp.getByLabel("Your name").fill('=HYPERLINK("http://evil.test","x")');
  await gp.getByLabel("Email").fill("Ada@Example.test");
  await gp.getByRole("button", { name: "Start the course" }).click();
  await gp.getByRole("button", { name: /Start course/ }).click();
  await gp.getByRole("heading", { name: "First lesson" }).waitFor();
  check(true, "after the guestbook, the course opens");
  // Finish the lesson before leaving, so there's progress to report.
  await gp.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await gp.locator(".cf-lesson-link[aria-current] .cf-ring__check").waitFor();
  const cookie = (await g.cookies()).find((c) => c.name.startsWith("cf_share_"));
  check(cookie?.httpOnly && cookie.path.startsWith("/s/"), `the learner is remembered in an httpOnly cookie for this link (${cookie?.path})`);
  await gp.goto(book.url);
  await gp.getByRole("button", { name: /Resume course|Start course/ }).waitFor();
  check(await gp.getByLabel("Your name").count() === 0, "coming back skips the guestbook");
  await gp.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  let r2 = null;
  for (let i = 0; i < 40 && !(r2?.learner_rows[0]?.progress > 0); i++) { if (i) await sleep(250); r2 = await call("get_share_results", { course_id: course.id, share_id: book.id }); }
  check(r2.learners === 1 && r2.learner_rows[0]?.email === "ada@example.test" && r2.learner_rows[0].name.startsWith("=HYPERLINK"), `the guest is one learner with their name and email (${JSON.stringify(r2.learner_rows[0])})`);
  check(r2.learner_rows[0]?.progress > 0, `their progress is recorded (${r2.learner_rows[0]?.progress})`);
  await g.close();

  /* ------------------------------------------------------------ studio: results, CSV, analytics */
  await page.goto(`${base}/courses/${course.id}/shares/${book.id}`);
  await page.getByRole("heading", { name: "Share link results" }).waitFor();
  check(await page.getByText("ada@example.test").count() === 1, "the results page lists the guest's email for the owner");
  check((await axe(page)).length === 0, `axe: results page ${(await axe(page)).join(", ")}`);
  const csv = await (await page.request.get(`${base}/api/courses/${course.id}/shares/${book.id}`)).text();
  check(csv.includes("ada@example.test") && csv.includes(`'=HYPERLINK`) && !/(^|,)"?=HYPERLINK/m.test(csv), "the CSV has the guest, with the formula neutralized");
  const anon = await fetch(`${base}/api/courses/${course.id}/shares/${book.id}`, { redirect: "manual" });
  check(anon.status === 401 || (anon.status >= 300 && anon.status < 400), `the CSV needs a sign-in (${anon.status})`);
  check((await fetch(`${base}/api/courses/${course.id}/shares/${open.id.replace(/.$/, (c) => (c === "x" ? "y" : "x"))}`, { headers: { cookie: (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ") } })).status === 404, "an unknown share id is 404");

  await page.goto(`${base}/analytics`);
  await page.getByRole("heading", { name: "Analytics", level: 1 }).waitFor();
  const rows = page.getByRole("row").filter({ hasText: TITLE });
  check(await rows.count() >= 2, `/analytics lists the course's share links (${await rows.count()} rows)`);
  check(await page.getByRole("navigation").getByRole("link", { name: "Analytics" }).count() >= 1, "Analytics is in the sidebar");
  check((await axe(page)).length === 0, `axe: analytics ${(await axe(page)).join(", ")}`);

  await page.goto(`${base}/courses/${course.id}`);
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /Share link/ }).click();
  const dialog = page.getByRole("dialog", { name: "Share link" });
  await dialog.getByRole("listitem").first().waitFor();
  check(await dialog.getByRole("listitem").count() === 2, "the dialog lists the course's two share links");
  await dialog.getByText("Ask for a name", { exact: true }).click();
  await dialog.getByRole("button", { name: "Create share link" }).click();
  await dialog.getByText("Share link created").waitFor();
  await dialog.getByRole("listitem").nth(2).waitFor().catch(() => {});
  check(await dialog.getByRole("listitem").count() === 3, "creating a link from the dialog adds it");
  const newest = (await call("list_share_links", { course_id: course.id })).find((l) => l.id !== open.id && l.id !== book.id);
  check(newest?.guestbook === "name", `it has the chosen guestbook (${newest?.guestbook})`);
  check((await axe(page, '[role="dialog"]')).length === 0, `axe: share dialog ${(await axe(page, '[role="dialog"]')).join(", ")}`);
  const item = dialog.getByRole("listitem").filter({ hasText: newest.url.split("/s/")[1] });
  await item.getByRole("button", { name: "Publish update" }).click();
  await dialog.getByText(/Published\./).waitFor();
  check((await call("list_share_links", { course_id: course.id })).find((l) => l.id === newest.id).version === 2, "Publish update makes version 2");
  await item.getByRole("button", { name: "Delete…" }).click();
  await item.getByRole("button", { name: "Delete for good" }).click();
  await dialog.getByText("Deleted the link and its results.").waitFor();
  check((await fetch(newest.url)).status === 404, "a deleted link is gone (404)");
  await page.keyboard.press("Escape");

  /* ------------------------------------------------------------ password */
  check((await callErr("create_share_link", { course_id: course.id, password: "seven77" })) !== null, "a password shorter than 8 characters is refused");
  const locked = await call("create_share_link", { course_id: course.id, password: "open sesame" });
  check(locked.has_password === true, "create_share_link takes a password");
  const gate = await fetch(locked.url);
  const gateHtml = await gate.text();
  check(gate.ok && gateHtml.includes('type="password"') && !gateHtml.includes('"standard":"web"'), "a password link shows the password form, not the course loader");
  const lockedCourse = locked.url.replace("/s/", "/api/live/") + "/course";
  check((await fetch(lockedCourse)).status === 401, "its course data refuses a request without the password cookie");
  check((await fetch(locked.url.replace("/s/", "/api/live/") + "/events", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ session: "d".repeat(32), status: "passed", progress: 1 }) })).status === 401, "its events refuse a request without the cookie");
  const pwCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const pw = await pwCtx.newPage();
  await pw.goto(locked.url);
  check((await axe(pw)).length === 0, "the password page has no axe violations");
  await pw.fill("#password", "wrong guess");
  await pw.click("button:has-text('Open the course')");
  check(await pw.getByRole("alert").filter({ hasText: "isn't right" }).count() === 1, "a wrong password says so");
  await pw.fill("#password", "open sesame");
  await pw.click("button:has-text('Open the course')");
  await pw.getByRole("button", { name: /Start course/ }).click();
  await pw.getByRole("heading", { name: "First lesson" }).waitFor();
  check(true, "the right password opens the course (data loads with the cookie)");
  await call("update_share_link", { course_id: course.id, share_id: locked.id, password: "new secret" });
  await pw.goto(locked.url);
  check(await pw.locator("#password").count() === 1, "changing the password signs out everyone who entered the old one");
  await call("update_share_link", { course_id: course.id, share_id: locked.id, password: null });
  const listed = (await call("list_share_links", { course_id: course.id })).find((l) => l.id === locked.id);
  check(listed.has_password === false && (await (await fetch(locked.url)).text()).includes('"standard":"web"'), "removing the password opens the link to anyone with it");
  await pwCtx.close();
  await call("turn_off_share_link", { course_id: course.id, share_id: locked.id, delete: true });

  /* ------------------------------------------------------------ expiry, off, delete */
  await call("update_share_link", { course_id: course.id, share_id: open.id, expires_at: new Date(Date.now() - 60_000).toISOString() });
  const exp = await fetch(open.url);
  check(exp.status === 410 && (await exp.text()).includes("This link has expired"), `an expired link says so (${exp.status})`);
  const course410 = await fetch(html.match(/fetch\("([^"]+)"/)?.[1] ?? ev.replace(/\/events$/, "/course"));
  check(course410.status === 410, `the expired link's course URL is closed too (${course410.status})`);
  check((await fetch(ev, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ session: "c".repeat(32), status: "passed", progress: 1 }) })).status === 404, "an expired link takes no more reports");
  check((await call("list_share_links", { course_id: course.id })).find((l) => l.id === open.id).status === "expired", "the link shows as expired");
  await call("update_share_link", { course_id: course.id, share_id: open.id, expires_at: null });
  check((await fetch(open.url)).ok, "clearing the expiry reopens it");
  await call("turn_off_share_link", { course_id: course.id, share_id: open.id });
  const off = await fetch(open.url);
  check(off.status === 410 && (await off.text()).includes("withdrawn"), `a turned-off link says the course was withdrawn (${off.status})`);
  check((await call("get_share_results", { course_id: course.id, share_id: open.id })).learners === 3, "turning off keeps its results");
  await call("turn_off_share_link", { course_id: course.id, share_id: book.id, delete: true });
  check((await fetch(book.url)).status === 404, "delete: the link is gone");
  check(/doesn't belong|doesn't exist/.test((await callErr("get_share_results", { course_id: course.id, share_id: book.id })) ?? ""), "delete: its results are gone");
  check((await fetch(`${base}/s/not-a-real-token-123456`)).status === 404, "an unknown link is 404");
} finally {
  await call("delete_course", { course_id: course.id, confirm_title: TITLE }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  // Revoke the token this run made.
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN_NAME}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click()).catch((e) => console.log("cleanup:", e.message));
  await page.waitForTimeout(500);
  await browser.close();
}
