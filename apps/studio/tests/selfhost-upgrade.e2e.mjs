// Upgrade test for a self-hosted install: fill the old version with work, upgrade it (carmia upgrade), then check
// that everything is still there and still opens. Test installs only: it claims the owner account.
//   STUDIO_URL=http://… STATE=/private/dir SETUP_TOKEN=… node tests/selfhost-upgrade.e2e.mjs seed
//   STUDIO_URL=http://… STATE=/private/dir node tests/selfhost-upgrade.e2e.mjs verify
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { browserType } from "./browser.mjs";
import { PNG } from "../../../packages/import/src/fixtures/build.ts";

const mode = process.argv[2], base = process.env.STUDIO_URL, dir = process.env.STATE;
if (!["seed", "verify"].includes(mode) || !base || !dir) throw new Error("Usage: STUDIO_URL=… STATE=… node selfhost-upgrade.e2e.mjs seed|verify");
const file = `${dir}/state.json`;
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; return ok; };
const attempt = async (msg, fn) => { try { const r = await fn(); check(r !== false, msg); } catch (e) { check(false, `${msg}: ${String(e.message ?? e).split("\n")[0]}`); } };
const sha = (b) => createHash("sha256").update(b).digest("hex");
const connect = async (pat) => {
  const mcp = new Client({ name: "selfhost-upgrade", version: "1.0.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${pat}` } } }));
  const call = async (name, args = {}) => { const r = await mcp.callTool({ name, arguments: args }); if (r.isError) throw new Error(`${name}: ${r.content[0]?.text}`); return r; };
  const json = async (name, args) => { const t = (await call(name, args)).content.find((c) => c.type === "text")?.text ?? ""; return JSON.parse(t.slice(t.search(/[[{]/))); };
  return { mcp, call, json };
};
const courseText = async (call, id) => (await call("get_course", { course_id: id })).content.map((c) => c.text ?? "").join("\n");
/** What a learner who comes back sees: the lesson the player opens at. */
const learnerView = async (context, url) => { const p = await context.newPage(); await p.goto(url, { waitUntil: "networkidle" }); const text = (await p.locator("body").innerText()).replace(/\s+/g, " ").trim(); await p.close(); return text; };

const browser = await browserType.launch();
const newContext = browser.newContext.bind(browser);
browser.newContext = async (o) => { const c = await newContext(o); c.setDefaultTimeout(15_000); return c; };
const view = { viewport: { width: 1400, height: 900 } };

if (mode === "seed") {
  const ctx = await browser.newContext(view), page = await ctx.newPage();
  const password = randomBytes(12).toString("hex"); // a test value, kept only in STATE
  await page.goto(`${base}/setup?token=${process.env.SETUP_TOKEN}`);
  for (const [k, v] of [["#name", "Upgrade Owner"], ["#email", "owner@selfhost.test"], ["#password", password], ["#confirm", password]]) await page.fill(k, v);
  await page.locator("form button[type=submit], form button").last().click();
  await page.waitForURL(base + "/welcome", { timeout: 30_000 });
  await page.getByRole("button", { name: "Skip setup" }).click();
  await page.waitForURL(base + "/", { timeout: 30_000 });
  await page.goto(base + "/settings/connections"); await page.fill("#t-name", "Upgrade"); await page.click("button:has-text('Create token')");
  const pat = await page.locator('[role="status"] code').first().textContent();
  const { mcp, call, json } = await connect(pat);
  const img = await (await page.request.post(`${base}/api/assets?name=dot.png`, { data: Buffer.from(PNG), headers: { "content-type": "image/png" } })).json();
  const imgSha = sha(await (await page.request.get(base + img.src)).body());
  const text = (heading, body) => ({ type: "text", variant: "heading-paragraph", content: { heading, body: `<p>${body}</p>` } });
  const course = await json("create_course", { title: "Upgrade course", lessons: [
    { title: "First lesson", blocks: [text("Before the upgrade", "Ünïcode, “quotes” & an em dash."), { type: "image", variant: "centered", content: { image: { src: img.src, alt: "A dot" } } }] },
    { title: "Second lesson", blocks: [text("Where the learner stopped", "Still here afterwards.")] },
  ] });
  const id = course.id;
  await json("save_snapshot", { course_id: id, name: "Before" });
  await json("add_source_content", { course_id: id, name: "Notes", text: "Source notes kept with the course." });
  const review = await json("create_review_link", { course_id: id });
  const share = await json("create_share_link", { course_id: id });
  const live = await json("create_live_package", { course_id: id });
  const learner = await browser.newContext(view);
  const lp = await learner.newPage(); await lp.goto(share.url, { waitUntil: "networkidle" });
  const start = lp.getByRole("button", { name: /start/i }).or(lp.getByRole("link", { name: /start/i })).first();
  if (await start.count()) await start.click();
  await lp.getByText("Second lesson").first().click(); await lp.getByText("Where the learner stopped").first().waitFor({ timeout: 15_000 });
  await lp.waitForTimeout(1500); await lp.close();
  const learnerText = await learnerView(learner, share.url);
  await learner.storageState({ path: `${dir}/learner.json` }); await ctx.storageState({ path: `${dir}/owner.json` });
  writeFileSync(file, JSON.stringify({ password, pat, id, img: img.src, imgSha, review: review.url, share: share.url, live: live.download_url, courseText: await courseText(call, id), learnerText }), { mode: 0o600 });
  check(true, `seeded; a returning learner sees: ${learnerText.slice(0, 120)}`);
  await mcp.close();
} else {
  const s = JSON.parse(readFileSync(file, "utf8"));
  console.log("health:", await (await fetch(base + "/api/health")).text());
  const ctx = await browser.newContext({ ...view, storageState: `${dir}/owner.json` }), page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
  await attempt("the owner is still signed in", async () => { await page.goto(base + "/"); await page.getByText("Upgrade course").first().waitFor({ timeout: 20_000 }); });
  await attempt("signing in with the same password works", async () => {
    const c = await browser.newContext(view), p = await c.newPage();
    await p.goto(base + "/login"); await p.fill("#email", "owner@selfhost.test"); await p.fill("#password", s.password); await p.keyboard.press("Enter");
    await p.getByText("Upgrade course").first().waitFor({ timeout: 20_000 }); await c.close();
  });
  await attempt("the picture is byte for byte the same", async () => sha(await (await page.request.get(base + s.img)).body()) === s.imgSha);
  let m;
  await attempt("the assistant's token still works", async () => { m = await connect(s.pat); });
  await attempt("the course reads exactly as before", async () => (await courseText(m.call, s.id)) === s.courseText);
  await attempt("the snapshot is there", async () => (await m.call("list_snapshots", { course_id: s.id })).content[0].text.includes("Before"));
  await attempt("the source content reads back", async () => { const l = await m.json("list_source_content", { course_id: s.id }); const id = (Array.isArray(l) ? l : l.sources ?? l.items)[0].id; return JSON.stringify((await m.call("get_source_content", { course_id: s.id, source_id: id })).content).includes("Source notes kept"); });
  const anon = await browser.newContext(view);
  await attempt("the old review link opens", async () => { const p = await anon.newPage(); const r = await p.goto(s.review); return r.ok(); });
  await attempt("the old share link brings a learner back to where they were", async () => { const c = await browser.newContext({ ...view, storageState: `${dir}/learner.json` }); const t = await learnerView(c, s.share); if (t !== s.learnerText) throw new Error(`now: ${t.slice(0, 120)}`); });
  await attempt("the old live package link still downloads", async () => { const r = await anon.request.get(s.live); return r.ok() && (await r.body()).subarray(0, 2).toString() === "PK"; });
  await attempt("the editor opens the course and an edit arrives live", async () => {
    await page.goto(`${base}/courses/${s.id}`); await page.locator(".ed-canvas").getByText("Before the upgrade").first().waitFor({ timeout: 30_000 });
    const c = JSON.parse(s.courseText.slice(s.courseText.search(/[[{]/))), lesson = c.lessons[0].id;
    await m.call("add_blocks", { course_id: s.id, lesson_id: lesson, blocks: [{ type: "text", variant: "paragraph", content: { body: "<p>Added after the upgrade.</p>" } }] });
    await page.locator(".ed-canvas").getByText("Added after the upgrade.").waitFor({ timeout: 15_000 });
  });
  await attempt("renderer: a lesson picture", async () => (await m.call("render_preview", { course_id: s.id })).content.some((c) => c.type === "image" && c.data.length > 5000));
  await attempt("renderer: PDF export", async () => { const r = await page.request.get(`${base}/api/courses/${s.id}/export?format=pdf`); if (!r.ok()) throw new Error(`${r.status()} ${(await r.text()).slice(0, 200)}`); return (await r.body()).subarray(0, 4).toString() === "%PDF"; });
  await attempt("SCORM export", async () => { const r = await page.request.get(`${base}/api/courses/${s.id}/export?format=scorm12`); return r.ok() && (await r.body()).subarray(0, 2).toString() === "PK"; });
  await attempt("a new upload is stored and served", async () => { const u = await (await page.request.post(`${base}/api/assets?name=after.png`, { data: Buffer.from(PNG), headers: { "content-type": "image/png" } })).json(); return (await page.request.get(base + u.src)).ok(); });
  check(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ").slice(0, 300) : ""}`);
  await m?.mcp.close();
}
await browser.close();
