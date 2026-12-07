// Performance benchmark: server response times and editor cost on a large course. Run it against a
// production build (next build + next start) for meaningful numbers, before and after a change.
// Usage: node tests/perf.bench.mjs [--cleanup]   (keeps "Perf bench" between runs so results compare)
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "@playwright/test";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const TITLE = process.env.PERF_TITLE ?? "Perf bench (large)";
const COPIES = Number(process.env.PERF_COPIES ?? 5);
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const ms = (n) => Math.round(n * 10) / 10;
const result = {};

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(base + "/login");
await page.fill("#email", "owner@courseforge.local");
await page.fill("#password", "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");
const cookie = (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
await page.goto(base + "/settings/connections");
await page.fill("#t-name", "perf bench");
await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "perf", version: "1" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
const timed = async (fn, n = 5) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    await fn();
    out.push(performance.now() - t);
  }
  return ms(median(out));
};

// The course: the sample course's lessons, duplicated COPIES times (a realistic mix of block types).
let courseId = ((await call("list_courses")).courses ?? []).find((c) => c.title === TITLE)?.id;
if (!courseId) {
  await page.goto(base + "/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", TITLE);
  await page.locator("label:has(input[name=template][value=sample])").click();
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  courseId = page.url().split("/courses/")[1];
  const lessons = (await call("get_course", { course_id: courseId, detail: "outline" })).lessons.map((l) => l.id);
  for (let i = 0; i < COPIES; i++) for (const id of lessons) await call("duplicate_lesson", { course_id: courseId, lesson_id: id });
}
const outline = await call("get_course", { course_id: courseId, detail: "outline" });
result.course = { lessons: outline.lessons.length, blocks: outline.lessons.reduce((n, l) => n + (l.blocks?.length ?? 0), 0) };

// Server: pages and MCP reads.
const get = (path) => async () => {
  const r = await fetch(base + path, { headers: { cookie } });
  await r.text();
  if (!r.ok) throw new Error(`${path} ${r.status}`);
};
await get("/")();
result.server = {
  "GET / (library)": await timed(get("/")),
  "GET /?q=feedback": await timed(get("/?q=feedback")),
  "GET /courses/:id": await timed(get(`/courses/${courseId}`)),
  "MCP list_courses": await timed(() => call("list_courses")),
  "MCP get_course full": await timed(() => call("get_course", { course_id: courseId, detail: "full" })),
  "MCP validate_course": await timed(() => call("validate_course", { course_id: courseId })),
};

// Editor: open the course, type into a text block, and measure main-thread work per keystroke.
const cdp = await ctx.newCDPSession(page);
await cdp.send("Performance.enable");
const metric = async () => {
  const { metrics } = await cdp.send("Performance.getMetrics");
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  return { script: m.ScriptDuration * 1000, task: m.TaskDuration * 1000, layout: m.LayoutDuration * 1000 };
};
let t0 = performance.now();
await page.goto(`${base}/courses/${courseId}`);
await page.locator(".ed-block").first().waitFor();
await page.waitForLoadState("networkidle");
result.editor = { "open to first block (ms)": ms(performance.now() - t0) };
const editable = page.locator(".ed-canvas [contenteditable=true]").first();
await editable.click();
await page.keyboard.press("End");
const KEYS = 40;
let before = await metric();
const lat = [];
for (let i = 0; i < KEYS; i++) {
  const t = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const s = performance.now();
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true }));
        document.execCommand("insertText", false, "x");
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - s)));
      }),
  );
  lat.push(t);
}
let after = await metric();
result.editor["keystroke to paint, median (ms)"] = ms(median(lat));
result.editor["keystroke to paint, p90 (ms)"] = ms([...lat].sort((a, b) => a - b)[Math.floor(lat.length * 0.9)]);
result.editor["script per keystroke (ms)"] = ms((after.script - before.script) / KEYS);
result.editor["task per keystroke (ms)"] = ms((after.task - before.task) / KEYS);
// Undo the typing so the course stays the same size between runs.
for (let i = 0; i < KEYS; i++) await page.keyboard.press("Backspace");

// Remote edits (an AI or a co-editor) arriving in an open editor.
const full = await call("get_course", { course_id: courseId, detail: "full" });
const target = full.lessons.flatMap((l) => l.blocks).findLast((x) => x.type === "text");
await page.waitForTimeout(1500);
before = await metric();
const REMOTE = 15;
for (let i = 0; i < REMOTE; i++) await call("update_block", { course_id: courseId, block_id: target.id, content: { body: `<p>Remote edit ${i}</p>` } });
await page.waitForTimeout(1500);
after = await metric();
result.editor["editor script per remote edit (ms)"] = ms((after.script - before.script) / REMOTE);

console.log(JSON.stringify(result, null, 2));
if (process.argv.includes("--cleanup")) await call("delete_course", { course_id: courseId, confirm_title: TITLE });
await mcp.close();
await b.close();
