// Block clipboard (Rise's copy and paste of blocks): MCP copy_blocks between courses (fresh ids, banks and glossary
// terms come along, notes about lesson links, cut), then the editor: Ctrl+C in one course and Ctrl+V in another
// tab, undo, Ctrl+X, the block menu's Copy / Paste (axe on the open menu), Manage blocks' Copy, and text copy and
// paste inside a block left alone, and the fallbacks Safari and Firefox rely on (no clipboard events outside
// editable content, the async clipboard refused).
// Needs the studio (STUDIO_URL, default :3100) with its collaboration server. Usage: node tests/block-clipboard.e2e.mjs [outDir]
import AxeBuilder from "@axe-core/playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2];
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
let failed = 0;
const check = (ok, what) => (console.log(`${ok ? "✓" : "✗"} ${what}`), ok || (failed++, (process.exitCode = 1)));

// Only Chromium asks for the clipboard; the others use what a real Firefox or Safari allows.
const chromium = browserType.name() === "chromium";
const b = await browserType.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...(chromium && { permissions: ["clipboard-read", "clipboard-write"] }) });
const page = await ctx.newPage();
await page.goto(base + "/login");
await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections");
// Unique names: the test server is shared, so nothing here may collide with someone else's.
const run = Date.now();
const tokenName = `Block clipboard e2e ${run}`;
await page.fill("#t-name", tokenName);
await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();

