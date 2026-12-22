// Smoke test for a fresh self-hosted install (deploy/selfhost/install.sh): claims the owner account
// through /setup, then checks every service through the Caddy edge: the studio, real-time editing
// (collab websocket), uploads (assets volume), the screenshot/PDF renderer, exports, imports, MCP,
// the player at /demo and the docs. Usage:
//   STUDIO_URL=http://localhost:3999 SETUP_TOKEN=… node tests/selfhost-smoke.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { randomBytes } from "node:crypto";
import { makeDocx, PNG } from "../../../packages/import/src/fixtures/build.ts";

const base = process.env.STUDIO_URL ?? "http://localhost:3999";
const token = process.env.SETUP_TOKEN;
if (!token) throw new Error("Set SETUP_TOKEN (from the install's .env).");
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };

const health = await (await fetch(base + "/api/health")).json();
check(health.ok === true, `health: ${JSON.stringify(health)}`);

const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));

// First run: the owner account (test values generated here, never printed).
await page.goto(`${base}/setup?token=${token}`);
await page.fill("#name", "Smoke Owner");
await page.fill("#email", "owner@selfhost.test");
const password = randomBytes(12).toString("hex");
await page.fill("#password", password);
await page.fill("#confirm", password);
await page.locator("form button[type=submit], form button").last().click();
// The owner lands on the first-run steps (tests/first-run.e2e.mjs covers them); skip them here.
await page.waitForURL(base + "/welcome", { timeout: 30_000 });
await page.getByRole("button", { name: "Skip setup" }).click();
await page.waitForURL(base + "/", { timeout: 30_000 });
check(true, "setup: the owner account was created and signed in");
const again = await page.request.get(`${base}/setup?token=${token}`, { maxRedirects: 0 });
check(again.status() !== 200 || !(await again.text()).includes('name="password"'), "setup closes once an owner exists");

// MCP with a personal token.
await page.goto(base + "/settings/connections"); await page.fill("#t-name", "Smoke"); await page.click("button:has-text('Create token')");
const pat = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "selfhost-smoke", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${pat}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  if (r.isError) throw new Error(`${name}: ${r.content[0]?.text}`);
  return r;
};
const json = (r) => { const t = r.content.find((c) => c.type === "text")?.text ?? ""; return JSON.parse(t.slice(t.search(/[[{]/))); };

// Uploads land in the assets volume and are served back.
const up = await page.request.post(`${base}/api/assets?name=dot.png`, { data: Buffer.from(PNG), headers: { "content-type": "image/png" } });
const img = await up.json();
check(up.ok() && /^\/assets\//.test(img.src) && (await page.request.get(base + img.src)).ok(), `upload stored and served (${img.src})`);

const course = json(await call("create_course", { title: "Smoke course", lessons: [{ title: "Welcome", blocks: [
  { type: "text", variant: "heading-paragraph", content: { heading: "Self-hosted hello", body: "<p>Edited live.</p>" } },
  { type: "image", variant: "centered", content: { image: { src: img.src, alt: "A dot" } } },
] }] }));
check(!!course.id, `MCP create_course (${course.id})`);

// The editor loads the course through the collab websocket.
await page.goto(`${base}/courses/${course.id}`);
await page.locator(".ed-canvas").getByText("Self-hosted hello").waitFor({ timeout: 30_000 });
check(true, "the editor opens the course over the collab websocket");
await call("add_blocks", { course_id: course.id, lesson_id: course.lessons[0].id, blocks: [{ type: "text", variant: "paragraph", content: { body: "<p>Added by the assistant.</p>" } }] });
await page.locator(".ed-canvas").getByText("Added by the assistant.").waitFor({ timeout: 15_000 });
check(true, "an assistant's edit appears live in the open editor");

// Renderer: lesson screenshot and PDF.
const shot = await call("render_preview", { course_id: course.id });
check(shot.content.some((c) => c.type === "image" && c.data.length > 5000), "render_preview returns a screenshot (renderer → edge → player)");
const pdf = await page.request.get(`${base}/api/courses/${course.id}/export?format=pdf`);
check(pdf.ok() && (await pdf.body()).subarray(0, 4).toString() === "%PDF", "PDF export (renderer)");
const scorm = await page.request.get(`${base}/api/courses/${course.id}/export?format=scorm12`);
check(scorm.ok() && (await scorm.body()).subarray(0, 2).toString() === "PK", "SCORM 1.2 export");

// Import a Word document.
const imp = await page.request.post(`${base}/api/import?name=smoke.docx`, { data: Buffer.from(makeDocx([{ style: "Title", text: "Imported smoke" }, { style: "Heading1", text: "One" }, { text: "Hello." }, { image: "x", alt: "Pic" }])), headers: { "content-type": "application/octet-stream" } });
const impBody = await imp.json();
check(imp.ok() && impBody.images === 1, `Word import with a picture (${JSON.stringify(impBody).slice(0, 80)})`);

// Player and docs.
check((await page.request.get(base + "/demo/")).ok(), "the player is served at /demo/");
const docs = await (await page.request.get(base + "/help/mcp-reference")).text();
check(docs.includes("create_course") && docs.includes("preview_course"), "docs: the MCP reference is generated");

for (const [id, title] of [[course.id, "Smoke course"], [impBody.courseId, "Imported smoke"]]) await call("delete_course", { course_id: id, confirm_title: title });
await mcp.close();
await browser.close();
