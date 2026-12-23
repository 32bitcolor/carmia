// Question results (gap plan C1–C2: Rise's question analytics). A learner on a share link answers a knowledge
// check wrong, then right; their answers reach the course server in the background. More learners report
// straight to the answers endpoint (a knowledge check and a quiz question). Then: get_question_results
// (first-try and eventual rates, most-picked wrong answer, certain-but-wrong, most-missed first, one link
// only), bad payloads refused, the Question results page (axe, CSV, "Open in editor" lands on the block),
// and the links to it from Analytics and the share-link page. Cleans up after itself.
// Needs studio :3100 + collab :3200 and the player built (pnpm --filter @carmia/player build:export).
// Usage: node tests/question-results.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); // Unique names: the test server is shared.
const run = Date.now(); const tokenName = `Questions e2e ${run}`;
await page.fill("#t-name", tokenName); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "questions-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

const TITLE = `Question results e2e ${run}`;
const kc = {
  type: "knowledge-check",
  content: {
    kind: "single", allowRetry: true, question: "<p>What should you do with a suspicious email?</p>",
    choices: [{ id: "c-report", text: "<p>Report it</p>", correct: true }, { id: "c-spam", text: "<p>Mark it as spam</p>" }, { id: "c-reply", text: "<p>Reply and ask</p>" }],
  },
};
const course = await call("create_course", {
  title: TITLE,
  lessons: [
    { title: "Phishing", blocks: [{ type: "text", variant: "heading-paragraph", content: { heading: "Spot it", body: "<p>Read this.</p>" } }, kc] },
    { title: "Final quiz", type: "quiz", quiz: { passingScore: 80, questions: [{ id: "qa", kind: "single", question: "<p>Which link is safe?</p>", choices: [{ id: "r", text: "<p>The one you typed</p>", correct: true }, { id: "w", text: "<p>The one in the email</p>" }] }] } },
  ],
});