const client = new Client({ name: "block-clipboard-e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  const at = [text.indexOf("{"), text.indexOf("[")].filter((i) => i >= 0).sort((x, y) => x - y)[0] ?? 0;
  try {
    return JSON.parse(text.slice(at));
  } catch {
    return text;
  }
};
const fails = async (name, args, re) => {
  try {
    await call(name, args);
    return false;
  } catch (e) {
    return re.test(e.message);
  }
};

const text = (h, body = "<p>Body.</p>") => ({ type: "text", variant: "heading-paragraph", content: { heading: h, body } });
const titleA = `Clipboard A ${run}`;
const titleB = `Clipboard B ${run}`;
const made = [];
try {
  const a = await call("create_course", {
    title: titleA,
    lessons: [
      { title: "First", blocks: [text("A1", '<p>Give <a href="#term:sbi">SBI</a> feedback.</p>'), text("A2")] },
      { title: "Second", blocks: [text("A3")] },
    ],
  });
  const aId = a.course_id ?? a.id;
  made.push([aId, titleA]);
  const lessonsA = (await call("get_course", { course_id: aId, detail: "full" })).lessons;
  await call("add_blocks", { course_id: aId, lesson_id: lessonsA[0].id, blocks: [{ type: "button", variant: "stack", content: { heading: "Go on", items: [{ label: "Next lesson", action: { kind: "lesson", lessonId: lessonsA[1].id } }] } }] });
  await call("update_course", { course_id: aId, glossary: [{ id: "sbi", term: "SBI", definition: "<p>Situation, behavior, impact.</p>" }] });
  const b0 = await call("create_course", { title: titleB, lessons: [{ title: "Only", blocks: [text("B1")] }] });
  const bId = b0.course_id ?? b0.id;
  made.push([bId, titleB]);
  const get = (id) => call("get_course", { course_id: id, detail: "full" });

  // ------------------------------------------------------------------ MCP
  check((await client.listTools()).tools.some((t) => t.name === "copy_blocks"), "the server lists copy_blocks");
  let A = await get(aId);
  let B = await get(bId);
  const [a1, a2, btn] = A.lessons[0].blocks.map((x) => x.id);
  const r = await call("copy_blocks", { source_course_id: aId, block_ids: [btn, a1], target_course_id: bId, target_lesson_id: B.lessons[0].id, position: 0 });
  B = await get(bId);
  check(r.block_ids.length === 2 && B.lessons[0].blocks.map((x) => x.type).join() === "text,button,text" && B.lessons[0].blocks[0].content.heading === "A1", "copy_blocks pastes in course order at the position");
  check(!r.block_ids.includes(a1) && !r.block_ids.includes(btn), "copy_blocks gives fresh ids");
  check(B.glossary.some((g) => g.id === "sbi"), "copy_blocks brings the glossary term the text links to");
  check((r.notes ?? []).some((n) => /Second/.test(n)), `copy_blocks says the button links to a lesson of the source course (${(r.notes ?? []).join(" ")})`);
  const cut = await call("copy_blocks", { source_course_id: aId, block_ids: [a2], target_course_id: bId, target_lesson_id: B.lessons[0].id, after_block_id: B.lessons[0].blocks[0].id, remove_from_source: true });
  A = await get(aId);
  B = await get(bId);
  check(cut.removed_from_source === 1 && !A.lessons[0].blocks.some((x) => x.id === a2) && B.lessons[0].blocks[1].content.heading === "A2", "copy_blocks remove_from_source moves blocks between courses, after after_block_id");
  check(await fails("copy_blocks", { source_course_id: aId, block_ids: ["nope"], target_course_id: bId, target_lesson_id: B.lessons[0].id }, /No block nope/), "copy_blocks rejects unknown blocks");
  check(await fails("copy_blocks", { source_course_id: aId, block_ids: [a1], target_course_id: bId, target_lesson_id: "nope" }, /No lesson nope/), "copy_blocks rejects an unknown lesson");

  // ------------------------------------------------------------------ editor
  const count = (p) => p.locator(".ed-blocks > .ed-block").count();
  // Not .last(): Next's route announcer is a role="alert" after the toast in the DOM.
  const toast = (p) => p.locator('[role="alert"]:not(#__next-route-announcer__)');
  const open = async (p, id) => {
    await p.goto(`${base}/courses/${id}`);
    await p.locator(".ed-blocks > .ed-block").first().waitFor();
  };
  /** Select a block the way a person does: click its text, then Esc leaves the text with the block selected. */
  const pick = async (p, i) => {
    await p.locator(".ed-blocks > .ed-block").nth(i).locator("[contenteditable=true]").first().click();
    await p.keyboard.press("Escape");
    await p.waitForFunction((n) => document.activeElement === document.querySelectorAll(".ed-blocks > .ed-block")[n], i);
  };
  const tabA = page;
  await open(tabA, aId);
  await pick(tabA, 0);
  await tabA.keyboard.press("Control+C");
  await toast(tabA).filter({ hasText: "Copied 1 block" }).waitFor();
  check(true, "Ctrl+C on a selected block copies it");
  const sys = await tabA.evaluate(() => navigator.clipboard.readText().catch(() => ""));
  if (chromium) check(/Give SBI feedback\./.test(sys) && !/</.test(sys), `the system clipboard has the block's words as plain text (${JSON.stringify(sys.slice(0, 60))})`);

  const tabB = await ctx.newPage();
  await open(tabB, bId);
  const before = await count(tabB);
  await pick(tabB, 0);
  await tabB.keyboard.press("Control+V");
  await toast(tabB).filter({ hasText: `Pasted 1 block from “${titleA}”` }).waitFor();
  // The canvas shows a new block a render after the document changes (its drag order follows in an effect).
  await tabB.waitForFunction((n) => document.querySelectorAll(".ed-blocks > .ed-block").length === n, before + 1, { timeout: 5000 }).catch(() => {});
  check((await count(tabB)) === before + 1, "Ctrl+V in another course's tab pastes it after the selected block");
  check((await tabB.locator(".ed-blocks > .ed-block").nth(1).textContent()).includes("Give SBI feedback"), "the pasted block is the copied one, right after the selection");
  await tabB.keyboard.press("Control+Z");
  await tabB.waitForFunction((n) => document.querySelectorAll(".ed-blocks > .ed-block").length === n, before);
  check(true, "undo takes the paste back in one step");

  // Text copy and paste inside a block is left alone.
  const field = tabB.locator(".ed-blocks > .ed-block").first().locator("[contenteditable=true]").first();
  await field.click();
  await tabB.keyboard.press("Control+A");
  await tabB.keyboard.press("Control+C");
  await tabB.keyboard.press("End");
  await tabB.keyboard.press("Control+V");
  await tabB.waitForTimeout(400);
  check((await count(tabB)) === before, "Ctrl+C / Ctrl+V while typing in a block copy and paste text, not blocks");

  // Ctrl+X cuts; undo brings it back.
  await pick(tabB, 0);
  const n0 = await count(tabB);
  await tabB.keyboard.press("Control+X");
  await toast(tabB).filter({ hasText: "Cut 1 block" }).waitFor();
  await tabB.waitForFunction((n) => document.querySelectorAll(".ed-blocks > .ed-block").length === n, n0 - 1, { timeout: 5000 }).catch(() => {});
  check((await count(tabB)) === n0 - 1, "Ctrl+X cuts the selected block");
  await tabB.keyboard.press("Control+Z");
  await tabB.waitForFunction((n) => document.querySelectorAll(".ed-blocks > .ed-block").length === n, n0);
  check(true, "undo brings the cut block back");

  // The block menu: Copy, then Paste after this block (and axe on the open menu).
  await pick(tabB, 0);
  const tools = tabB.locator(".ed-blocks > .ed-block").first().getByRole("toolbar");
  await tools.getByRole("button", { name: "More block actions" }).click();
  const menu = tabB.getByRole("menu");
  await menu.waitFor();
  // Opened right after selecting the block: the Settings panel opening (and the canvas scrolling) must not close it.
  await tabB.waitForTimeout(800);
  check((await menu.count()) === 1 && (await tabB.evaluate(() => document.activeElement?.getAttribute("role"))) === "menuitem", "the menu stays open (and focused) while the Settings panel opens");
  const ax = await new AxeBuilder({ page: tabB }).include('[role="menu"]').withTags(TAGS).analyze();
  check(ax.violations.length === 0, `block menu: axe ${ax.violations.map((v) => v.id).join(", ") || "0 violations"}`);
  if (out) await tabB.screenshot({ path: `${out}/block-menu.png` });
  check((await menu.getByRole("menuitem").allTextContents()).join("|").match(/Copy.*\|Cut.*\|Paste after this block/), "the menu has Copy, Cut and Paste after this block");
  await tabB.keyboard.press("ArrowDown");
  await tabB.keyboard.press("ArrowDown");
  check((await tabB.evaluate(() => document.activeElement?.textContent)).includes("Paste"), "arrow keys move through the menu");
  await tabB.keyboard.press("Escape");
  await menu.waitFor({ state: "detached" });
  check(await tools.getByRole("button", { name: "More block actions" }).evaluate((e) => e === document.activeElement), "Esc closes the menu and returns focus to its button");
  await tools.getByRole("button", { name: "More block actions" }).click();
  await tabB.getByRole("menuitem", { name: /^Copy/ }).click();
  await toast(tabB).filter({ hasText: "Copied 1 block" }).waitFor();
  const n1 = await count(tabB);
  await tools.getByRole("button", { name: "More block actions" }).click();
  await tabB.getByRole("menuitem", { name: /Paste after this block/ }).click();
  await tabB.waitForFunction((n) => document.querySelectorAll(".ed-blocks > .ed-block").length === n, n1 + 1);
  check(true, "the block menu's Copy and Paste after this block");

  // Manage blocks: Copy the ticked blocks, paste them into the other course with nothing selected (end of lesson).
  await tabB.getByRole("button", { name: "Manage blocks" }).click();
  await tabB.getByRole("toolbar", { name: "Manage blocks" }).getByRole("button", { name: "Select all" }).click();
  const all = await count(tabB);
  await tabB.getByRole("toolbar", { name: "Manage blocks" }).getByRole("button", { name: "Copy", exact: true }).click();
  await toast(tabB).filter({ hasText: `Copied ${all} blocks` }).waitFor();
  check(true, "Manage blocks has Copy for the ticked blocks");
  await tabB.getByRole("button", { name: "Done" }).click();
  await tabA.bringToFront();
  const nA = await count(tabA);
  await tabA.keyboard.press("Escape");
  await tabA.locator("body").click({ position: { x: 5, y: 300 } }).catch(() => {});
  await tabA.keyboard.press("Escape");
  await tabA.keyboard.press("Control+V");
  await tabA.waitForFunction((n) => document.querySelectorAll(".ed-blocks > .ed-block").length === n, nA + all);
  check(true, `Ctrl+V with no block selected pastes ${all} blocks at the end of the lesson`);
  A = await get(aId);
  const ids = A.lessons[0].blocks.map((x) => x.id);
  check(new Set(ids).size === ids.length, "every pasted block has its own id");
  if (out) await tabA.screenshot({ path: `${out}/pasted.png` });

  // Safari-like browser: no copy, cut or paste events outside editable content, and the async clipboard refused
  // (as in Safari, or Firefox when the paste prompt is dismissed). The keyboard and menu fall back to this
  // browser's own last copy.
  const strict = await b.newContext({ viewport: { width: 1440, height: 900 }, storageState: await ctx.storageState() });
  await strict.addInitScript(() => {
    const editable = (t) => t instanceof Element && t.closest("[contenteditable=true], input, textarea");
    for (const type of ["copy", "cut", "paste"]) window.addEventListener(type, (e) => editable(e.target) || e.stopImmediatePropagation(), true);
    const no = () => Promise.reject(new DOMException("Not allowed", "NotAllowedError"));
    Object.defineProperty(navigator, "clipboard", { value: { read: no, write: no, writeText: no, readText: no } });
  });
  const tabS = await strict.newPage();
  await open(tabS, bId);
  const nS = await count(tabS);
  await pick(tabS, 0);
  await tabS.keyboard.press("Control+C");
  await toast(tabS).filter({ hasText: "Copied 1 block" }).waitFor();
  await tabS.keyboard.press("Control+V");
  await tabS.waitForFunction((n) => document.querySelectorAll(".ed-blocks > .ed-block").length === n, nS + 1);
  check(true, "without clipboard events (Safari), Ctrl+C and Ctrl+V still copy and paste a block");
  await pick(tabS, 1);
  await tabS.keyboard.press("Control+X");
  await tabS.waitForFunction((n) => document.querySelectorAll(".ed-blocks > .ed-block").length === n, nS);
  check(true, "…and Ctrl+X cuts");
  await toast(tabS).filter({ hasText: "Cut 1 block" }).waitFor();
  await pick(tabS, 0);
  await tabS.waitForTimeout(800); // the block's Settings open once the selection settles (it takes focus)
  const toolsS = tabS.locator(".ed-blocks > .ed-block").first().getByRole("toolbar");
  await toolsS.getByRole("button", { name: "More block actions" }).click();
  await tabS.getByRole("menu").waitFor();
  await tabS.getByRole("menuitem", { name: /^Copy/ }).click();
  await toast(tabS).filter({ hasText: "Copied 1 block" }).waitFor();
  await toolsS.getByRole("button", { name: "More block actions" }).click();
  await tabS.getByRole("menu").waitFor();
  await tabS.getByRole("menuitem", { name: /Paste after this block/ }).click();
  await tabS.waitForFunction((n) => document.querySelectorAll(".ed-blocks > .ed-block").length === n, nS + 1);
  check(true, "with the async clipboard refused, the menu's Copy and Paste use this browser's copy");
  await strict.close();
} finally {
  for (const [id, title] of made) await call("delete_course", { course_id: id, confirm_title: title }).catch((e) => console.log("cleanup:", e.message));
  await client.close();
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
  await b.close();
}
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
