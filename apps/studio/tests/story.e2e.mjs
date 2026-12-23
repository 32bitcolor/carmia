// Phase 5 step 2 in the studio and over MCP: block templates (built-in and
// saved), the glossary and footnotes, and the new storytelling blocks.
// Needs the studio (STUDIO_URL, default :3100) with its collaboration server. Usage: node tests/story.e2e.mjs [outDir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? ".";
const run = Date.now().toString(36);
const TITLE = `Story e2e ${run}`;
const TOKEN = `Story e2e ${run}`;
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };

const b = await browserType.launch();
const page = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const client = new Client({ name: "story-e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

// Templates over MCP.
const { templates } = await call("list_templates");
check(templates.filter((t) => t.builtIn).length >= 5, `built-in templates listed (${templates.map((t) => t.name).join(", ")})`);
const course = await call("create_course", { title: TITLE, lessons: [{ title: "Opening", blocks: [] }, { title: "Second", blocks: [{ type: "text", content: { body: "<p>Hi</p>" } }] }] });
const lessonId = course.lessons[0].id;
const inserted = await call("insert_template", { course_id: course.id, lesson_id: lessonId, template_id: "builtin:opener" });
let full = await call("get_course", { course_id: course.id, detail: "full" });
check(inserted.block_ids.length === 2 && full.lessons[0].blocks.map((x) => x.type).join() === "hero,stats", "insert_template: a lesson opener (hero + stats) with fresh ids");
await call("insert_template", { course_id: course.id, lesson_id: lessonId, template_id: "builtin:opener" });
full = await call("get_course", { course_id: course.id, detail: "full" });
const ids = full.lessons[0].blocks.map((x) => x.id);
check(new Set(ids).size === 4, "inserting the same template twice gives distinct block ids");
// A whole lesson from a template (Rise's "Add lesson → From template").
const fromTpl = await call("add_lesson", { course_id: course.id, lesson: { title: "Wrap up" }, template_id: "builtin:lesson-summary" });
full = await call("get_course", { course_id: course.id, detail: "full" });
const tplLesson = full.lessons.find((l) => l.id === fromTpl.lesson_id);
check(tplLesson?.blocks.map((x) => x.type).join() === "statement,list,button", `add_lesson template_id fills the lesson (${tplLesson?.blocks.map((x) => x.type).join()})`);
await call("delete_lesson", { course_id: course.id, lesson_id: fromTpl.lesson_id });

// Glossary and footnotes over MCP, linked from text.
await call("update_course", { course_id: course.id, glossary: [{ id: "sbi", term: "SBI", definition: "<p>Situation, behavior, impact.</p>" }], footnotes: [{ id: "src", text: "<p>CCL, 2019.</p>" }] });
await call("add_blocks", { course_id: course.id, lesson_id: lessonId, blocks: [{ type: "text", content: { body: '<p>Use <a href="#term:sbi">SBI</a><a href="#fn:src">*</a>.</p>' } }] });
let v = await call("validate_course", { course_id: course.id });
check(!v.issues.some((i) => /term|footnote/.test(i.code)), `glossary + footnote references validate (${v.issues.filter((i) => /term|footnote/.test(i.code)).map((i) => i.code).join(", ") || "clean"})`);
await call("add_blocks", { course_id: course.id, lesson_id: lessonId, blocks: [{ type: "text", content: { body: '<p><a href="#term:nope">Dangling</a></p>' } }] });
v = await call("validate_course", { course_id: course.id });
check(v.issues.some((i) => i.code === "term-missing"), "a link to a missing glossary term is an error");

// Save blocks as a template; it's listed and course-specific links are stripped.
const saved = await call("save_template", { course_id: course.id, block_ids: [full.lessons[0].blocks[0].id, (await call("get_course", { course_id: course.id, detail: "full" })).lessons[0].blocks[4].id], name: `Story e2e opener ${run}` });
const after = (await call("list_templates")).templates;
check(after.some((t) => t.id === saved.id && t.blockTypes.join() === "hero,text"), "save_template: listed with its block types");
const tblocks = (await (await page.request.get(`${base}/api/templates/${saved.id}`)).json()).blocks;
check(!JSON.stringify(tblocks).includes("#term:") && !JSON.stringify(tblocks).includes("#fn:"), "saved template drops glossary/footnote links (they belong to one course)");

// The editor: insert a template from the block picker; the glossary view.
await page.goto(`${base}/courses/${course.id}`);
await page.getByRole("navigation", { name: "Lessons" }).getByText("Second").click();
await page.getByRole("button", { name: "Add block" }).click();
await page.getByRole("tab", { name: "Templates" }).click();
await page.getByRole("button", { name: /^Three key ideas/ }).click();
await page.waitForTimeout(1000);
full = await call("get_course", { course_id: course.id, detail: "full" });
check(full.lessons[1].blocks.map((x) => x.type).join() === "text,cards,statement", `block picker → Templates inserts "Three key ideas" (${full.lessons[1].blocks.map((x) => x.type).join()})`);
await page.screenshot({ path: `${out}/story-editor-cards.png` });
// Link a word to the glossary from the formatting toolbar.
const hi = page.locator(".ed-canvas .cf-rich-edit", { hasText: "Hi" }).first();
await hi.click();
await page.keyboard.press("ControlOrMeta+a");
await page.getByRole("button", { name: "Glossary term" }).click();
await page.getByRole("textbox", { name: "Glossary term" }).fill("SB");
await page.getByRole("button", { name: "Link to “SBI”" }).click();
await page.waitForTimeout(1200);
full = await call("get_course", { course_id: course.id, detail: "full" });
check(full.lessons[1].blocks[0].content.body.includes('href="#term:sbi"'), `toolbar "Glossary term" links the selection (${full.lessons[1].blocks[0].content.body})`);
await page.getByRole("button", { name: "Footnote" }).click();
await page.getByRole("textbox", { name: "Footnote text" }).fill("A second source.");
await page.getByRole("button", { name: "Add footnote" }).click();
await page.waitForTimeout(1200);
full = await call("get_course", { course_id: course.id, detail: "full" });
const fn = full.footnotes.find((f) => f.text.includes("A second source."));
check(!!fn && full.lessons[1].blocks[0].content.body.includes(`href="#fn:${fn.id}"`), "toolbar \"Footnote\" creates a footnote and cites it");
// Link to a lesson from the formatting toolbar (Rise lesson links).
await hi.click();
await page.keyboard.press("ControlOrMeta+a");
await page.getByRole("button", { name: "Link to lesson" }).click();
await page.getByRole("button", { name: /^1\. / }).click();
await page.waitForTimeout(1200);
full = await call("get_course", { course_id: course.id, detail: "full" });
check(full.lessons[1].blocks[0].content.body.includes(`href="#lesson:${full.lessons[0].id}"`), `toolbar "Link to lesson" links the selection (${full.lessons[1].blocks[0].content.body.slice(0, 120)})`);
await page.getByRole("button", { name: /Glossary and notes/ }).click();
await page.getByRole("region", { name: "Glossary and footnotes" }).waitFor();
check((await page.getByText("SBI").count()) > 0, "glossary view lists the course's terms");
await page.screenshot({ path: `${out}/story-glossary.png`, fullPage: true });

// Cleanup.
const del = await page.request.delete(`${base}/api/templates/${saved.id}`);
check(del.ok(), "saved template deleted by its author");
const builtin = await page.request.delete(`${base}/api/templates/builtin:opener`);
check(builtin.status() === 400, "built-in templates can't be deleted");
await call("delete_course", { course_id: course.id, confirm_title: TITLE });
await client.close();
await page.goto(base + "/settings/connections");
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
await b.close();