try {
  const full = (await call("get_course", { course_id: course.id, detail: "full" })).course ?? (await call("get_course", { course_id: course.id, detail: "full" }));
  const kcBlock = full.lessons[0].blocks.find((b) => b.type === "knowledge-check");
  const link = await call("create_share_link", { course_id: course.id });
  const other = await call("create_share_link", { course_id: course.id, title: "Second link" });

  /* ------------------------------------------------------------ a learner in the browser */
  const learner = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const lp = await learner.newPage();
  const errors = [];
  lp.on("pageerror", (e) => errors.push(String(e)));
  await lp.goto(link.url);
  await lp.getByRole("button", { name: /Start course/ }).click();
  const box = lp.locator(".cf-kc").first();
  await box.waitFor();
  await box.getByText("Mark it as spam").click();
  await box.getByRole("button", { name: "Submit" }).click();
  await box.getByRole("button", { name: "Try again" }).click();
  await box.getByText("Report it").click();
  await box.getByRole("button", { name: "Submit" }).click();
  let r = null;
  for (let i = 0; i < 40 && !(r?.answers >= 2); i++) { await sleep(250); r = await call("get_question_results", { course_id: course.id }); }
  const q1 = r.questions.find((q) => q.blockId === kcBlock.id);
  check(r.answers === 2 && r.learners === 1, `the learner's two tries arrive in the background (${r.answers} answers, ${r.learners} learner)`);
  check(q1?.firstTry === 0 && q1.eventually === 100 && q1.attempts === 2, `wrong first, right eventually (${q1?.firstTry}% / ${q1?.eventually}%, ${q1?.attempts} answers)`);
  check(q1?.topWrong?.answer === "Mark it as spam", `the wrong answer is kept as text (${q1?.topWrong?.answer})`);
  check(q1?.lesson === "Phishing" && /suspicious email/.test(q1?.prompt ?? "") && q1.source === "kc", `it knows the question and where it is (${q1?.lesson}: ${q1?.prompt})`);
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors[0]}` : ""}`);
  await learner.close();

  /* ------------------------------------------------------------ more learners, straight to the endpoint */
  const html = await (await fetch(link.url)).text();
  const answersUrl = html.match(/"events":"([^"]+)"/)[1].replace(/\/events$/, "/answers");
  const post = (body) => fetch(answersUrl, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(body) }).then((x) => x.status);
  const ans = (questionId, correct, response, extra = {}) => ({ questionId, source: questionId === "qa" ? "quiz" : "kc", correct, prompt: "p", response, ...(questionId !== "qa" && { blockId: kcBlock.id }), ...extra });
  const kcId = q1.questionId;
  check((await post({ session: "b".repeat(32), answers: [ans(kcId, true, "Report it"), ans("qa", true, "The one you typed")] })) === 204, "a batch of answers is accepted (204)");
  await post({ session: "c".repeat(32), answers: [ans(kcId, false, "Mark it as spam", { confidence: 3 }), ans("qa", false, "The one in the email"), ans("qa", true, "The one you typed")] });
  check((await post({ session: "d".repeat(32), answers: [{ questionId: kcId, correct: "yes" }] })) === 400, "a malformed answer is refused (400)");
  check((await post({ session: "d".repeat(32), answers: [] })) === 400, "an empty batch is refused (400)");
  check((await fetch(answersUrl.replace(/\/live\/[^/]+\//, "/live/" + "x".repeat(24) + "/"), { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ session: "e".repeat(32), answers: [ans(kcId, true, "x")] }) })).status === 404, "an unknown link is refused (404)");

  r = await call("get_question_results", { course_id: course.id });
  const k = r.questions.find((q) => q.questionId === kcId), qa = r.questions.find((q) => q.questionId === "qa");
  check(r.learners === 3, `three learners (${r.learners})`);
  check(k.learners === 3 && k.firstTry === 33 && k.eventually === 67, `knowledge check: 1 of 3 right first try, 2 of 3 eventually (${k.firstTry}%, ${k.eventually}%)`);
  check(k.topWrong?.answer === "Mark it as spam" && k.topWrong.count === 2 && k.topWrong.ofWrong === 100, `most-picked wrong answer: ${k.topWrong?.answer} ×${k.topWrong?.count}`);
  check(k.confidentlyWrong === 1, `certain-but-wrong is counted (${k.confidentlyWrong})`);
  check(qa.source === "quiz" && qa.lesson === "Final quiz" && qa.firstTry === 50 && qa.eventually === 100 && qa.attempts === 3, `quiz question: ${qa.firstTry}% first try, ${qa.eventually}% eventually, ${qa.attempts} answers, in "${qa.lesson}"`);
  check(r.questions[0].questionId === kcId, "most-missed first");
  const one = await call("get_question_results", { course_id: course.id, link_id: other.id });
  check(one.questions.length === 0, "link_id narrows the results to one link");

  /* ------------------------------------------------------------ the studio */
  await page.goto(`${base}/analytics`);
  check((await page.locator(`a[href="/courses/${course.id}/questions?link=${link.id}"]`).count()) === 1, "Analytics links each share link to its question results");
  await page.goto(`${base}/courses/${course.id}/shares/${link.id}`);
  await page.getByRole("link", { name: "question results", exact: true }).click();
  await page.waitForURL(/\/questions\?link=/);
  await page.getByRole("heading", { name: "Question results" }).waitFor();
  const cards = page.locator("main ol > li");
  check((await cards.count()) === 2 && /suspicious email/.test(await cards.first().textContent()), "the page lists both questions, most-missed first");
  check(/Most-picked wrong answer: Mark it as spam/.test(await cards.first().textContent()) && /certain and wrong/.test(await cards.first().textContent()), "…with the most-picked wrong answer and certain-but-wrong");
  check((await page.locator('nav[aria-label="Which link"] a[aria-current="page"]').textContent()).includes(link.title ?? "Share"), "the link filter shows which link this is");
  const v = (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((x) => `${x.id} (${x.nodes.length})`);
  check(v.length === 0, `axe: question results ${v.join(", ")}`);
  if (process.env.SHOT) {
    await page.screenshot({ path: `${process.env.SHOT}/questions-d.png`, fullPage: true });
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await page.context().storageState() })).newPage();
    await phone.goto(page.url()); await phone.getByRole("heading", { name: "Question results" }).waitFor();
    await phone.screenshot({ path: `${process.env.SHOT}/questions-m.png`, fullPage: true });
    await phone.close();
  }
  const csv = await (await page.request.get(`${base}/api/courses/${course.id}/questions`)).text();
  check(/^"Question","Where"/.test(csv) && /"Mark it as spam","2"/.test(csv), "Download CSV has a row per question");
  await cards.first().getByRole("link", { name: "Open in editor" }).click();
  await page.waitForURL(/\/courses\/[^/]+\?lesson=/);
  const sel = page.locator(`[data-block-id="${kcBlock.id}"]`);
  await sel.waitFor();
  let selected = false;
  for (let i = 0; i < 20 && !selected; i++) { selected = (await page.locator(`.ed-block[data-selected] [data-block-id="${kcBlock.id}"], .ed-block[data-selected][data-block-id="${kcBlock.id}"]`).count()) > 0; if (!selected) await sleep(200); }
  check(selected, "Open in editor lands on the knowledge check, selected");
} finally {
  await call("delete_course", { course_id: course.id, confirm_title: TITLE }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  await page.goto(base + "/settings/connections"); await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
  await browser.close();
}
