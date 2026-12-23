// Reviewer text suggestions (Rise parity, audit 2026-12-21 gap 8): a native speaker reviews a French
// translation, suggests new wording for a block (the review room's "Suggest new wording", axe), the team applies
// it from the editor's Comments panel with one click (axe) and the translation changes. Over the API and MCP:
// a mismatched line count is refused, list_review_comments shows the suggestion, apply_review_suggestion
// refuses a stale suggestion without force, and applies it with force.
// Hosted pattern: STUDIO_URL / STUDIO_EMAIL / STUDIO_PASSWORD (local defaults); everything it creates is deleted.
// Usage: node apps/studio/tests/suggestions.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const STAMP = Date.now().toString(36);
const TOKEN = `Suggestions e2e ${STAMP}`;
const TITLE = `Suggestions e2e ${STAMP}`;
const axe = async (page, what, exclude) => {
  let b = new AxeBuilder({ page }).withTags(TAGS);
  if (exclude) b = b.exclude(exclude);
  const r = await b.analyze();
  if (r.violations.length) console.log(JSON.stringify(r.violations.map((v) => v.nodes.map((n) => [n.target, n.failureSummary])), null, 1));
  check(r.violations.length === 0, `axe: ${what}${r.violations.length ? ` (${r.violations.map((v) => v.id).join(", ")})` : ""}`);
};

const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "suggestions-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
const refused = async (name, args) => { try { await call(name, args); return ""; } catch (e) { return String(e.message); } };
const created = [];

