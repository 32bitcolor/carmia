// Quizzes over MCP: a course with a question bank and a quiz lesson in one call,
// quiz edits, validation, and a preview. Usage: node tests/quiz.e2e.mjs [outDir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? "."; mkdirSync(out, { recursive: true });
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const b = await browserType.launch(); const page = await (await b.newContext()).newPage();
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); // Unique names: the test server is shared.
const run = Date.now(); const tokenName = `Quiz e2e ${run}`; const title = `Quiz e2e ${run}`;
await page.fill("#t-name", tokenName); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const client = new Client({ name: "quiz-e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  let data = null; try { data = JSON.parse(text.slice(text.search(/[[{]/))); } catch {}
  return { r, text, data };
};
const schema = (await call("get_question_schema")).data;
check(Object.keys(schema.examples).length === 9, "question schema with 9 kinds");
const course = (await call("create_course", {
  title,
  banks: [{ id: "pool", title: "Pool", questions: [
    { kind: "single", question: "<p>Which is a strong password?</p>", choices: [{ text: "<p>correct-horse-battery-staple</p>", correct: true }, { text: "<p>password1</p>" }], feedback: { correct: "<p>Long passphrases win.</p>" } },
    { kind: "fill-in", question: "<p>MFA stands for multi-factor …</p>", answers: ["authentication"], feedback: { correct: "<p>Yes.</p>" } },
  ] }],
  lessons: [
    { title: "Learn", blocks: [{ type: "knowledge-check", content: { kind: "ordering", question: "<p>Order the steps.</p>", sequence: [{ text: "Notice" }, { text: "Report" }, { text: "Delete" }], feedback: { correct: "<p>Right.</p>" } } }] },
    { title: "Check your knowledge", type: "quiz", quiz: { passingScore: 70, questions: [{ kind: "matching", question: "<p>Match.</p>", pairs: [{ prompt: "SSO", match: "One login" }, { prompt: "MFA", match: "Second factor" }], feedback: { correct: "<p>Good.</p>" } }], draws: [{ bankId: "pool", count: 2 }] } },
  ],
})).data;
const quiz = course.lessons[1];
check(quiz.type === "quiz" && quiz.quiz.questions.length === 1 && course.banks[0].questions === 2, "course with a bank and a quiz lesson in one call");
await call("update_quiz", { course_id: course.id, lesson_id: quiz.id, settings: { attempts: 2, timeLimit: 10 }, add_questions: [{ kind: "multiple", question: "<p>Pick both.</p>", choices: [{ text: "<p>A</p>", correct: true }, { text: "<p>B</p>", correct: true }, { text: "<p>C</p>" }], feedback: { correct: "<p>Yes.</p>" } }] });
const bad = await client.callTool({ name: "update_quiz", arguments: { course_id: course.id, lesson_id: quiz.id, settings: { passingScore: 140 } } });
check(bad.isError && /passingScore/.test(bad.content[0].text), "invalid settings rejected with the field named");
const v = (await call("validate_course", { course_id: course.id })).data;
check(v.counts.error === 0, `validate_course: ${v.counts.error} errors (${v.issues.filter((i) => i.severity === "error").map((i) => i.code).join(", ")})`);
const full = (await call("get_course", { course_id: course.id, detail: "full" })).data;
check(full.lessons[1].quiz.attempts === 2 && full.lessons[1].quiz.questions.length === 2, "quiz settings and appended question saved");
const shot = await call("render_preview", { course_id: course.id, lesson_id: quiz.id });
writeFileSync(`${out}/quiz-preview.jpg`, Buffer.from(shot.r.content.find((c) => c.type === "image").data, "base64"));
await call("delete_course", { course_id: course.id, confirm_title: title });
await client.close();
await page.goto(base + "/settings/connections"); await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
await b.close();
