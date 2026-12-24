// Custom canvas in the studio (Phase 5 step 5): an agent builds a canvas over
// MCP (with a broken trigger the validator catches) and fixes it with
// update_canvas; an author opens the canvas editor, drags and resizes with
// the mouse (snapping to the grid), nudges with the keyboard, adds and deletes
// elements, toggles "starts hidden", reads the triggers, and runs the preview.
// Needs the studio (STUDIO_URL, default :3100) with its collaboration server. Usage: node tests/canvas.e2e.mjs [outDir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? ".";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const run = Date.now().toString(36);
const TITLE = `Canvas e2e ${run}`;
const TOKEN = `Canvas e2e ${run}`;

const b = await browserType.launch();
const page = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const client = new Client({ name: "canvas-e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

/* ------------------------------------------------------------ the agent */
const schema = await call("get_block_schema", { type: "canvas" });
check(!!schema.content_schema?.properties?.triggers && schema.example?.content?.elements?.length > 0, "get_block_schema('canvas') has the schema and a working example");
const guidance = (await client.callTool({ name: "get_design_guidance", arguments: {} })).content[0].text;
check(/canvas \(custom canvas\)/.test(guidance) && /update_canvas/.test(guidance), "design guidance covers the canvas");

const canvas = {
  type: "canvas",
  content: {
    title: "Find the fault",
    aspect: "16:9",
    elements: [
      { id: "pic", name: "Photo", kind: "image", frame: { x: 0, y: 0, w: 50, h: 100 }, image: { src: "/golden/desk.jpg", alt: "A desk with a laptop" } },
      { id: "q", name: "Question", kind: "text", frame: { x: 55, y: 8, w: 40, h: 14 }, text: "<p><strong>What's wrong with this desk?</strong></p>" },
      { id: "btn", name: "Reveal button", kind: "button", frame: { x: 55, y: 30, w: 22, h: 11 }, text: "Show me", surface: "brand", shape: "pill", align: "center", valign: "center" },
      { id: "card", name: "Answer", kind: "shape", frame: { x: 55, y: 50, w: 40, h: 26 }, text: "<p>The screen faces the window: glare.</p>", surface: "raised", hidden: true },
    ],
    triggers: [{ id: "t1", on: "click", element: "btn", actions: [{ do: "show", target: "cardd" }, { do: "complete" }] }],
  },
};
const course = await call("create_course", { title: TITLE, lessons: [{ title: "Desk", blocks: [canvas] }, { title: "Next", blocks: [{ type: "text", content: { body: "<p>Next lesson.</p>" } }] }] });
const full = async () => (await call("get_course", { course_id: course.id, detail: "full" }));
const blockId = (await full()).lessons[0].blocks[0].id;
const v = await call("validate_course", { course_id: course.id });
check(v.issues.some((i) => i.code === "canvas-unknown-target") && v.issues.some((i) => i.code === "canvas-never-shown"), `validator flags the typo'd target and the answer nothing shows (${v.issues.filter((i) => i.code.startsWith("canvas")).map((i) => i.code).join(", ")})`);
const fixed = await call("update_canvas", {
  course_id: course.id,
  block_id: blockId,
  update_triggers: [{ id: "t1", actions: [{ do: "show", target: "card" }, { do: "set-state", target: "btn", state: "selected" }, { do: "complete" }] }],
  add_elements: [{ id: "tick", name: "Tick", kind: "icon", icon: "check", frame: { x: 88, y: 30, w: 7, h: 11 }, hidden: true }],
  add_triggers: [{ id: "t2", on: "click", element: "btn", actions: [{ do: "show", target: "tick" }] }],
});
check(fixed.problems?.length === 0, `update_canvas fixes it and reports no problems (${JSON.stringify(fixed.problems)})`);
const bad = await client.callTool({ name: "update_canvas", arguments: { course_id: course.id, block_id: blockId, update_elements: [{ id: "nope", text: "x" }] } });
check(bad.isError && /No element with id nope/.test(bad.content[0].text), "update_canvas explains an unknown element id");

/* ----------------------------------------------------------- the author */
await page.goto(`${base}/courses/${course.id}`);
await page.locator(".cf-cv__stage").first().click();
await page.getByRole("button", { name: "Open canvas editor" }).click();
const dlg = page.getByRole("dialog", { name: "Canvas editor" });
await dlg.waitFor();
await page.waitForTimeout(500);
check((await dlg.locator("[data-canvas-box]").count()) === 5, "the editor shows a selection box for each of the 5 elements");
check((await dlg.locator(".cf-cv__el[data-ghost]").count()) === 2, "elements that start hidden are ghosted");
await page.screenshot({ path: `${out}/canvas-editor.png` });
let ax = await new AxeBuilder({ page }).include('[aria-label="Canvas editor"]').withTags(TAGS).analyze();
check(ax.violations.length === 0, `editor has no WCAG 2.2 AA violations${ax.violations.length ? `: ${ax.violations.map((x) => `${x.id} (${x.nodes[0]?.target})`).join("; ")}` : ""}`);

const frameOf = async (id) => (await full()).lessons[0].blocks[0].content.elements.find((e) => e.id === id).frame;
// Drag the question by ~ 3 grid columns to the left: it snaps to the 24-column grid.
const box = dlg.locator('[data-canvas-box="q"]');
const r = await box.boundingBox();
const stage = await dlg.locator(".cf-cv__stage").boundingBox();
await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
await page.mouse.down();
await page.mouse.move(r.x + r.width / 2 - stage.width * 0.11, r.y + r.height / 2 + 4, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(400);
let f = await frameOf("q");
const onGrid = (n) => Math.abs(n / (100 / 24) - Math.round(n / (100 / 24))) < 0.02;
check(f.x < 50 && onGrid(f.x), `drag moves the question and snaps it to the grid (x ${f.x})`);
// Resize from the bottom-right handle.
const se = dlg.locator('[data-canvas-box="q"] ~ [data-handle="se"]');
const h = await se.boundingBox();
await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
await page.mouse.down();
await page.mouse.move(h.x + stage.width * 0.08, h.y + stage.height * 0.06, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(400);
const g = await frameOf("q");
check(g.w > f.w && g.h > f.h && g.x === f.x, `the corner handle resizes it (${f.w}×${f.h} → ${g.w}×${g.h})`);
// Keyboard: nudge and resize.
await box.focus();
await page.keyboard.press("ArrowRight");
await page.keyboard.press("Alt+ArrowDown");
await page.waitForTimeout(300);
f = await frameOf("q");
check(Math.abs(f.x - (g.x + 0.5)) < 0.01 && Math.abs(f.h - (g.h + 0.5)) < 0.01, "arrow keys nudge and Alt+arrows resize");
check(await dlg.getByRole("spinbutton", { name: "Left" }).inputValue() === String(f.x), "the position fields follow the selection");

// Add a text element, then delete it by keyboard.
await dlg.getByRole("button", { name: "Text", exact: true }).click();
await page.waitForTimeout(300);
check((await full()).lessons[0].blocks[0].content.elements.length === 6, "Text adds an element");
await dlg.locator("[data-canvas-box]").last().focus();
await page.keyboard.press("Delete");
await page.waitForTimeout(300);
check((await full()).lessons[0].blocks[0].content.elements.length === 5, "Delete removes it");

// Lines, video and drawn shapes.
await dlg.getByRole("button", { name: "Line", exact: true }).click();
await page.waitForTimeout(300);
let els = (await full()).lessons[0].blocks[0].content.elements;
check(els.at(-1).kind === "line" && els.at(-1).line.end === "arrow", "Line adds an arrow");
await dlg.locator(".cf-cv__line line").first().waitFor({ state: "attached" });
check(await dlg.getByText("Dash", { exact: true }).count() > 0, "line options show for a line");
await dlg.locator("[data-canvas-box]").last().focus();
await page.keyboard.press("Delete");
await dlg.getByRole("button", { name: "Video", exact: true }).click();
await page.waitForTimeout(300);
await dlg.getByText("Video: add a file").waitFor();
await dlg.getByRole("button", { name: /problem/ }).click();
check(await dlg.getByText(/has no file/).count() > 0, "an empty video is flagged");
await dlg.getByRole("button", { name: /problem/ }).click();
await dlg.locator("[data-canvas-box]").last().focus();
await page.keyboard.press("Delete");
await page.waitForTimeout(300);
els = (await full()).lessons[0].blocks[0].content.elements;
check(els.length === 5, "the new elements delete cleanly");

// Layers: "starts hidden" toggle; layer order.
await dlg.getByRole("button", { name: "Tick: starts hidden" }).click();
await page.waitForTimeout(300);
check((await full()).lessons[0].blocks[0].content.elements.find((e) => e.id === "tick").hidden === false, "the layers list toggles 'starts hidden'");
await dlg.getByRole("button", { name: "Send Tick back" }).click();
await page.waitForTimeout(300);
const ids = (await full()).lessons[0].blocks[0].content.elements.map((e) => e.id);
check(ids.indexOf("tick") === 3, `layer order changes (${ids.join(", ")})`);
await dlg.getByRole("button", { name: "Tick: starts visible" }).click();

// States: give the button a hover look.
await dlg.locator('[data-canvas-box="btn"]').click();
await dlg.getByRole("tab", { name: "Hover / focus" }).click();
await dlg.getByRole("spinbutton", { name: "Scale" }).fill("1.1");
await page.waitForTimeout(300);
check((await full()).lessons[0].blocks[0].content.elements.find((e) => e.id === "btn").states.hover?.scale === 1.1, "the States section sets a hover look");
await page.screenshot({ path: `${out}/canvas-element.png` });
check(/1 problem/.test(await dlg.getByRole("button", { name: /problem/ }).textContent()), "the editor flags the question dragged onto the photo (text on a picture)");

// Triggers tab: readable summaries and element pickers instead of ids.
await dlg.getByRole("tab", { name: /Triggers/ }).click();
check(await dlg.getByText("Click “Reveal button” → show, set state, complete").isVisible(), "triggers read as sentences");
await dlg.getByText("Click “Reveal button” → show, set state, complete").click();
check((await dlg.getByRole("combobox", { name: "Element" }).first().locator("option:checked").textContent()) === "Reveal button", "trigger fields pick elements by name");
await page.screenshot({ path: `${out}/canvas-triggers.png` });

// Device layouts (C6): a phone layout starts as a stacked column; moves on the phone leave the desktop alone.
await dlg.getByRole("tab", { name: "Element" }).click();
await dlg.getByRole("button", { name: "Phone", exact: true }).click();
check(await dlg.getByText("On phones this canvas stacks its elements in reading order").isVisible(), "Phone shows how the canvas stacks today and offers a layout");
await dlg.getByRole("button", { name: "Make a phone layout" }).click();
await page.waitForTimeout(900);
let cv = (await full()).lessons[0].blocks[0].content;
check(!!cv.devices?.phone?.aspect && cv.elements.every((e) => e.devices?.phone?.frame || e.devices?.phone?.hide), `Make a phone layout gives every element a phone frame (${cv.devices?.phone?.aspect})`);
const desktopQ = cv.elements.find((e) => e.id === "q").frame;
const phoneQ = cv.elements.find((e) => e.id === "q").devices.phone.frame;
const stageBox = await dlg.locator(".cf-cv__stage").boundingBox();
check(stageBox && stageBox.width <= 391 && Math.abs(stageBox.width / stageBox.height - { "1:1": 1, "4:5": 0.8, "3:4": 0.75, "2:3": 2 / 3, "9:16": 9 / 16 }[cv.devices.phone.aspect]) < 0.02, `the phone stage is 390 px wide in the phone shape (${Math.round(stageBox?.width)}×${Math.round(stageBox?.height)})`);
await page.screenshot({ path: `${out}/canvas-phone.png` });
await dlg.locator('[data-canvas-box="q"]').click();
await page.keyboard.press("Shift+ArrowDown");
await page.waitForTimeout(700);
cv = (await full()).lessons[0].blocks[0].content;
const q2 = cv.elements.find((e) => e.id === "q");
check(q2.devices.phone.frame.y > phoneQ.y && JSON.stringify(q2.frame) === JSON.stringify(desktopQ), "nudging on the phone moves only the phone frame");
await dlg.getByRole("button", { name: "Reset to the desktop position" }).click();
await page.waitForTimeout(700);
cv = (await full()).lessons[0].blocks[0].content;
check(!cv.elements.find((e) => e.id === "q").devices?.phone?.frame, "Reset to the desktop position drops the phone frame");
await dlg.getByRole("complementary", { name: "Layers" }).getByRole("button", { name: "Photo", exact: true }).click();
await dlg.getByLabel("Hide on phones").check();
await page.waitForTimeout(700);
cv = (await full()).lessons[0].blocks[0].content;
check(cv.elements.find((e) => e.id === "pic").devices.phone.hide === true && (await dlg.locator('[data-canvas-box="pic"]').count()) === 0, "Hide on phones hides the photo on phones only");
check(await dlg.getByText("not on phone").isVisible(), "the layers list marks it");
ax = await new AxeBuilder({ page }).include('[aria-label="Canvas editor"]').withTags(TAGS).analyze();
check(ax.violations.length === 0, `phone layout editor has no WCAG 2.2 AA violations${ax.violations.length ? `: ${ax.violations.map((x) => `${x.id} (${x.nodes[0]?.target})`).join("; ")}` : ""}`);
await dlg.getByRole("button", { name: "Tablet", exact: true }).click();
await dlg.getByRole("button", { name: "Make a tablet layout" }).click();
await page.waitForTimeout(700);
cv = (await full()).lessons[0].blocks[0].content;
check(cv.devices?.tablet?.aspect === "4:3", "Make a tablet layout starts a 4:3 tablet layout from the desktop one");
await dlg.getByRole("button", { name: "Phone", exact: true }).click();
await dlg.getByRole("button", { name: "Preview" }).click();
await page.waitForTimeout(900);
check((await dlg.locator('.cf-cv__el[data-el="pic"]').evaluate((n) => getComputedStyle(n).display)) === "none", "the phone preview leaves out the hidden photo");
await dlg.getByRole("button", { name: "Back to editing" }).click();
await dlg.getByRole("button", { name: "Desktop", exact: true }).click();
check((await dlg.locator("[data-canvas-box]").count()) === 5, "back on Desktop, everything is there");

// Preview runs the real canvas.
await dlg.getByRole("button", { name: "Preview" }).click();
await page.waitForTimeout(900);
const show = dlg.getByRole("button", { name: "Show me" });
check(!(await dlg.locator('.cf-cv__el[data-el="card"]').isVisible()) || (await dlg.locator('.cf-cv__el[data-el="card"]').getAttribute("data-visible")) === "false", "in the preview the answer starts hidden");
await show.click();
await page.waitForTimeout(500);
check((await dlg.locator('.cf-cv__el[data-el="card"]').getAttribute("data-visible")) === "true", "clicking the button in the preview shows the answer");
await page.screenshot({ path: `${out}/canvas-preview.png` });
ax = await new AxeBuilder({ page }).include('[aria-label="Canvas editor"]').withTags(TAGS).analyze();
check(ax.violations.length === 0, `preview has no WCAG 2.2 AA violations${ax.violations.length ? `: ${ax.violations.map((x) => `${x.id} (${x.nodes[0]?.target})`).join("; ")}` : ""}`);

await page.keyboard.press("Escape");
await page.waitForTimeout(300);
check((await dlg.count()) === 0, "Escape closes the editor");
const after = await call("validate_course", { course_id: course.id });
check(!after.issues.some((i) => i.code.startsWith("canvas") && i.severity === "error"), "the edited canvas validates");

// The layout gallery: Custom canvas opens it; pick a layout and it's inserted, ready to use.
await page.goto(`${base}/courses/${course.id}`);
await page.getByRole("button", { name: "Add block" }).last().click();
await page.getByRole("dialog", { name: "Insert block" }).getByRole("option", { name: /Custom canvas/ }).click();
const gal = page.getByRole("dialog", { name: "Canvas layouts" });
await gal.waitFor();
await page.waitForTimeout(800);
const cards = await gal.locator("[data-layout]").count();
check(cards >= 80, `the gallery shows every layout as a live preview (${cards})`);
check((await gal.locator(".cf-cv__stage").count()) === cards, "…each drawn by the real canvas renderer");
await page.screenshot({ path: `${out}/canvas-gallery.png` });
ax = await new AxeBuilder({ page }).include('[data-canvas-gallery]').withTags(TAGS).analyze();
check(ax.violations.length === 0, `gallery has no WCAG 2.2 AA violations${ax.violations.length ? `: ${ax.violations.map((x) => `${x.id} (${x.nodes[0]?.target})`).join("; ")}` : ""}`);
await gal.getByRole("navigation", { name: "Categories" }).getByRole("button", { name: /^Interactive/ }).click();
check((await gal.locator("[data-layout]").count()) === 9, "the Interactive category filters to its 9 layouts");
await page.keyboard.press("Escape");
check((await gal.count()) === 0, "Escape closes the gallery");
await page.getByRole("button", { name: "Add block" }).last().click();
await page.getByRole("dialog", { name: "Insert block" }).getByRole("option", { name: /Custom canvas/ }).click();
await gal.getByRole("navigation", { name: "Categories" }).getByRole("button", { name: /^Interactive/ }).click();
await gal.locator('[data-layout="builtin:canvas-tabs"]').click();
let ins;
for (let i = 0; i < 40 && !ins; i++) {
  await page.waitForTimeout(250);
  ins = (await full()).lessons[0].blocks.find((x) => x.type === "canvas" && x.content.title === "Before, during, after");
}
check(!!ins && ins.content.triggers.length === 4 && ins.content.elements.every((e) => !/^[a-z]\d?$/.test(e.id) || e.id.length > 3), "picking Tabs inserts the layout with fresh ids and working triggers");
const v2 = await call("validate_course", { course_id: course.id });
check(!v2.issues.some((i) => i.block === ins?.id), "the inserted layout validates cleanly");

// update_canvas: layouts for agents.
let lr = await call("update_canvas", { course_id: course.id, block_id: blockId, phone_layout: "remove", tablet_layout: "remove" });
cv = (await full()).lessons[0].blocks[0].content;
check(!cv.devices?.phone && !cv.devices?.tablet && cv.elements.every((e) => !e.devices?.phone && !e.devices?.tablet), "update_canvas removes the layouts and the element tweaks");
lr = await call("update_canvas", { course_id: course.id, block_id: blockId, phone_layout: "auto", update_elements: [] });
cv = (await full()).lessons[0].blocks[0].content;
if (lr.problems.length) console.log("  problems:", JSON.stringify(lr.problems));
check(!!cv.devices?.phone && cv.elements.filter((e) => e.devices?.phone?.frame).length >= 4 && !lr.problems.some((p) => p.device), `update_canvas phone_layout 'auto' stacks it (${cv.devices?.phone?.aspect})`);
lr = await call("update_canvas", { course_id: course.id, block_id: blockId, update_elements: [{ id: "q", devices: { phone: { frame: { x: 60, y: 10, w: 60, h: 10 } } } }] });
check(lr.problems.some((p) => p.code === "canvas-outside" && p.device === "phone"), "an element off the phone canvas is reported");

// Clean up: this run's course and token.
await call("delete_course", { course_id: course.id, confirm_title: TITLE });
await client.close();
await page.goto(base + "/settings/connections");
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
await b.close();
console.log(process.exitCode ? "SOME CHECKS FAILED" : "all checks passed");
