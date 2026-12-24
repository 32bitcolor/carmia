// Manual end-to-end check of the studio + collab server: two browsers edit one course live.
// Usage (STUDIO_URL, default :3100, with its collaboration server): node tests/studio-collab.e2e.mjs <screenshot-dir>
import { browserType, cutOff } from "./browser.mjs";
const S = process.argv[2] ?? "."; const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const run = Date.now().toString(36);
const renamed = `Renamed live by A ${run}`;
const b = await browserType.launch();
const errs = [];
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const a = await b.newContext({ viewport: { width: 1440, height: 900 } }); const pa = await a.newPage();
pa.on("pageerror", e => cutOff(e) || errs.push("A " + e)); pa.on("console", m => m.type() === "error" && errs.push("A " + m.text()));
await pa.goto(process.env.SETUP_TOKEN ? `${base}/setup?token=${process.env.SETUP_TOKEN}` : base + "/");
console.log("landed:", pa.url());
if (pa.url().includes("/setup")) {
  await pa.fill("#name", "AJ Funk"); await pa.fill("#email", "owner@courseforge.local"); await pa.fill("#password", "dev-password-123");
  await pa.click("button:has-text('Create account')");
} else { await pa.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await pa.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await pa.click("button:has-text('Sign in')"); }
await pa.waitForURL(base + "/");
await pa.waitForLoadState("networkidle");
  await pa.getByRole("button", { name: "New course" }).click();
  await pa.fill("#title", `Feedback (studio test ${run})`); await pa.locator("label:has(input[name=template][value=sample])").click(); await pa.click("button:has-text('Create course')");
await pa.waitForURL(/\/courses\//); const url = pa.url();
await pa.waitForSelector("[data-cf-block]", { timeout: 20000 });
console.log("A blocks on lesson 1:", await pa.locator("[data-cf-block]").count());
// Second editor (same account, different browser) joins.
const c2 = await b.newContext({ viewport: { width: 1440, height: 900 }, storageState: await a.storageState() }); const pb = await c2.newPage();
pb.on("pageerror", e => cutOff(e) || errs.push("B " + e));
await pb.goto(url); await pb.waitForSelector("[data-cf-block]", { timeout: 20000 });
await pa.waitForTimeout(800);
console.log("presence avatars A sees:", await pa.locator('[aria-label$="editor"], [aria-label$="editors"]').locator("span").count());
check((await pa.locator('[aria-label$="editor"], [aria-label$="editors"]').locator("span").count()) > 0, "A sees who else is editing");
// A edits the title and theme; B should see both without reloading.
await pa.fill('input[aria-label="Course title"]', renamed);
await pa.getByRole("button", { name: "Theme", exact: true }).click();
await pa.getByRole("dialog", { name: "Theme" }).getByRole("radio", { name: /Nocturne/ }).click();
await pa.getByRole("dialog", { name: "Theme" }).getByRole("button", { name: "Done" }).click();
await pb.waitForFunction((t) => document.querySelector('input[aria-label="Course title"]')?.value === t, renamed, { timeout: 5000 });
console.log("B sees title:", await pb.inputValue('input[aria-label="Course title"]'), "| B canvas mode:", await pb.locator(".cf-theme").getAttribute("data-mode"));
check(true, "B sees A's new title without reloading");
check((await pb.locator(".cf-theme").getAttribute("data-mode")) === "dark", "B sees A's new theme");
// B adds a lesson; A sees it.
const lessonsBefore = await pa.locator('nav[aria-label="Lessons"] li').count();
await pb.getByRole("button", { name: "Add lesson", exact: true }).click();
await pa.waitForFunction((n) => [...document.querySelectorAll('nav[aria-label="Lessons"] li')].length === n + 1, lessonsBefore, { timeout: 5000 });
console.log("A lesson count after B adds:", await pa.locator('nav[aria-label="Lessons"] li').count());
check(true, "A sees the lesson B added");
await pa.click('nav[aria-label="Lessons"] li:nth-child(2) button'); await pa.waitForTimeout(1500);
await pa.screenshot({ path: S + "/studio-editor.png" });
await pb.waitForTimeout(2500); // let the collab server's debounced save run
// Persistence: reload in a fresh page and the changes are still there.
const pc = await a.newPage(); await pc.goto(url); await pc.waitForSelector("[data-cf-block]");
console.log("after reload title:", await pc.inputValue('input[aria-label="Course title"]'), "lessons:", await pc.locator('nav[aria-label="Lessons"] li').count());
check((await pc.inputValue('input[aria-label="Course title"]')) === renamed && (await pc.locator('nav[aria-label="Lessons"] li').count()) === lessonsBefore + 1, "the changes are still there after a reload");
await pc.goto(base + "/"); await pc.waitForTimeout(800); await pc.screenshot({ path: S + "/studio-dashboard.png" });
const exp = await pc.request.get(url.replace("/courses/", "/api/courses/") + "/export");
const j = await exp.json(); console.log("export:", exp.status(), j.title, j.theme.preset, j.lessons.length, "lessons");
check(exp.status() === 200 && j.title === renamed && j.theme.preset === "nocturne" && j.lessons.length === lessonsBefore + 1, "the export has them too");
// Clean up: delete this run's course from the library.
// Close both editors first: an open one keeps asking whether it may still edit, and a deleted course answers 404.
await pa.close(); await pb.close();
await pc.goto(`${base}/?q=${run}`); await pc.waitForLoadState("networkidle");
await pc.getByRole("button", { name: `Actions for ${renamed}`, exact: true }).click();
await pc.getByRole("button", { name: "Delete…" }).click();
await pc.getByRole("dialog").getByRole("button", { name: "Delete course" }).click();
await pc.getByRole("button", { name: `Actions for ${renamed}`, exact: true }).waitFor({ state: "detached" });
check(!errs.length, `no page errors ${errs[0] ?? ""}`);
await b.close();
