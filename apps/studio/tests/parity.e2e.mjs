// Rise-parity editor features (Dec 2026): Paste list, Find and replace (Ctrl+H), the Survey block in the
// editor, survey results page. Studio on :3100, collab on :3200.
// Usage: node tests/parity.e2e.mjs [screenshot-dir]
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";
const S = process.argv[2] ?? "."; const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const b = await chromium.launch(); const errs = [];
const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && !/favicon|Download the React DevTools/.test(m.text()) && errs.push(m.text()));
const log = (...a) => console.log(...a);
const fail = (m) => { console.error("FAIL:", m); process.exitCode = 1; };
await p.goto(base + "/login"); await p.fill("#email", "owner@courseforge.local"); await p.fill("#password", "dev-password-123"); await p.click("button:has-text('Sign in')");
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

// 3. Insert a survey; the inspector shows its questions; the results page is reachable.
await p.click(".ed-inserter--always button"); await p.keyboard.type("survey"); await p.keyboard.press("Enter");
await p.waitForSelector('[data-cf-block="survey"] .cf-survey__card');
log("3 survey questions in canvas:", await p.locator('[data-cf-block="survey"] .cf-survey__q').count());
await p.screenshot({ path: `${S}/parity-survey-editor.png` });
await p.goto(`${base}/courses/${courseId}/surveys`);
await p.getByRole("heading", { name: "Survey results" }).waitFor();
const ax2 = await new AxeBuilder({ page: p }).withTags(TAGS).analyze();
if (ax2.violations.length) fail("axe survey results: " + ax2.violations.map((v) => v.id).join(", "));
log("3 results page:", await p.locator("main p.card").first().textContent().catch(() => "?"));

if (errs.length) fail("console errors: " + errs.slice(0, 5).join(" | "));
await b.close();
log(process.exitCode ? "FAILED" : "OK");
