// Tier-2 questions (Phase 5 step 1) in the studio and over MCP: every new kind
// is created by an agent and validates; an author draws a hotspot region with
// the mouse and it lands in the live document; the pre-test lesson picker saves.
// Needs studio :3100 + collab :3200. Usage: node tests/questions-t2.e2e.mjs [outDir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { mkdirSync } from "node:fs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? "."; mkdirSync(out, { recursive: true });
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };

const b = await browserType.launch();
const page = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); // Unique names: the test server is shared.
const run = Date.now(); const tokenName = `Tier-2 e2e ${run}`; const title = `Tier-2 e2e ${run}`;
await page.fill("#t-name", tokenName); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const client = new Client({ name: "t2-e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

const schema = await call("get_question_schema");
check(["hotspot", "numeric", "likert", "reflection"].every((k) => schema.examples[k]), "question schema documents the 4 new kinds with examples");
const img = { src: "/golden/valley.jpg", alt: "Mountains above a lake at dusk" };
const course = await call("create_course", {
  title,
  lessons: [
    { title: "Pre-test", type: "quiz", quiz: { passingScore: 80, questions: [
      { kind: "hotspot", question: "<p>Click the peaks.</p>", image: img, regions: [{ label: "Peaks", x: 0.3, y: 0.1, w: 0.4, h: 0.3, correct: true }, { label: "Lake", x: 0.1, y: 0.6, w: 0.8, h: 0.3 }], feedback: { correct: "<p>Yes.</p>" } },
      { kind: "numeric", confidence: true, question: "<p>6 × 7?</p>", numeric: { answer: 42, tolerance: 0, input: "field", min: 0, max: 100, step: 1, unit: "" }, feedback: { correct: "<p>Yes.</p>" } },
      { kind: "likert", question: "<p>This is new to me.</p>", scale: { points: 5, low: "No", high: "Yes" } },
      { kind: "reflection", question: "<p>Why are you here?</p>", sampleAnswer: "<p>Any honest answer.</p>" },
    ] } },
    { title: "Basics", blocks: [{ type: "knowledge-check", content: { kind: "hotspot", question: "<p>Where is the lake?</p>", image: img, regions: [{ label: "Lake", x: 0.1, y: 0.6, w: 0.8, h: 0.3, correct: true }, { label: "Sky", x: 0, y: 0, w: 1, h: 0.2 }], feedback: { correct: "<p>Yes.</p>" } } }] },
  ],
});
const v = await call("validate_course", { course_id: course.id });
check(v.counts.error === 0, `validate_course: no errors (${v.issues.filter((i) => i.severity === "error").map((i) => i.code).join(", ") || "none"})`);
const badQ = await client.callTool({ name: "update_quiz", arguments: { course_id: course.id, lesson_id: course.lessons[0].id, add_questions: [{ kind: "hotspot", question: "<p>No picture</p>", regions: [{ label: "A", x: 0, y: 0, w: 0.5, h: 0.5, correct: true }] }] } });
check(badQ.isError && /image/i.test(badQ.content[0].text), "a hotspot without an image is rejected with a clear message");

// The editor: open the knowledge check, draw a region with the mouse.
await page.goto(`${base}/courses/${course.id}`);
await page.getByRole("navigation", { name: "Lessons" }).getByText("Basics").click();
await page.locator(".cf-kc").first().click();
const stage = page.locator("div.relative.touch-none").first();
await stage.waitFor();
await stage.scrollIntoViewIfNeeded();
const box = await stage.boundingBox();
await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.3);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.45, { steps: 6 });
await page.mouse.up();
await page.getByRole("textbox", { name: "Region 3 label" }).fill("Ridge");
await page.waitForTimeout(1200);
let full = await call("get_course", { course_id: course.id, detail: "full" });
const regions = full.lessons[1].blocks[0].content.regions;
const drawn = regions[2];
check(regions.length === 3 && drawn?.label === "Ridge" && Math.abs(drawn.x - 0.6) < 0.03 && Math.abs(drawn.w - 0.15) < 0.03, `drawn region saved: ${JSON.stringify(drawn)}`);
await page.screenshot({ path: `${out}/t2-hotspot-editor.png`, fullPage: false });

// The quiz editor: the new kinds and the pre-test lesson picker.
await page.getByRole("navigation", { name: "Lessons" }).getByText("Pre-test").click();
for (const k of ["Click the picture", "A number", "Rating scale", "Reflection"]) check(await page.getByRole("button", { name: k, exact: true }).count() === 1, `"Add ${k}" in the quiz editor`);
await page.getByRole("checkbox", { name: "Basics" }).check();
await page.waitForTimeout(1200);
full = await call("get_course", { course_id: course.id, detail: "full" });
check(full.lessons[0].quiz.skipLessons?.[0] === full.lessons[1].id, "pre-test lesson picker saved skipLessons");
await page.getByText("Click the peaks.").first().click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/t2-quiz-editor.png`, fullPage: true });

await call("delete_course", { course_id: course.id, confirm_title: title });
await client.close();
await page.goto(base + "/settings/connections"); await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
await b.close();
