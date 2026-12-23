// Translation (Phase 5 step 6): XLIFF 2.0 out of the studio, "translated" (as a
// translation tool would: targets added, inline codes kept and reordered),
// imported back as a linked Arabic course that's right to left; re-export
// prefills it; re-import after the source changed updates it. An agent
// translates into German over MCP (get_translation_units / apply_translation).
// Wrong-course and XLIFF 1.2 files are refused. Axe on the dialog.
// Needs the studio (STUDIO_URL, default :3100) with its collaboration server. Usage: node tests/translations.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
import { readFileSync } from "node:fs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const TOKEN = `Translation e2e ${Date.now().toString(36)}`;

const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 }, acceptDownloads: true })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "translation-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
const getCourse = async (id) => (await page.request.get(`${base}/api/courses/${id}/export?format=json`)).json();

const TITLE = "Translation e2e";
const course = await call("create_course", {
  title: TITLE,
  lessons: [
    { title: "Basics", blocks: [
      { type: "text", variant: "heading-paragraph", content: { heading: "Be specific", body: '<p>Good <a href="#term:fb">feedback</a> is <strong>specific</strong>.</p><ul><li>Say what you saw</li><li>Say why it matters</li></ul>' } },
      { type: "image", variant: "full", content: { image: { src: "/golden/desk.jpg", alt: "A tidy desk" } } },
    ] },
    { title: "Check", type: "quiz", quiz: { passingScore: 50, questions: [{ id: "q1", kind: "single", question: "<p>Which is specific?</p>", choices: [{ id: "a", text: "<p>The report was late on Friday</p>", correct: true }, { id: "b", text: "<p>You're careless</p>" }] }] } },
  ],
});
await call("update_course", { course_id: course.id, glossary: [{ id: "fb", term: "Feedback", definition: "<p>Information that helps someone improve.</p>" }] });

/* ------------------------------------------------------------ studio export */
await page.goto(`${base}/courses/${course.id}`);
const openDialog = async () => {
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /Language and translations/ }).click();
  return page.getByRole("dialog", { name: "Language and translations" });
};
let dialog = await openDialog();
await dialog.getByText(/None yet/).waitFor();
// Contrast is measured once the dialog has finished fading in.
await page.waitForFunction(() => { const d = document.querySelector('[role="dialog"]'); return !!d && getComputedStyle(d.parentElement).opacity === "1" && getComputedStyle(d).transform === "none"; });
const axe = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(TAGS).analyze();
check(axe.violations.length === 0, `axe: translations dialog${axe.violations.length ? ` (${axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ") + " " + (n.any[0]?.message ?? "")).join(" | ")}`).join(", ")})` : ""}`);
await dialog.getByLabel("Translate into").selectOption("ar");
const [dl] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("link", { name: "Download XLIFF" }).click()]);
const xlf = readFileSync(await dl.path(), "utf8");
check(/translation-e2e\.en-ar\.xlf$/.test(dl.suggestedFilename()), `downloads ${dl.suggestedFilename()}`);
check(xlf.includes('version="2.0" srcLang="en" trgLang="ar"') && xlf.includes(`original="${course.id}"`), "XLIFF 2.0, en → ar, tied to the course");
check(/<source>Good <pc [^>]+>feedback<\/pc> is <pc [^>]+>specific<\/pc>\.<\/source>/.test(xlf), "rich text: words to translate, link and bold as protected codes");
check(xlf.includes("<source>A tidy desk</source>") && !xlf.includes("desk.jpg"), "alt text is translatable; file paths aren't in the file");
check(xlf.includes('name="labels.startCourse"'), "the player's own text is included");

// The "translator": every segment gets a target; the paragraph's codes are reordered; labels stay untranslated except one.
const translated = xlf.replace(/<unit id="u\d+" name="([^"]+)">([\s\S]*?)<\/unit>/g, (unit, name) => {
  if (name.startsWith("labels.") && name !== "labels.startCourse") return unit;
  return unit.replace(/<segment id="(s\d+)"><source>([\s\S]*?)<\/source><\/segment>/g, (_m, id, src) => {
    let t = `ع ${src}`;
    if (src.startsWith("Good ")) {
      const pcs = [...src.matchAll(/<pc [^>]+>/g)].map((m) => m[0]);
      t = `${pcs[1]}محددة</pc> هي ${pcs[0]}الملاحظات</pc> الجيدة.`;
    }
    if (name === "labels.startCourse") t = "ابدأ الدورة";
    return `<segment id="${id}"><source>${src}</source><target>${t}</target></segment>`;
  });
});

