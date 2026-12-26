// Multi-language publishing: a course and its French and Arabic
// translations published together. MCP: export_course (website, SCORM 1.2, cmi5) with languages, errors for
// unknown languages and for a translation, share link with languages, publish with a new set. The exported
// website opens from disk: the picker preselects the browser's language, the menu switches language (Arabic
// right to left) and progress carries over. The share link opens in French with ?lang=fr. The editor's share
// link and LMS dialogs offer the translations (axe on both).
// Hosted pattern: STUDIO_URL / STUDIO_EMAIL / STUDIO_PASSWORD (local defaults); everything it creates is deleted.
// Usage: node apps/studio/tests/multilang.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
import { unzipSync, strFromU8 } from "fflate";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const STAMP = Date.now().toString(36);
const TOKEN = `Multilang e2e ${STAMP}`;
const TITLE = `Multilang e2e ${STAMP}`;

const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 }, acceptDownloads: true })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "multilang-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
const refused = async (name, args) => { try { await call(name, args); return ""; } catch (e) { return String(e.message); } };
const created = [];
const work = mkdtempSync(join(tmpdir(), "cf-multilang-"));

try {
  /* ------------------------------------------------- a course and two translations */
  const course = await call("create_course", {
    title: TITLE,
    lessons: [
      { title: "Welcome", blocks: [{ type: "text", variant: "paragraph", content: { body: "<p>Hello and welcome.</p>" } }] },
      { title: "Practice", blocks: [{ type: "text", variant: "paragraph", content: { body: "<p>Try it yourself.</p>" } }] },
      { title: "Wrap-up", blocks: [{ type: "text", variant: "paragraph", content: { body: "<p>Well done.</p>" } }] },
    ],
  });
  created.push([course.id, TITLE]);
  const translate = async (lang, prefix) => {
    const u = await call("get_translation_units", { course_id: course.id, target_language: lang, include_labels: false });
    const texts = Object.fromEntries(u.units.map((x) => [x.id, x.kind === "rich" ? x.text.replace(/>([^<]+)</g, (_m, w) => `>${prefix} ${w}<`) : `${prefix} ${x.text}`]));
    const r = await call("apply_translation", { course_id: course.id, target_language: lang, texts });
    created.unshift([r.courseId, r.title]);
    return r;
  };
  const fr = await translate("fr", "FR");
  const ar = await translate("ar", "ع");
  check(fr.created && ar.created, "French and Arabic translations created over MCP");

  /* ------------------------------------------------- MCP: errors */
  check(/no ja translation.*fr.*ar|no ja translation.*ar.*fr/i.test(await refused("export_course", { course_id: course.id, format: "web", languages: ["ja"] })), "export_course refuses a language the course has no translation for, naming the ones it has");
  check(/translation\. Publish languages together from the original/.test(await refused("export_course", { course_id: fr.courseId, format: "web", languages: ["all"] })), "a translation can't be published with languages: it points to the original");
  check(/Only websites \(web\) and LMS packages/.test(await refused("export_course", { course_id: course.id, format: "pdf", languages: ["fr"] })), "PDFs are one language each");

  /* ------------------------------------------------- website with every language */
  const web = await call("export_course", { course_id: course.id, format: "web", languages: ["all"] });
  check(web.languages?.slice().sort().join() === "ar,fr", `export_course web: languages ${web.languages}`);
  const res = await page.request.get(web.url);
  check(res.ok() && /multilanguage-website\.zip/.test(res.headers()["content-disposition"] ?? ""), "the website download is named as multi-language");
  const files = unzipSync(new Uint8Array(await res.body()));
  const html = strFromU8(files["index.html"]);
  const payload = JSON.parse(html.match(/<script id="cf-course" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  const ids = (c) => c.lessons.map((l) => l.id).join();
  check(payload.languages?.length === 2 && payload.languages.every((l) => l.course.id === payload.course.id && ids(l.course) === ids(payload.course)), "every language has the original's id and lesson ids (one course, progress carries over)");
  const frEd = payload.languages.find((l) => l.locale === "fr");
  check(frEd?.course.title === `FR ${TITLE}` && frEd.course.lessons[1].title === "FR Practice", "the French edition carries the French text");
  for (const [name, data] of Object.entries(files)) {
    const p = join(work, "site", name);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, data);
  }

  // Open it from disk with a French browser.
  const ctx = await browser.newContext({ locale: "fr-FR", viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const learner = await ctx.newPage();
  learner.on("pageerror", (e) => console.log("player error:", String(e)));
  await learner.goto(pathToFileURL(join(work, "site", "index.html")).href);
  const picker = learner.getByRole("dialog");
  await picker.waitFor();
  check((await picker.getByRole("button", { name: /Français/ }).getAttribute("aria-current")) === "true", "first launch: the picker preselects the browser's language (French)");
  check((await picker.getByRole("button").count()) === 3, "the picker lists English, French and Arabic");
  await learner.waitForFunction(() => [...document.querySelectorAll(".cf-langs__box")].every((el) => getComputedStyle(el).opacity === "1"));
  const pa = await new AxeBuilder({ page: learner }).include(".cf-langs").withTags(TAGS).analyze();
  check(pa.violations.length === 0, `axe: launch picker${pa.violations.length ? ` (${pa.violations.map((v) => v.id).join(", ")})` : ""}`);
  await picker.getByRole("button", { name: /Français/ }).click();
  await learner.locator("html[lang=fr]").waitFor({ state: "attached" });
  check((await learner.locator(".cf-cover__title").textContent()) === `FR ${TITLE}`, "French chosen: the cover is in French");
  // Closed and opened again, as a learner would.
  const key = `cf:${payload.course.id}:progress`;
  const siteUrl = learner.url().split("#")[0];
  const reopen = async () => {
    await learner.goto("about:blank");
    await learner.goto(siteUrl + "#/lesson/" + payload.course.lessons[1].id);
    await learner.locator(".cf-lessons").waitFor();
  };
  await reopen();
  check((await learner.getByRole("dialog").count()) === 0 && (await learner.locator("html").getAttribute("lang")) === "fr", "the choice is remembered: no picker on the next launch");
  // A learner who finished lesson 1 and is on lesson 2 (as the player stores it in the browser). The player saves its
  // own state when the page goes away, so the edit is made before it starts again. The state is read here, not in the
  // init script: on a busy machine Chromium can still show a new page empty storage that early.
  const state = JSON.parse(await learner.evaluate((k) => localStorage.getItem(k), key));
  await learner.addInitScript(([k, seeded]) => {
    if (location.protocol !== "file:" || localStorage.getItem("e2e:seeded")) return;
    localStorage.setItem("e2e:seeded", "1");
    localStorage.setItem(k, seeded);
  }, [key, JSON.stringify({ ...state, done: [payload.course.lessons[0].id], quizzes: {} })]);
  await reopen();
  // (Lesson 2 is one short text block, so viewing it completes it too.)
  check((await learner.locator(".cf-lessons > li").first().getAttribute("data-done")) === "true", "French: lesson 1 shows as done");
  await learner.locator(".cf-sidebar [data-cf-language]").click();
  await learner.getByRole("dialog").getByRole("button", { name: /العربية/ }).click();
  await learner.locator("html[dir=rtl]").waitFor({ state: "attached" });
  check((await learner.locator(".cf-lesson-link[aria-current] .cf-lesson-link__title").textContent()) === "ع Practice", "switched to Arabic from the menu: same lesson, right to left");
  const saved = JSON.parse(await learner.evaluate((k) => localStorage.getItem(k), key));
  check((await learner.locator(".cf-lessons > li").first().getAttribute("data-done")) === "true" && saved.lang === "ar" && saved.done.includes(payload.course.lessons[0].id), "progress carried over, and the new language is saved with it");
  await ctx.close();

  /* ------------------------------------------------- LMS packages: one course */
  const scorm = await call("export_course", { course_id: course.id, format: "scorm12", languages: ["fr"] });
  const sz = unzipSync(new Uint8Array(await (await page.request.get(scorm.url)).body()));
  const manifest = strFromU8(sz["imsmanifest.xml"]);
  check((manifest.match(/adlcp:scormtype="sco"/g) ?? []).length === 1, "SCORM 1.2: one SCO for every language");
  check(JSON.parse(strFromU8(sz["index.html"]).match(/<script id="cf-course" type="application\/json">([\s\S]*?)<\/script>/)[1]).languages.map((l) => l.locale).join() === "fr", "SCORM 1.2: only the chosen language goes in");
  const cmi5 = await call("export_course", { course_id: course.id, format: "cmi5", languages: ["fr", "ar"] });
  const cx = strFromU8(unzipSync(new Uint8Array(await (await page.request.get(cmi5.url)).body()))["cmi5.xml"]);
  check(cx.includes(`<langstring lang="fr">FR ${TITLE}</langstring>`) && (cx.match(/<au /g) ?? []).length === 1, "cmi5: one AU, named in every language");

  /* ------------------------------------------------- share link with languages */
  const link = await call("create_share_link", { course_id: course.id, languages: ["fr"] });
  check(link.languages?.join() === "fr", "create_share_link: published with French");
  const sp = await (await browser.newContext({ locale: "ja-JP", reducedMotion: "reduce" })).newPage();
  await sp.goto(link.url + "?lang=fr");
  await sp.locator("html[lang=fr]").waitFor({ state: "attached", timeout: 30_000 });
  check((await sp.getByRole("dialog").count()) === 0, "?lang=fr opens the share link in French without asking");
  await sp.context().clearCookies();
  await sp.evaluate(() => localStorage.clear());
  await sp.goto(link.url);
  await sp.getByRole("dialog").waitFor();
  check((await sp.getByRole("dialog").getByRole("button", { name: /English/ }).getAttribute("aria-current")) === "true", "a Japanese browser gets the original preselected");
  await sp.context().close();
  const listed = (await call("list_share_links", { course_id: course.id })).find((l) => l.id === link.id);
  check(listed?.languages?.join() === "fr", "list_share_links reports the languages");
  const re = await call("publish_share_link", { course_id: course.id, share_id: link.id, languages: [] });
  check(re.version === 2 && re.languages.length === 0, "publish_share_link with [] publishes this course's language only");
  const re2 = await call("publish_share_link", { course_id: course.id, share_id: link.id, languages: ["all"] });
  check(re2.languages.slice().sort().join() === "ar,fr", "publish_share_link with all adds every translation back");

  /* ------------------------------------------------- the editor's dialogs */
  await page.goto(`${base}/courses/${course.id}`);
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /Share link/ }).click();
  let dialog = page.getByRole("dialog", { name: "Share link" });
  const langs = dialog.getByRole("group", { name: "Languages" });
  await langs.waitFor();
  check((await langs.getByRole("checkbox").count()) === 3, "Share link dialog: Languages lists the original and both translations");
  check(await dialog.getByText(/English, (Arabic|French),? and (French|Arabic)/).first().waitFor({ timeout: 10_000 }).then(() => true, () => false), "the link's row lists its languages");
  await page.waitForFunction(() => { const d = document.querySelector('[role="dialog"]'); return !!d && getComputedStyle(d.parentElement).opacity === "1" && getComputedStyle(d).transform === "none"; });
  let axe = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(TAGS).analyze();
  check(axe.violations.length === 0, `axe: share link dialog with languages${axe.violations.length ? ` (${axe.violations.map((v) => v.id).join(", ")})` : ""}`);
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /LMS package/ }).click();
  dialog = page.getByRole("dialog", { name: "Export for an LMS" });
  await dialog.getByRole("group", { name: "Languages" }).getByRole("checkbox", { name: /French/ }).check();
  const href = await dialog.getByRole("link", { name: "Download" }).getAttribute("href");
  check(/languages=fr\b/.test(href ?? ""), `LMS dialog: the download includes the chosen language (${href})`);
  await page.waitForFunction(() => { const d = document.querySelector('[role="dialog"]'); return !!d && getComputedStyle(d.parentElement).opacity === "1" && getComputedStyle(d).transform === "none"; });
  axe = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(TAGS).analyze();
  check(axe.violations.length === 0, `axe: LMS dialog with languages${axe.violations.length ? ` (${axe.violations.map((v) => v.id).join(", ")})` : ""}`);
} catch (e) {
  check(false, String(e?.stack ?? e));
} finally {
  for (const [id, title] of created) await call("delete_course", { course_id: id, confirm_title: title }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
