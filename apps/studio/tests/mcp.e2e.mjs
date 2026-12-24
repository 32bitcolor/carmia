// End-to-end MCP check with the official SDK client (studio :3100, collab :3200).
// Creates a personal token via the UI, then drives the server as an AI would,
// while a browser editor watches for live edits. Usage: node tests/mcp.e2e.mjs [dir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType, cutOff } from "./browser.mjs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const log = (...a) => console.log(...a);
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const b = await browserType.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } }); const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => cutOff(e) || errs.push(String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); // Unique names: the test server is shared.
const run = Date.now(); const tokenName = `MCP e2e ${run}`; const title = `MCP-built course ${run}`;
await page.fill("#t-name", tokenName); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
log("token prefix:", token.slice(0, 8));

const client = new Client({ name: "e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  const json = text.slice(text.indexOf("{") >= 0 && (text.indexOf("[") < 0 || text.indexOf("{") < text.indexOf("[")) ? text.indexOf("{") : text.indexOf("["));
  return { r, text, data: (() => { try { return JSON.parse(json); } catch { return null; } })() };
};
const tools = await client.listTools(); log("tools:", tools.tools.length, tools.tools.map((t) => t.name).join(", "));
const prompts = await client.listPrompts(); log("prompts:", prompts.prompts.map((p) => p.name).join(", "));

// 1. A bad block gives a precise, fixable error.
let refused = "";
try { await call("create_course", { title: "Bad", lessons: [{ title: "L", blocks: [{ type: "knowledge-check", content: { question: "<p>Q</p>", choices: [{ text: "<p>only one</p>" }] } }] }] }); }
catch (e) { refused = e.message; }
check(/choices/.test(refused), `a bad block is refused, naming the field: ${refused.split("\n").slice(0, 3).join(" | ")}`);

// 2. Create a whole course in one call.
const created = await call("create_course", {
  title, theme: { preset: "grove" },
  lessons: [
    { title: "Welcome", blocks: [
      { type: "text", variant: "heading-paragraph", content: { heading: "Why this matters", body: "<p>Short intro written by an AI agent.</p>" } },
      { type: "statement", variant: "band", content: { text: "<p>Small habits, big results.</p>" } },
      { type: "knowledge-check", content: { question: "<p>Which is a habit?</p>", choices: [{ id: "a", text: "<p>Daily practice</p>", correct: true }, { id: "b", text: "<p>A one-off event</p>" }], feedback: { correct: "<p>Yes.</p>" } } },
    ] },
    { title: "Practice", blocks: [{ type: "list", variant: "checklist", content: { items: [{ id: "1", text: "<p>Try it today</p>" }] } }] },
  ],
});
check(created.data.lessons.map((l) => l.blocks.length).join() === "3,1", "a whole course is created in one call");
const courseId = created.data.id; const lessonId = created.data.lessons[0].id;
log("2 created:", courseId, created.data.lessons.map((l) => `${l.title}(${l.blocks.length})`).join(", "), "| link:", created.text.split("\n")[0].slice(0, 90));

// 3. Open the editor in a browser, then edit via MCP: it must appear live.
await page.goto(`${base}/courses/${courseId}`); await page.waitForSelector(".ed-block");
const before = await page.locator(".ed-block").count();
const added = await call("add_blocks", { course_id: courseId, lesson_id: lessonId, position: 1, blocks: [{ type: "note", variant: "tip", content: { title: "Added live", body: "<p>This note was added over MCP.</p>" } }] });
await page.waitForFunction((n) => document.querySelectorAll(".ed-block").length === n + 1, before, { timeout: 8000 });
log("3 live add seen in editor:", await page.locator('[data-cf-block="note"] .cf-note__title').first().textContent(), "| AI presence:", await page.locator('[role="group"] span').evaluateAll((els) => els.map((e) => e.getAttribute("title")).join(",")));
check((await page.locator('[data-cf-block="note"] .cf-note__title').first().textContent()) === "Added live", "a block added over MCP appears in the open editor");
await call("update_block", { course_id: courseId, block_id: added.data.block_ids[0], variant: "warning" });
await page.waitForFunction(() => document.querySelector('[data-cf-block="note"]')?.getAttribute("data-variant") === "warning", null, { timeout: 8000 });
check(true, "an updated block changes live");
await call("set_theme", { course_id: courseId, theme: { preset: "nocturne" } });
await page.waitForFunction(() => document.querySelector(".ed-canvas")?.getAttribute("data-mode") === "dark", null, { timeout: 8000 });
check(true, "a theme change shows live");

// 4. Outline, find/replace, validate.
const outline = await call("get_course", { course_id: courseId }); log("4 outline lessons:", outline.data.lessons.length, "blocks in L1:", outline.data.lessons[0].blocks.length);
check(outline.data.lessons.length === 2 && outline.data.lessons[0].blocks.length === 4, "the outline lists every lesson and block");
const fr = await call("find_replace", { course_id: courseId, find: "habit", replace: "routine" }); log("4b find_replace replacements:", fr.data.replacements);
check(fr.data.replacements === 2, `find and replace changes both places (${fr.data.replacements})`);
const v = await call("validate_course", { course_id: courseId }); log("4c validate ok:", v.data.ok, "counts:", JSON.stringify(v.data.counts), "first:", v.data.issues[0]?.code);

check(v.data.ok === true, "the course passes validation");

// 5. Images.
try {
  const s = await call("search_images", { query: "team meeting" }); log("5 images:", s.data.source, s.data.results.length, s.data.results[0]?.license);
  const img = await call("add_image", { image_id: s.data.results[0].id }); log("5b imported:", img.data.src, "|", img.data.credit);
  await call("add_blocks", { course_id: courseId, lesson_id: lessonId, blocks: [{ type: "image", variant: "image-text", content: { image: { src: img.data.src, alt: "A team in a meeting", credit: img.data.credit }, heading: "Real work", body: "<p>Imported by the AI.</p>" } }] });
} catch (e) { log("5 images skipped:", e.message.slice(0, 120)); }

// 6. Export link works without a session.
const ex = await call("export_course", { course_id: courseId, format: "json" });
const res = await fetch(ex.data.url); const j = await res.json(); log("6 export via signed link:", res.status, j.title, j.lessons.length, "lessons");
check(res.status === 200 && j.title === title && j.lessons.length === 2, "the signed export link works without signing in");
const tampered = await fetch(ex.data.url.replace(/sig=.{8}/, "sig=AAAAAAAA")); check(tampered.status === 401 || tampered.status === 403, `a tampered export link is refused (${tampered.status})`);

check(!errs.length, `no page errors ${errs[0] ?? ""}`);
// Clean up: the course and the token.
await call("delete_course", { course_id: courseId, confirm_title: title });
await client.close();
await page.goto(base + "/settings/connections"); await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
await b.close();
