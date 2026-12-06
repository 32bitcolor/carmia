// Custom canvas in the studio (Phase 5 step 5): an agent builds a canvas over
// MCP (with a broken trigger the validator catches) and fixes it with
// update_canvas; an author opens the canvas editor, drags and resizes with
// the mouse (snapping to the grid), nudges with the keyboard, adds and deletes
// elements, toggles "starts hidden", reads the triggers, and runs the preview.
// Needs studio :3100 + collab :3200. Usage: node tests/canvas.e2e.mjs [outDir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? ".";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", "owner@courseforge.local"); await page.fill("#password", "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", "Canvas e2e"); await page.click("button:has-text('Create token')");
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
const course = await call("create_course", { title: "Canvas e2e", lessons: [{ title: "Desk", blocks: [canvas] }, { title: "Next", blocks: [{ type: "text", content: { body: "<p>Next lesson.</p>" } }] }] });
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

// Lines, video and drawn shapes (Rise custom-block parity).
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

// Clean up (this run's course, and any left by an interrupted run).
for (const c of await call("list_courses")) if (c.title === "Canvas e2e") await call("delete_course", { course_id: c.id, confirm_title: "Canvas e2e" });
await client.close();
await b.close();
console.log(process.exitCode ? "SOME CHECKS FAILED" : "all checks passed");
