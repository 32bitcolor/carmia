// Custom canvas reading order (Rise's Dec 17 accessibility order): an agent
// reads and sets a canvas's reading order over MCP (update_canvas
// reading_order), sees new elements flagged and removed ones pruned; an
// author opens the canvas editor's Reading order tab, keeps a new element
// last, reorders by keyboard (Alt+Up) and with the move buttons, sees the
// numbers on the stage, resets to the visual order, and the preview's Tab
// order follows the setting. Axe on the panel.
// Env: STUDIO_URL (default http://localhost:3100), STUDIO_EMAIL, STUDIO_PASSWORD. Usage: node tests/canvas-reading-order.e2e.mjs [outDir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? ".";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const run = Date.now().toString(36);
const TITLE = `Reading order e2e ${run}`;
const TOKEN = `Reading order e2e ${run}`;

const b = await browserType.launch();
const page = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const client = new Client({ name: "reading-order-e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
let course;
try {
  /* ------------------------------------------------------------ the agent */
  const f = (x, y, w = 20, h = 12) => ({ x, y, w, h });
  // A zigzag of steps: visually 1 and 2 share the top row, 3 sits below 1. The logical order is 1, 2, 3, then the note.
  course = await call("create_course", {
    title: TITLE,
    lessons: [{
      title: "Steps",
      blocks: [{
        type: "canvas",
        content: {
          title: "Three steps",
          elements: [
            { id: "note", name: "Note", kind: "text", frame: f(5, 5, 60, 10), text: "<p>Do these in order.</p>" },
            { id: "s1", name: "Step one", kind: "button", frame: f(5, 30), text: "Step one", surface: "brand" },
            { id: "s2", name: "Step two", kind: "button", frame: f(55, 30), text: "Step two", surface: "brand" },
            { id: "s3", name: "Step three", kind: "button", frame: f(30, 60), text: "Step three", surface: "brand" },
            { id: "arrow", name: "Arrow", kind: "line", frame: f(30, 45, 20, 6) },
          ],
          triggers: ["s1", "s2", "s3"].map((s) => ({ id: `t-${s}`, on: "click", element: s, actions: [{ do: "set-state", target: s, state: "selected" }] })),
        },
      }],
    }],
  });
  const full = async () => call("get_course", { course_id: course.id, detail: "full" });
  const blockId = (await full()).lessons[0].blocks[0].id;
  const content = async () => (await full()).lessons[0].blocks[0].content;

  let r = await call("update_canvas", { course_id: course.id, block_id: blockId });
  check(r.reading_order?.mode === "visual" && r.reading_order.elements.map((e) => e.id).join() === "note,s1,s2,s3", `update_canvas with nothing to change reads the visual order without the decorative arrow (${r.reading_order?.elements.map((e) => e.id)})`);
  check(!r.updated, "…and says nothing changed");

  r = await call("update_canvas", { course_id: course.id, block_id: blockId, reading_order: ["s1", "s2", "s3", "note"] });
  check(r.reading_order.mode === "custom" && r.reading_order.elements.map((e) => e.id).join() === "s1,s2,s3,note", "reading_order sets a custom order");
  check((await content()).focusOrder?.join() === "s1,s2,s3,note", "…stored as the canvas's focusOrder");

  const bad = await client.callTool({ name: "update_canvas", arguments: { course_id: course.id, block_id: blockId, reading_order: ["s1", "ghost"] } });
  check(bad.isError && /ghost/.test(bad.content[0].text), "an unknown id in reading_order is explained");

  r = await call("update_canvas", { course_id: course.id, block_id: blockId, add_elements: [{ id: "tip", name: "Tip", kind: "text", frame: f(5, 85, 60, 10), text: "<p>Tip: take your time.</p>" }] });
  check(r.reading_order.elements.at(-1)?.id === "tip" && r.reading_order.elements.at(-1)?.new === true, "a new element is read last and marked new");
  check(r.problems.some((p) => p.code === "canvas-reading-order-new" && p.element === "tip"), "…and the problems list it");

  r = await call("update_canvas", { course_id: course.id, block_id: blockId, add_elements: [{ id: "extra", name: "Extra", kind: "text", frame: f(70, 85, 25, 10), text: "<p>Extra</p>" }], reading_order: ["s1", "s2", "s3", "note", "extra"] });
  check(r.reading_order.elements.map((e) => e.id).join() === "s1,s2,s3,note,extra,tip", "an element added in the same call can be placed (unlisted ones follow)");
  r = await call("update_canvas", { course_id: course.id, block_id: blockId, remove_elements: ["extra"] });
  check(!(await content()).focusOrder.includes("extra"), "removing an element takes it out of the order");

  /* ----------------------------------------------------------- the author */
  await page.goto(`${base}/courses/${course.id}`);
  await page.locator(".cf-cv__stage").first().click();
  await page.getByRole("button", { name: "Open canvas editor" }).click();
  const dlg = page.getByRole("dialog", { name: "Canvas editor" });
  await dlg.waitFor();
  await dlg.getByRole("tab", { name: "Reading order" }).click();
  const list = dlg.getByRole("list", { name: /Reading order/ });
  await list.waitFor();
  const rows = list.locator("[data-order-row]");
  const names = async () => (await rows.allTextContents()).map((t) => t.replace(/^\d+/, "").replace(/,.*$/, "").trim());
  check((await rows.count()) === 5, `the panel lists the 5 readable elements, not the decorative arrow (${await rows.count()})`);
  check((await dlg.locator("[data-read-number]").count()) === 5, "the stage shows reading-order numbers while the tab is open");
  check(await dlg.locator("[data-reading-order-hint]").isVisible(), "a hint says the new element is read last");
  await page.screenshot({ path: `${out}/canvas-reading-order.png` });
  const ax = await new AxeBuilder({ page }).include('[aria-label="Canvas editor"]').withTags(TAGS).analyze();
  check(ax.violations.length === 0, `reading order panel has no WCAG 2.2 AA violations${ax.violations.length ? `: ${ax.violations.map((x) => `${x.id} (${x.nodes[0]?.target})`).join("; ")}` : ""}`);

  await dlg.locator("[data-reading-order-hint]").getByRole("button", { name: /keep it last/ }).click();
  await page.waitForTimeout(600);
  check((await dlg.locator("[data-reading-order-hint]").count()) === 0 && (await content()).focusOrder.join() === "s1,s2,s3,note,tip", "Keep it last lists it and clears the hint");

  // Keyboard: select "Note" and move it up to first with Alt+Up (three times).
  await rows.nth(3).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Alt+ArrowUp");
  await page.waitForTimeout(600);
  check((await names()).join() === "Note,Step one,Step two,Step three,Tip", `Alt+Up moves a row (${await names()})`);
  check(await list.locator('[data-order-item="note"] [data-order-row]').evaluate((e) => e === document.activeElement), "…and focus stays on it");
  check(/Note moved to 1 of 5/.test(await dlg.locator("p[aria-live]").last().textContent()), "…and the move is announced");
  // Move buttons.
  await dlg.getByRole("button", { name: "Move Tip earlier" }).click();
  await page.waitForTimeout(600);
  check((await content()).focusOrder.join() === "note,s1,s2,tip,s3", "Move earlier moves it up one");

  // Preview: Tab follows the custom order.
  await dlg.getByRole("button", { name: "Preview" }).click();
  const stage = dlg.getByRole("group", { name: "Three steps" });
  await stage.getByRole("button", { name: "Step two" }).focus();
  await page.keyboard.press("Tab");
  // Tip isn't focusable, so Tab skips to step three; check the DOM order around it.
  const order = await stage.evaluate((s) => [...s.querySelectorAll(":scope > .cf-cv__el")].map((e) => e.dataset.el).filter((x) => x !== "arrow"));
  check(order.join() === "note,s1,s2,tip,s3", `the preview's DOM order follows the setting (${order})`);
  check(await stage.getByRole("button", { name: "Step three" }).evaluate((e) => e === document.activeElement), "…and Tab goes from step two to step three");
  await dlg.getByRole("button", { name: "Back to editing" }).click();

  // Reset.
  await dlg.getByRole("button", { name: "Reset to visual order" }).click();
  await page.waitForTimeout(600);
  check((await content()).focusOrder === undefined, "Reset to visual order removes the custom order");
  check((await names()).join() === "Note,Step one,Step two,Step three,Tip", `…and the list shows the visual order (${await names()})`);
  check(await dlg.getByRole("button", { name: "Reset to visual order" }).isDisabled(), "…and Reset turns off");
  await page.keyboard.press("Escape");
} finally {
  // Clean up: this run's course and token.
  if (course) await call("delete_course", { course_id: course.id, confirm_title: TITLE }).catch((e) => console.log("cleanup:", String(e)));
  await client.close();
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
  await b.close();
}
console.log(process.exitCode ? "SOME CHECKS FAILED" : "all checks passed");
