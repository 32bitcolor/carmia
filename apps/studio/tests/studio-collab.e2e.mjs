// Manual end-to-end check of the studio + collab server: two browsers edit one course live.
// Usage (studio on :3100, collab on :3200): node tests/studio-collab.e2e.mjs <screenshot-dir>
import { chromium } from "@playwright/test";
const S = process.argv[2] ?? "."; const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const b = await chromium.launch();
const errs = [];
const a = await b.newContext({ viewport: { width: 1440, height: 900 } }); const pa = await a.newPage();
pa.on("pageerror", e => errs.push("A " + e)); pa.on("console", m => m.type() === "error" && errs.push("A " + m.text()));
await pa.goto(process.env.SETUP_TOKEN ? `${base}/setup?token=${process.env.SETUP_TOKEN}` : base + "/");
console.log("landed:", pa.url());
if (pa.url().includes("/setup")) {
  await pa.fill("#name", "AJ Funk"); await pa.fill("#email", "owner@courseforge.local"); await pa.fill("#password", "dev-password-123");
  await pa.click("button:has-text('Create account')");
} else { await pa.fill("#email", "owner@courseforge.local"); await pa.fill("#password", "dev-password-123"); await pa.click("button:has-text('Sign in')"); }
await pa.waitForURL(base + "/");
await pa.waitForLoadState("networkidle");
  await pa.getByRole("button", { name: "New course" }).click();
  await pa.fill("#title", "Feedback (studio test)"); await pa.locator("label:has(input[name=template][value=sample])").click(); await pa.click("button:has-text('Create course')");
await pa.waitForURL(/\/courses\//); const url = pa.url();
await pa.waitForSelector("[data-cf-block]", { timeout: 20000 });
console.log("A blocks on lesson 1:", await pa.locator("[data-cf-block]").count());
// Second editor (same account, different browser) joins.
const c2 = await b.newContext({ viewport: { width: 1440, height: 900 }, storageState: await a.storageState() }); const pb = await c2.newPage();
pb.on("pageerror", e => errs.push("B " + e));
await pb.goto(url); await pb.waitForSelector("[data-cf-block]", { timeout: 20000 });
await pa.waitForTimeout(800);
console.log("presence avatars A sees:", await pa.locator('[aria-label$="editor"], [aria-label$="editors"]').locator("span").count());
// A edits the title and theme; B should see both without reloading.
await pa.fill('input[aria-label="Course title"]', "Renamed live by A");
await pa.selectOption('select[aria-label="Theme"]', "nocturne");
await pb.waitForFunction(() => document.querySelector('input[aria-label="Course title"]')?.value === "Renamed live by A", null, { timeout: 5000 });
console.log("B sees title:", await pb.inputValue('input[aria-label="Course title"]'), "| B canvas mode:", await pb.locator(".cf-theme").getAttribute("data-mode"));
// B adds a lesson; A sees it.
const lessonsBefore = await pa.locator('nav[aria-label="Lessons"] li').count();
await pb.getByRole("button", { name: "Add lesson", exact: true }).click();
await pa.waitForFunction((n) => [...document.querySelectorAll('nav[aria-label="Lessons"] li')].length === n + 1, lessonsBefore, { timeout: 5000 });
console.log("A lesson count after B adds:", await pa.locator('nav[aria-label="Lessons"] li').count());
await pa.click('nav[aria-label="Lessons"] li:nth-child(2) button'); await pa.waitForTimeout(1500);
await pa.screenshot({ path: S + "/studio-editor.png" });
await pb.waitForTimeout(2500); // let the collab server's debounced save run
// Persistence: reload in a fresh page and the changes are still there.
const pc = await a.newPage(); await pc.goto(url); await pc.waitForSelector("[data-cf-block]");
console.log("after reload title:", await pc.inputValue('input[aria-label="Course title"]'), "lessons:", await pc.locator('nav[aria-label="Lessons"] li').count());
await pc.goto(base + "/"); await pc.waitForTimeout(800); await pc.screenshot({ path: S + "/studio-dashboard.png" });
const exp = await pc.request.get(url.replace("/courses/", "/api/courses/") + "/export");
const j = await exp.json(); console.log("export:", exp.status(), j.title, j.theme.preset, j.lessons.length, "lessons");
console.log("errors:", JSON.stringify(errs));
await b.close();
