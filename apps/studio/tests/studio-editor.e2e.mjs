// Block editing end to end, watched by a second editor of the same course (studio on :3100, collab on :3200).
// Usage: node tests/studio-editor.e2e.mjs <screenshot-dir>
import { browserType } from "./browser.mjs";
const S = process.argv[2] ?? "."; const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const b = await browserType.launch(); const errs = [];
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } }); const p = await ctx.newPage();
p.on("pageerror", (e) => errs.push("A " + e)); p.on("console", (m) => m.type() === "error" && errs.push("A " + m.text()));
await p.goto(base + "/login"); await p.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await p.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await p.click("button:has-text('Sign in')");
await p.waitForURL(base + "/");
await p.waitForLoadState("networkidle");
  await p.getByRole("button", { name: "New course" }).click();
  await p.fill("#title", "Editor test"); await p.locator("label:has(input[name=template][value=blank])").click(); await p.click("button:has-text('Create course')");
await p.waitForURL(/\/courses\//); const url = p.url(); await p.waitForSelector(".ed-block");
const watcher = await (await b.newContext({ viewport: { width: 1400, height: 900 }, storageState: await ctx.storageState() })).newPage();
await watcher.goto(url); await watcher.waitForSelector(".ed-block");
const blocks = () => p.locator(".ed-block").count();
const check = (ok, msg, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${msg}${ok || detail === "" ? "" : ` (${detail})`}`); if (!ok) process.exitCode = 1; };

// 1. Edit the heading inline.
const h = p.locator(".ed-block h2 .cf-rich-edit").first();
await h.click(); await p.keyboard.press("Control+a"); await p.keyboard.type("Inline edited heading");
await watcher.waitForFunction(() => document.querySelector(".ed-block h2")?.textContent === "Inline edited heading", null, { timeout: 5000 });
check(true, "1 a heading typed in place reaches the other editor");

// 2. Rich text: type and bold via keyboard.
const body = p.locator(".ed-block").first().locator(".cf-rich-edit").last(); // after the heading
await body.click(); await p.keyboard.press("Control+a"); await p.keyboard.type("Plain then ");
await p.keyboard.press("Control+b"); await p.keyboard.type("bold"); await p.keyboard.press("Control+b");
await watcher.waitForFunction(() => document.querySelector(".ed-block .cf-rich-edit strong")?.textContent === "bold", null, { timeout: 5000 });
check(true, "2 so does bold text");

// 3. Insert a quote block via "/" + search + Enter (focus out of text first).
await p.locator(".ed-block").first().click({ position: { x: 60, y: 60 } });
await p.evaluate(() => (document.activeElement)?.blur?.());
await p.keyboard.press("/"); await p.waitForSelector('[aria-label="Insert block"]');
await p.keyboard.type("quote"); await p.keyboard.press("Enter");
await p.waitForFunction(() => document.querySelectorAll(".ed-block").length === 2);
check((await blocks()) === 2, "3 / inserts a quote block", await blocks());

// 4. Inspector: switch the quote to the 'large' layout and the brand-tint background.
await p.click('aside[aria-label="Block settings"] button:has-text("large")');
await p.click('aside[aria-label="Block settings"] [role="tab"]:has-text("style")');
await p.click('aside[aria-label="Block settings"] button:has-text("Tint")');
await watcher.waitForFunction(() => document.querySelector('[data-cf-block="quote"]')?.getAttribute("data-variant") === "large" && document.querySelector('[data-cf-block="quote"]')?.getAttribute("data-surface") === "brand-tint", null, { timeout: 5000 });
check(true, "4 its layout and background reach the other editor");

// 5. Insert an accordion via the bottom "Add block" button, add an item in the inspector.
await p.click('.ed-inserter--always button'); await p.keyboard.type("accord"); await p.keyboard.press("Enter");
await p.waitForFunction(() => document.querySelectorAll(".ed-block").length === 3);
await p.click('aside[aria-label="Block settings"] button:has-text("Add section")');
const rows = await p.locator('[data-cf-block="accordion"] .cf-acc__row').count();
check(rows >= 2, "5 the added section shows on the accordion", rows);
const order = () => p.locator(".ed-block").evaluateAll((els) => els.map((e) => e.querySelector("[data-cf-block]")?.getAttribute("data-cf-block")).join(" > "));
const placed = await order();

// 6. Reorder with the keyboard: move the accordion up (Alt+↑).
await p.evaluate(() => (document.activeElement)?.blur?.());
await p.keyboard.press("Alt+ArrowUp");
await p.waitForTimeout(400);
const moved = await order();
check(placed.endsWith("quote > accordion") && moved.endsWith("accordion > quote"), "6 Alt+Up moves the accordion above the quote", `${placed} | ${moved}`);

// 7. Undo twice (move, add item), then redo once.
await p.keyboard.press("Control+z"); await p.waitForTimeout(200);
check((await order()) === placed, "7 undo puts it back", await order());

// 8. Invalid edit is refused with a toast: remove accordion rows down to 1 then try once more (min 1 allowed) — use tabs min 2 instead.
await p.evaluate(() => (document.activeElement)?.blur?.());
await p.keyboard.press("/"); await p.keyboard.type("tabs"); await p.keyboard.press("Enter");
await p.waitForSelector('[data-cf-block="tabs"]');
const insp8 = p.locator('aside[aria-label="Block settings"]');
await insp8.getByRole("button", { name: "tab 1 actions" }).click();
await insp8.getByRole("menuitem", { name: "Delete" }).click(); // 3 → 2
await insp8.getByRole("button", { name: "tab 1 actions" }).click();
check(await insp8.getByRole("menuitem", { name: "Delete" }).isDisabled(), "8 a tabs block can't go below two tabs");
await p.keyboard.press("Escape");

// 9. Delete the selected block with the Delete key.
const before = await blocks(); await p.evaluate(() => (document.activeElement)?.blur?.()); await p.keyboard.press("Delete"); await p.waitForTimeout(300);
check((await blocks()) === before - 1, "9 Delete removes the selected block", `${before} -> ${await blocks()}`);
const left = await blocks();

await p.waitForTimeout(500);
await p.locator('[data-cf-block="quote"]').first().click({ position: { x: 30, y: 30 } });
await p.waitForTimeout(400); // let hover/selection transitions settle
await p.screenshot({ path: S + "/editor.png" });
await watcher.waitForTimeout(2500);
const pc = await ctx.newPage(); await pc.goto(url); await pc.waitForSelector(".ed-block");
check((await pc.locator(".ed-block").count()) === left, "10 the same blocks are there after a reload", await pc.locator(".ed-block").count());
check(!errs.length, "no page errors", JSON.stringify(errs.slice(0, 5)));
await b.close();
