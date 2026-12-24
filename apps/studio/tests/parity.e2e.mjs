// Editor features (Dec 2026): Paste list, Find and replace (Ctrl+H), the Survey block in the
// editor, survey results page. Studio on :3100, collab on :3200.
// Usage: node tests/parity.e2e.mjs [screenshot-dir]
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
const S = process.argv[2] ?? "."; const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const b = await browserType.launch(); const errs = [];
const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && !/favicon|Download the React DevTools/.test(m.text()) && errs.push(m.text()));
const log = (...a) => console.log(...a);
// next dev's own overlay (dev-only "insight" popups) can cover the page: keep it out of the way.
await p.addInitScript(() => new MutationObserver(() => document.querySelectorAll("nextjs-portal").forEach((e) => e.remove())).observe(document, { childList: true, subtree: true }));
const fail = (m) => { console.error("FAIL:", m); process.exitCode = 1; };
await p.goto(base + "/login"); await p.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await p.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await p.click("button:has-text('Sign in')");
await p.waitForURL(base + "/"); await p.waitForLoadState("networkidle");
await p.getByRole("button", { name: "New course" }).click();
await p.fill("#title", "Parity e2e"); await p.locator("label:has(input[name=template][value=blank])").click(); await p.click("button:has-text('Create course')");
await p.waitForURL(/\/courses\//); await p.waitForSelector(".ed-block");
const courseId = p.url().match(/courses\/([^/?#]+)/)[1];

// 1. Insert a list, paste three items.
await p.click(".ed-inserter--always button"); await p.keyboard.type("list"); await p.keyboard.press("Enter");
await p.waitForSelector('[data-cf-block="list"]');
const insp = p.locator('aside[aria-label="Block settings"]');
await insp.getByRole("button", { name: "Paste list" }).first().click();
await insp.getByRole("textbox", { name: /one per line/ }).fill("- Plan the talk\n2. Hold the talk\n\n• Follow up");
await insp.getByRole("button", { name: "Add 3 items" }).click();
await p.waitForFunction(() => document.querySelectorAll('[data-cf-block="list"] li').length === 6, null, { timeout: 5000 }).catch(() => fail("paste list"));
log("1 list items after paste:", await p.locator('[data-cf-block="list"] li').count());

// 2. Find and replace, course-wide.
await p.evaluate(() => document.activeElement?.blur?.());
await p.keyboard.press("Control+h");
const dlg = p.getByRole("dialog", { name: "Find and replace" });
await dlg.waitFor();
await dlg.getByLabel("Find").fill("talk");
await dlg.getByRole("status").first().waitFor();
log("2 status:", await dlg.locator("[role=status]").first().textContent());
await p.waitForTimeout(600); // let the dialog finish fading in
const ax = await new AxeBuilder({ page: p }).include('[role="dialog"]').withTags(TAGS).analyze();
if (ax.violations.length) fail("axe find/replace: " + ax.violations.map((v) => v.id + " " + v.nodes.map((n) => n.html.slice(0, 120) + " " + (n.any[0]?.message ?? "").slice(0, 90)).join(" | ")).join(", "));
await p.screenshot({ path: `${S}/parity-find-replace.png` });
await dlg.getByLabel("Replace with").fill("meeting");
await dlg.getByRole("button", { name: "Replace all" }).click();
await dlg.getByText(/Replaced 2 matches/).waitFor({ timeout: 5000 }).catch(() => fail("replace all"));
await p.keyboard.press("Escape");
const texts = await p.locator('[data-cf-block="list"] li').allTextContents();
if (!texts.some((t) => t.includes("Plan the meeting"))) fail("replacement not in canvas: " + texts.join(" | "));
await p.keyboard.press("Control+z"); await p.waitForTimeout(300);
const undone = await p.locator('[data-cf-block="list"] li').allTextContents();
log("2 after undo:", undone.filter((t) => /talk|meeting/.test(t)).join(" | "));

// 2b. Snapshots: save one, change the course, restore it (an automatic snapshot of the current version is kept).
await p.getByRole("button", { name: "More", exact: true }).last().click();
await p.getByRole("menuitem", { name: "Snapshots" }).click();
const sd = p.getByRole("dialog", { name: "Snapshots" });
await sd.getByLabel("Name this version").fill("Before replace");
await sd.getByRole("button", { name: "Save snapshot" }).click();
await sd.getByText("Snapshot saved.").waitFor({ timeout: 10000 }).catch(() => fail("snapshot save"));
await p.waitForTimeout(600);
const ax3 = await new AxeBuilder({ page: p }).include('[role="dialog"]').withTags(TAGS).analyze();
if (ax3.violations.length) fail("axe snapshots: " + ax3.violations.map((v) => v.id).join(", "));
await p.keyboard.press("Escape");
await p.waitForTimeout(500);
if (await p.locator("[role=dialog]").count()) fail("Escape didn't close Snapshots");
await p.keyboard.press("Control+h");
await dlg.getByLabel("Find").fill("Plan the talk");
await dlg.getByLabel("Replace with").fill("Changed later");
await dlg.getByRole("button", { name: "Replace all" }).click();
await p.keyboard.press("Escape");
await p.locator('[data-cf-block="list"] li', { hasText: "Changed later" }).waitFor();
await p.getByRole("button", { name: "More", exact: true }).last().click();
await p.getByRole("menuitem", { name: "Snapshots" }).click();
await sd.getByRole("button", { name: "Restore Before replace" }).click();
await sd.getByRole("button", { name: "Restore", exact: true }).click();
await sd.getByText("Restored “Before replace”.").waitFor({ timeout: 15000 }).catch(() => fail("snapshot restore"));
await p.screenshot({ path: `${S}/parity-snapshots.png` });
const autos = await sd.getByText("automatic").count();
await p.keyboard.press("Escape");
await p.locator('[data-cf-block="list"] li', { hasText: "Plan the talk" }).waitFor({ timeout: 10000 }).catch(() => fail("restore not in canvas"));
log("2b snapshot restored; automatic snapshots:", autos);

// 3. Insert a survey; the inspector shows its questions; the results page is reachable.
await p.click(".ed-inserter--always button"); await p.keyboard.type("survey"); await p.keyboard.press("Enter");
await p.waitForSelector('[data-cf-block="survey"] .cf-survey__card');
log("3 survey questions in canvas:", await p.locator('[data-cf-block="survey"] .cf-survey__q').count());
await p.screenshot({ path: `${S}/parity-survey-editor.png` });

// 4. Canvas layouts in the Templates tab: insert "Myth or fact"; its buttons keep working after fresh ids.
await p.click(".ed-inserter--always button");
await p.getByRole("tab", { name: "Templates" }).click();
await p.getByRole("textbox", { name: "Search templates" }).fill("canvas");
// The heading exactly: the "Browse canvas layouts" button matches loosely, and is there before the list loads.
await p.getByText("CANVAS LAYOUTS", { exact: true }).first().waitFor({ timeout: 10000 }).catch(() => fail("canvas layouts heading"));
log("4 canvas layouts listed:", await p.getByRole("button", { name: /^Canvas · / }).count());
await p.screenshot({ path: `${S}/parity-picker.png` });
await p.getByRole("button", { name: /^Canvas · Myth or fact/ }).click({ timeout: 8000 });
await p.waitForSelector('[data-cf-block="canvas"] .cf-cv__el[data-kind="button"]', { timeout: 10000 }).catch(() => fail("canvas template inserted"));
const cvEls = await p.locator('[data-cf-block="canvas"] .cf-cv__el').count();
if (cvEls !== 5) fail(`canvas template elements: ${cvEls}`);
log("4 canvas template inserted; elements:", cvEls);
await p.screenshot({ path: `${S}/parity-canvas-template.png` });

// 5. Manage blocks: tick two (Shift for a range), duplicate, style, delete, Escape.
const blockCount = () => p.locator(".ed-blocks > .ed-block").count();
const n0 = await blockCount();
await p.getByRole("button", { name: "Manage blocks" }).click();
const bar = p.getByRole("toolbar", { name: "Manage blocks" });
await bar.waitFor();
const boxes = p.getByRole("checkbox", { name: /block \d+$/ });
await boxes.nth(0).click();
await boxes.nth(1).click({ modifiers: ["Shift"] });
await bar.getByText(`2 of ${n0} selected`).waitFor({ timeout: 5000 }).catch(() => fail("range select"));
const ax5 = await new AxeBuilder({ page: p }).include('[aria-label="Manage blocks"]').withTags(TAGS).analyze();
if (ax5.violations.length) fail("axe manage bar: " + ax5.violations.map((v) => v.id + " " + v.nodes.map((n) => n.html.slice(0, 100)).join(" | ")).join(", "));
await bar.getByRole("button", { name: "Duplicate" }).click();
await p.waitForFunction((n) => document.querySelectorAll(".ed-blocks > .ed-block").length === n + 2, n0, { timeout: 5000 }).catch(() => fail("bulk duplicate"));
await bar.getByRole("button", { name: "Style" }).click();
await p.getByLabel("Background").selectOption("subtle");
await p.getByRole("button", { name: /Apply to 2 blocks/ }).click();
await p.waitForFunction(() => [...document.querySelectorAll(".ed-blocks > .ed-block")].filter((b) => b.querySelector('[data-surface="subtle"]')).length >= 2, null, { timeout: 5000 }).catch(() => fail("bulk style"));
await p.screenshot({ path: `${S}/parity-manage.png` });
await bar.getByRole("button", { name: "Delete" }).click();
await p.waitForFunction((n) => document.querySelectorAll(".ed-blocks > .ed-block").length === n, n0, { timeout: 5000 }).catch(() => fail("bulk delete"));
await p.keyboard.press("Escape");
await bar.waitFor({ state: "detached", timeout: 3000 }).catch(() => fail("Escape leaves manage mode"));
log("5 manage blocks: duplicate, style, delete OK; blocks", n0, "→", await blockCount());

// 6. Add lesson from template: a new lesson named after the template, holding its blocks.
const lessonsBefore = await p.locator('nav[aria-label="Lessons"] li').count().catch(() => 0);
await p.getByRole("button", { name: "Add lesson from template" }).click();
const lp = p.getByRole("dialog", { name: "Add lesson from template" });
await lp.getByText("LESSON TEMPLATES").waitFor({ timeout: 10000 }).catch(() => fail("lesson templates heading"));
await p.waitForFunction(() => getComputedStyle(document.querySelector('[role="dialog"][aria-label="Add lesson from template"]')).opacity === "1", null, { timeout: 5000 });
const ax6 = await new AxeBuilder({ page: p }).include('[role="dialog"][aria-label="Add lesson from template"]').withTags(TAGS).analyze();
if (ax6.violations.length) fail("axe lesson template picker: " + ax6.violations.map((v) => v.id + " " + v.nodes.map((n) => n.html.slice(0, 90) + " " + (n.any[0]?.message ?? "").slice(0, 110)).join(" | ")).join(", "));
await lp.getByRole("textbox", { name: "Search templates" }).fill("summary");
await lp.getByRole("button", { name: /^Summary/ }).click();
await p.waitForFunction(() => document.querySelector("[aria-label='Lesson title']")?.value === "Summary", null, { timeout: 10000 }).catch(() => fail("lesson from template opened"));
const tplBlocks = await p.locator(".ed-blocks > .ed-block").count();
if (tplBlocks !== 3) fail(`lesson from template blocks: ${tplBlocks}`);
await p.waitForTimeout(1500);
await p.screenshot({ path: `${S}/parity-lesson-template.png` });
await p.keyboard.press("ControlOrMeta+z");
await p.waitForFunction(() => document.querySelector("[aria-label='Lesson title']")?.value !== "Summary", null, { timeout: 5000 }).catch(() => fail("one undo removes the templated lesson"));
log("6 lesson from template: 3 blocks; undone in one step; lessons before", lessonsBefore);

await p.goto(`${base}/courses/${courseId}/surveys`);
await p.getByRole("heading", { name: "Survey results" }).waitFor();
const ax2 = await new AxeBuilder({ page: p }).withTags(TAGS).analyze();
if (ax2.violations.length) fail("axe survey results: " + ax2.violations.map((v) => v.id).join(", "));
log("3 results page:", await p.locator("main p.card").first().textContent().catch(() => "?"));

if (errs.length) fail("console errors: " + errs.slice(0, 5).join(" | "));
await b.close();
log(process.exitCode ? "FAILED" : "OK");
