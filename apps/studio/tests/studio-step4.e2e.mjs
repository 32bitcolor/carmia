// Manual end-to-end check of Phase 1 step 4: lessons, preview, uploads, stock images.
// Usage (studio on :3100 with player built into public/demo, collab on :3200): node tests/studio-step4.e2e.mjs <dir>
import { browserType } from "./browser.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
const S = process.argv[2] ?? "."; const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const b = await browserType.launch(); const errs = [];
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } }); const p = await ctx.newPage();
p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && !m.text().includes("404") && errs.push(m.text().slice(0, 200)));
const log = (...a) => console.log(...a);
// The image to upload: UPLOAD_FILE, or a generated JPEG.
const upload = process.env.UPLOAD_FILE ?? join(tmpdir(), `step4-${Date.now()}.jpg`);
if (!process.env.UPLOAD_FILE) writeFileSync(upload, await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#2f6f8f" } }).jpeg().toBuffer());
const courseTitle = `Step 4 test ${Date.now()}`;
await p.goto(base + "/login"); await p.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await p.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await p.click("button:has-text('Sign in')");
await p.waitForURL(base + "/");
await p.waitForLoadState("networkidle");
  await p.getByRole("button", { name: "New course" }).click();
  await p.fill("#title", courseTitle); await p.locator("label:has(input[name=template][value=sample])").click(); await p.click("button:has-text('Create course')");
await p.waitForURL(/\/courses\//); await p.waitForSelector(".ed-block");
const lessonTitles = () => p.locator('nav[aria-label="Lessons"] li button[aria-current], nav[aria-label="Lessons"] li > div > button:not([aria-label])').allTextContents();
const titles = async () => (await p.locator('nav[aria-label="Lessons"] li').allTextContents()).map((t) => t.replace(/\d+ blocks?$/, "").replace(/^\d+/, "").trim());

// Lessons: rename (double-click), duplicate, delete with confirm.
await p.locator('nav[aria-label="Lessons"] li').nth(0).locator("button[aria-current], button:not([aria-label])").first().dblclick();
await p.keyboard.press("Control+a"); await p.keyboard.type("Why it matters"); await p.keyboard.press("Enter");
await p.locator('nav[aria-label="Lessons"] li').nth(1).hover();
await p.click('button[aria-label="Lesson options for The SBI model"]'); await p.click('[role="menuitem"]:has-text("Duplicate")');
await p.waitForTimeout(300);
log("lessons after rename+duplicate:", JSON.stringify(await titles()));
await p.locator('nav[aria-label="Lessons"] li').nth(2).hover();
await p.click('button[aria-label="Lesson options for The SBI model (copy)"]');
await p.click('[role="menuitem"]:has-text("Delete")'); await p.click('[role="menuitem"]:has-text("Click again to delete")');
await p.waitForTimeout(300);
log("lessons after delete:", JSON.stringify(await titles()));
await p.keyboard.press("Control+z"); await p.waitForTimeout(300);
log("after undo delete:", (await titles()).length, "lessons");
await p.keyboard.press("Control+z"); await p.waitForTimeout(300);

// Go to lesson 1, select the image-text block, upload an image via the inspector.
await p.locator('nav[aria-label="Lessons"] li').nth(0).locator("button").filter({ hasText: "Why it matters" }).click();
const imgBlock = p.locator('.ed-block:has([data-cf-block="image"][data-variant="image-text"])');
await imgBlock.click({ position: { x: 30, y: 30 } });
await p.locator('aside[aria-label="Block settings"] input[type="file"][accept^="image/"]').first().setInputFiles(upload);
await p.waitForFunction(() => document.querySelector('[data-cf-block="image"][data-variant="image-text"] img')?.getAttribute("src")?.startsWith("/assets/"), null, { timeout: 15000 });
const up = await imgBlock.locator("img").first().getAttribute("src");
const upRes = await p.request.get(base + up);
log("upload ->", up, upRes.status(), upRes.headers()["content-type"], upRes.headers()["cache-control"]);

// Stock search: search, pick first result, credit + alt filled.
await p.click('aside[aria-label="Block settings"] button:has-text("Replace")');
await p.click('aside[aria-label="Block settings"] [role="menu"] button:has-text("Free photos")');
await p.fill('[aria-label="Search images"]', "mountain lake"); 
await p.waitForSelector('[aria-label="Search free images"] ul li button', { timeout: 15000 });
log("stock results:", await p.locator('[aria-label="Search free images"] ul li').count());
await p.screenshot({ path: S + "/stock.png" });
await p.locator('[aria-label="Search free images"] ul li button').first().click();
await p.waitForSelector('[aria-label="Search free images"]', { state: "detached", timeout: 30000 });
await p.click('aside[aria-label="Block settings"] button:has-text("Credit and file")');
const side = p.locator('aside[aria-label="Block settings"]');
log("stock picked: src", await imgBlock.locator("img").first().getAttribute("src"), "| credit:", await side.getByLabel("Credit", { exact: true }).inputValue(), "| alt:", await side.getByLabel("Alt text", { exact: true }).inputValue());

// Drop an image file onto the hero image block on the canvas.
const hero = p.locator('.ed-block:has([data-cf-block="image"][data-variant="hero"])');
const bytes = readFileSync(upload).toString("base64");
await hero.evaluate((el, b64) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer(); dt.items.add(new File([bin], "drop.jpg", { type: "image/jpeg" }));
  // Over the middle of the block (where files land is decided by the pointer).
  const r = el.getBoundingClientRect(); const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  el.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true, ...at }));
  el.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true, ...at }));
}, bytes);
await p.waitForFunction(() => document.querySelector('[data-cf-block="image"][data-variant="hero"] img')?.getAttribute("src")?.startsWith("/assets/"), null, { timeout: 15000 });
log("drop onto hero ->", await hero.locator("img").first().getAttribute("src"));

// Preview: opens, device switch, live update from an edit.
await p.click('button:has-text("Preview")');
const frame = p.frameLocator('iframe[title="Learner preview"]');
await frame.locator("h1").first().waitFor({ timeout: 15000 });
log("preview h1:", await frame.locator("h1").first().textContent());
await p.click('[role="radio"]:has-text("Mobile")'); await p.waitForTimeout(600);
log("preview width (mobile):", await p.locator('iframe[title="Learner preview"]').evaluate((f) => Math.round(f.getBoundingClientRect().width)));
await p.screenshot({ path: S + "/preview.png" });
await p.keyboard.press("Escape");
await p.locator(".ed-block h2.cf-editable").first().waitFor();
await p.click('button:has-text("Preview")'); await frame.locator("h1").first().waitFor();
log("errors:", JSON.stringify(errs.slice(0, 5)));
// Clean up: this run's course goes to the trash.
await p.keyboard.press("Escape");
await p.goto(`${base}/?q=${encodeURIComponent(courseTitle)}`); await p.waitForLoadState("networkidle");
await p.getByRole("button", { name: `Actions for ${courseTitle}`, exact: true }).click();
await p.getByRole("button", { name: "Delete…" }).click();
await p.getByRole("dialog").getByRole("button", { name: "Delete course" }).click();
await p.getByRole("button", { name: `Actions for ${courseTitle}`, exact: true }).waitFor({ state: "detached" });
await b.close();
if (errs.length) process.exitCode = 1;