try {
  const course = await call("create_course", {
    title: TITLE,
    lessons: [{ title: "Welcome", blocks: [
      { type: "text", variant: "paragraph", content: { body: "<p>Hello and welcome.</p><p>Begin now.</p>" } },
      { type: "text", variant: "paragraph", content: { body: "<p>See you soon.</p>" } },
    ] }],
  });
  created.push([course.id, TITLE]);
  const u = await call("get_translation_units", { course_id: course.id, target_language: "fr", include_labels: false });
  const fr = { "Hello and welcome.": "Bonjour et bienvenue.", "Begin now.": "Commençons.", "See you soon.": "À bientôt." };
  const texts = Object.fromEntries(u.units.map((x) => [x.id, x.text.replace(/>([^<]+)</g, (_m, w) => `>${fr[w] ?? w}<`)]));
  const tr = await call("apply_translation", { course_id: course.id, target_language: "fr", texts });
  created.unshift([tr.courseId, tr.title]);
  const bodies = u.units.filter((x) => x.id.endsWith("content.body"));
  const blockOf = (id) => /blocks\[([^\]]+)\]/.exec(id)[1];
  const lessonOf = (id) => /lessons\[([^\]]+)\]/.exec(id)[1];
  const link = await call("create_review_link", { course_id: tr.courseId, title: `Relecture ${STAMP}` });

  /* ------------------------------------------------------- the reviewer */
  const rctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  const rev = await rctx.newPage();
  // A slow machine: the page's short timers fire late, once the reviewer is already typing. It mustn't take the cursor.
  await rev.addInitScript(() => {
    const later = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...rest) => later(fn, ms === 50 ? 900 : ms, ...rest);
  });
  await rev.goto(link.url);
  await rev.fill("#r-name", "Rita Relectrice");
  await rev.click("button:has-text('Start reviewing')");
  const player = rev.frameLocator('iframe[title="Course"]');
  await player.getByRole("button", { name: /Start course|Commencer/ }).first().click().catch(() => {});
  const block = player.locator("[data-cf-block='text']").first();
  await block.hover();
  await block.getByRole("button", { name: /Comment on this block|Commenter/ }).click();
  await rev.getByRole("button", { name: "Suggest new wording" }).click();
  const box = rev.getByLabel("Suggested text");
  await box.focus();
  await rev.waitForTimeout(1000);
  check(await box.evaluate((el) => el === document.activeElement), "the cursor stays where the reviewer put it");
  check((await box.inputValue()) === "Bonjour et bienvenue.\nCommençons.", "the suggestion box starts from the block's text, one line per paragraph");
  await box.fill("Bonjour, et bienvenue !\nCommençons.");
  await rev.getByLabel("Why (optional)").fill("Plus naturel.");
  // Buttons fade from their disabled look: check contrast once the fade is over.
  await rev.waitForFunction(() => [...document.querySelectorAll("aside button")].every((b) => getComputedStyle(b).opacity === "1" || b.disabled));
  await axe(rev, "review room, suggesting new wording", 'iframe[title="Course"]');
  await rev.getByRole("button", { name: "Post suggestion" }).click();
  await rev.locator("article", { hasText: "Plus naturel." }).waitFor();
  check(await rev.locator("article ins", { hasText: "Bonjour, et bienvenue !" }).isVisible(), "the reviewer's thread shows the suggested text");

  const api = `${link.url.replace("/review/", "/api/review/")}/comments`;
  const bad = await rev.request.post(api, { data: { body: "", blockId: blockOf(bodies[0].id), lessonId: lessonOf(bodies[0].id), suggest: { unit: bodies[0].id, text: "Une seule ligne" } } });
  check(bad.status() === 400 && /one line for each of the 2/.test((await bad.json()).error), "a suggestion with the wrong number of lines is refused");
  const second = await rev.request.post(api, { data: { body: "", blockId: blockOf(bodies[1].id), lessonId: lessonOf(bodies[1].id), suggest: { unit: bodies[1].id, text: "À très bientôt." } } });
  check(second.ok(), "a second suggestion over the API (no comment text)");

  /* ------------------------------------------------------- the team */
  const list = await call("list_review_comments", { course_id: tr.courseId });
  const first = list.find((c) => c.body === "Plus naturel.");
  const other = list.find((c) => c.suggestion?.text_id === bodies[1].id);
  check(first?.suggestion?.suggested === "<p>Bonjour, et bienvenue !</p><p>Commençons.</p>" && first.suggestion.current === "<p>Bonjour et bienvenue.</p><p>Commençons.</p>", "list_review_comments shows the current and suggested text");
  check(/^Suggested text: “À très bientôt\.”$/.test(other?.body ?? ""), `a suggestion without a comment gets a readable body (${other?.body})`);

  await page.goto(`${base}/courses/${tr.courseId}`);
  await page.getByRole("button", { name: /Comments/ }).click();
  const thread = page.locator('aside[aria-label="Comments"] article', { hasText: "Plus naturel." });
  await thread.waitFor();
  // Blocks reveal with a fade: check contrast once they've settled.
  await page.waitForFunction(() => [...document.querySelectorAll(".cf-block__inner")].every((el) => getComputedStyle(el).opacity === "1"));
  await page.waitForTimeout(600);
  await axe(page, "editor comments with a suggestion");
  await thread.getByRole("button", { name: "Apply suggestion" }).click();
  await page.locator('aside[aria-label="Comments"] article', { hasText: "Plus naturel." }).waitFor({ state: "detached" }); // resolved: leaves the Open list
  const after = await call("get_translation_units", { course_id: course.id, target_language: "fr", include_labels: false });
  check(after.units.find((x) => x.id === bodies[0].id)?.translation === "<p>Bonjour, et bienvenue !</p><p>Commençons.</p>", "Apply suggestion changed the translation");
  const resolved = (await call("list_review_comments", { course_id: tr.courseId, status: "RESOLVED" })).find((c) => c.id === first.id);
  check(resolved?.suggestion?.applied && resolved.replies.some((r) => r.body === "Applied the suggested text."), "the thread is resolved with an 'applied' reply");

  // Someone changes the text first: the suggestion is stale.
  await call("apply_translation", { course_id: course.id, target_language: "fr", texts: { [bodies[1].id]: "<p>Au revoir.</p>" } });
  check(/changed since/.test(await refused("apply_review_suggestion", { comment_id: other.id })), "apply_review_suggestion refuses a stale suggestion");
  await call("apply_review_suggestion", { comment_id: other.id, force: true });
  const last = await call("get_translation_units", { course_id: course.id, target_language: "fr", include_labels: false });
  check(last.units.find((x) => x.id === bodies[1].id)?.translation === "<p>À très bientôt.</p>", "…and applies it with force");
  check(/already applied/.test(await refused("apply_review_suggestion", { comment_id: other.id })), "a suggestion applies once");
  await rctx.close();
} catch (e) {
  check(false, String(e?.stack ?? e));
} finally {
  for (const [id, title] of created) await call("delete_course", { course_id: id, confirm_title: title }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
  await browser.close();
}