/* ------------------------------------------------------------ studio import */
await dialog.locator("#tr-file").setInputFiles({ name: "ar.xlf", mimeType: "application/xliff+xml", buffer: Buffer.from(translated) });
await dialog.getByRole("status").filter({ hasText: /Created the Arabic/ }).waitFor();
const status = await dialog.getByRole("status").textContent();
check(/still in the course's language/.test(status), `import reports what's left: ${status.trim().slice(0, 160)}`);
await dialog.locator("li", { hasText: "Arabic (ar)" }).waitFor();
const arId = (await call("list_translations", { course_id: course.id })).translations.find((t) => t.locale === "ar")?.id;
check(!!arId, "the Arabic translation is listed");
const ar = await getCourse(arId);
check(ar.locale === "ar" && ar.translation?.sourceId === course.id, `the translation is linked and in Arabic (locale ${ar.locale})`);
check(ar.lessons[0].blocks[0].content.body.startsWith('<p><strong>محددة</strong> هي <a href="#term:fb">الملاحظات</a> الجيدة.</p><ul><li>ع Say what you saw</li>'), `HTML rebuilt with the translator's order: ${ar.lessons[0].blocks[0].content.body.slice(0, 90)}`);
check(ar.lessons[0].blocks[1].content.image.src === "/golden/desk.jpg" && ar.lessons[0].blocks[1].content.image.alt === "ع A tidy desk", "image kept, alt translated");
check(ar.labels.startCourse === "ابدأ الدورة" && ar.glossary[0].term === "ع Feedback", "labels and glossary translated");
check(ar.lessons[1].quiz.questions[0].choices[0].correct === true, "quiz answer key survives");

// The translation opens right to left, with a note about where it came from.
await page.goto(`${base}/courses/${arId}`);
await page.locator(".ed-canvas").waitFor();
check((await page.locator(".ed-canvas").getAttribute("dir")) === "rtl", "the editor shows the Arabic course right to left");
dialog = await openDialog();
await dialog.getByText(/is the Arabic \(ar\) translation of/).waitFor();
check(true, "the translation's dialog points back to the source");
await page.keyboard.press("Escape");

// Re-export prefills; the source changes; re-import updates the same course and brings the new block.
const again = await page.request.get(`${base}/api/courses/${course.id}/xliff?lang=ar`);
const againXlf = await again.text();
check((againXlf.match(/<target>/g) ?? []).length >= 8, `re-export prefills the existing translation (${(againXlf.match(/<target>/g) ?? []).length} targets)`);
const lessonId = (await call("get_course", { course_id: course.id, detail: "outline" })).lessons[0].id;
await call("add_blocks", { course_id: course.id, lesson_id: lessonId, blocks: [{ type: "text", variant: "paragraph", content: { body: "<p>A new paragraph.</p>" } }] });
const re = await page.request.post(`${base}/api/courses/${course.id}/xliff`, { data: translated, headers: { "content-type": "application/xliff+xml" } });
const reBody = await re.json();
check(re.ok() && reBody.created === false && reBody.courseId === arId, `re-import updates the same translation (${JSON.stringify(reBody).slice(0, 120)})`);
const ar2 = await getCourse(arId);
check(ar2.lessons[0].blocks.length === 3 && ar2.lessons[0].blocks[2].content.body === "<p>A new paragraph.</p>", "the new source block comes along (in the source language until translated)");

// Refusals.
const other = await call("create_course", { title: "Other course", lessons: [{ title: "x", blocks: [] }] });
const wrong = await page.request.post(`${base}/api/courses/${other.id}/xliff`, { data: translated });
check(wrong.status() === 400 && /different course/.test((await wrong.json()).error), "a file from another course is refused");
const old = await page.request.post(`${base}/api/courses/${course.id}/xliff`, { data: '<?xml version="1.0"?><xliff version="1.2"><file original="x"/></xliff>' });
check(old.status() === 400 && /XLIFF 2\.0/.test((await old.json()).error), "XLIFF 1.2 is refused with a hint");

/* ------------------------------------------------------------ agent, over MCP */
const units = await call("get_translation_units", { course_id: course.id, target_language: "de" });
check(units.target_language === "de" && units.units.some((u) => u.id === "labels.questionOf" && u.text.includes("{n}")), `get_translation_units: ${units.count} units, labels included`);
const texts = Object.fromEntries(units.units.map((u) => [u.id, u.kind === "rich" ? u.text.replace(/>([^<]+)</g, (_m, w) => `>DE ${w}<`) : `DE ${u.text}`]));
const applied = await call("apply_translation", { course_id: course.id, target_language: "de", texts });
check(applied.created && applied.untranslated === 0 && applied.locale === "de", `apply_translation creates the German course (${applied.translated} translated)`);
const de = await getCourse(applied.courseId);
check(de.title === `DE ${TITLE}` && de.lessons[0].blocks[0].content.body.includes('<a href="#term:fb">DE feedback</a>'), "German text in place, links intact");
const list = await call("list_translations", { course_id: course.id });
check(list.translations.map((t) => t.locale).sort().join() === "ar,de", "list_translations: ar, de");
const still = await call("get_translation_units", { course_id: course.id, target_language: "de", only_untranslated: true });
check(still.count === 0, "only_untranslated is empty after a complete translation");

for (const [id, title] of [[arId, ar2.title], [applied.courseId, de.title], [other.id, "Other course"], [course.id, TITLE]]) await call("delete_course", { course_id: id, confirm_title: title });
await mcp.close();
await page.goto(base + "/settings/connections");
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
await browser.close();
