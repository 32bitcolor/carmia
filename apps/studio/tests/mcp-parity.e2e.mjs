// MCP parity: the tools that mirror the editor's December features (format and new course options,
// duplicate_lesson, manage_blocks, snapshots, live package options, survey results, review links, team
// comments, media upload checks, delete_template, LMS links over LTI). Usage: node tests/mcp-parity.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
let failed = 0;
const check = (ok, what) => (console.log(`${ok ? "✓" : "✗"} ${what}`), ok || (failed++, (process.exitCode = 1)));

const b = await browserType.launch();
const page = await (await b.newContext()).newPage();
await page.goto(base + "/login");
await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections");
// Unique names: the test server is shared, so nothing here may collide with someone else's.
const run = Date.now();
const tokenName = `MCP parity e2e ${run}`;
const title = `MCP parity e2e ${run}`;
await page.fill("#t-name", tokenName);
await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();

const client = new Client({ name: "parity-e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  const at = [text.indexOf("{"), text.indexOf("[")].filter((i) => i >= 0).sort((x, y) => x - y)[0] ?? 0;
  try {
    return JSON.parse(text.slice(at));
  } catch {
    return text;
  }
};
const fails = async (name, args, re) => {
  try {
    await call(name, args);
    return false;
  } catch (e) {
    return re.test(e.message);
  }
};

const names = (await client.listTools()).tools.map((t) => t.name);
const NEW = ["duplicate_lesson", "manage_blocks", "delete_template", "list_snapshots", "save_snapshot", "restore_snapshot", "delete_snapshot", "set_live_package_options", "turn_off_live_package", "get_survey_results", "list_review_links", "revoke_review_link", "add_comment", "upload_media_from_url", "list_lms_links", "offer_course_to_lms", "get_lms_link_results", "publish_lms_link", "turn_off_lms_link"];
check(NEW.every((n) => names.includes(n)), `the server lists the new tools (${NEW.filter((n) => !names.includes(n)).join(", ") || "all present"})`);

const text = (h, body = "<p>Body.</p>") => ({ type: "text", variant: "heading-paragraph", content: { heading: h, body } });
const created = await call("create_course", {
  title,
  lessons: [
    { title: "One", blocks: [text("A"), text("B"), text("C")] },
    { title: "Two", blocks: [text("D")] },
  ],
});
const courseId = created.course_id ?? created.id;
const full = () => call("get_course", { course_id: courseId, detail: "full" });
let c = await full();
const [l1, l2] = c.lessons;
const [a, bb, cc] = l1.blocks.map((x) => x.id);

// update_course: format and the options the description was missing.
await call("update_course", { course_id: courseId, format: "microlearning", navigation: { progressStyle: "check", blocks: "step", stepIndicator: "numbers" }, tracking: { hideCover: true, lmsOnly: true } });
c = await full();
check(c.format === "microlearning" && c.navigation.progressStyle === "check" && c.navigation.blocks === "step" && c.navigation.stepIndicator === "numbers", "update_course sets format, progressStyle and step pacing");
check(c.tracking.hideCover === true && c.tracking.lmsOnly === true, "update_course sets hideCover and lmsOnly");
await call("update_course", { course_id: courseId, format: "course" });

// Narration on new blocks (add_blocks / create_course used to drop it).
const nb = await call("add_blocks", { course_id: courseId, lesson_id: l2.id, blocks: [{ type: "text", content: { body: "<p>Narrated.</p>" }, narration: { src: "/golden/sbi-intro.mp4", position: "bottom", transcript: "<p>Words.</p>" } }] });
c = await full();
const nblock = c.lessons[1].blocks.find((x) => x.id === nb.block_ids[0]);
check(nblock?.narration?.src === "/golden/sbi-intro.mp4" && nblock.narration.position === "bottom", "add_blocks keeps a block's narration");
await call("delete_block", { course_id: courseId, block_id: nb.block_ids[0] });
c = await full();

// duplicate_lesson
const dup = await call("duplicate_lesson", { course_id: courseId, lesson_id: l2.id });
c = await full();
check(c.lessons.length === 3 && c.lessons[2].id === dup.lesson_id && c.lessons[2].blocks.length === 1 && c.lessons[2].blocks[0].id !== l2.blocks[0].id, "duplicate_lesson copies a lesson after it, with fresh block ids");

// manage_blocks
const d = await call("manage_blocks", { course_id: courseId, action: "duplicate", block_ids: [cc, a] });
c = await full();
check(d.block_ids.length === 2 && c.lessons[0].blocks.map((x) => x.content.heading).join("") === "ABCAC", `manage_blocks duplicate: copies after the last, in course order (${c.lessons[0].blocks.map((x) => x.content.heading).join("")})`);
await call("manage_blocks", { course_id: courseId, action: "style", block_ids: [a, bb], style: { surface: "subtle", paddingTop: "L" } });
c = await full();
check(c.lessons[0].blocks.slice(0, 2).every((x) => x.style.surface === "subtle" && x.style.paddingTop === "L"), "manage_blocks style applies to each");
await call("manage_blocks", { course_id: courseId, action: "copy", block_ids: [a], lesson_id: l2.id });
await call("manage_blocks", { course_id: courseId, action: "move", block_ids: [bb], lesson_id: l2.id });
c = await full();
check(c.lessons[1].blocks.map((x) => x.content.heading).join("") === "DAB" && !c.lessons[0].blocks.some((x) => x.id === bb), "manage_blocks copy and move go to the end of the lesson");
await call("manage_blocks", { course_id: courseId, action: "delete", block_ids: d.block_ids });
c = await full();
check(c.lessons[0].blocks.map((x) => x.content.heading).join("") === "AC", "manage_blocks delete");
check(await fails("manage_blocks", { course_id: courseId, action: "delete", block_ids: ["nope"] }, /No block nope/), "manage_blocks rejects unknown ids instead of ignoring them");
check(await fails("manage_blocks", { course_id: courseId, action: "move", block_ids: [a] }, /needs lesson_id/), "manage_blocks move needs lesson_id");

// Snapshots
const snap = await call("save_snapshot", { course_id: courseId, name: "Before rewrite" });
await call("update_lesson", { course_id: courseId, lesson_id: l1.id, title: "Rewritten" });
let list = await call("list_snapshots", { course_id: courseId });
check(list.some((x) => x.id === snap.snapshot_id && x.name === "Before rewrite" && !x.automatic), "save_snapshot + list_snapshots");
await call("restore_snapshot", { course_id: courseId, snapshot_id: snap.snapshot_id });
c = await full();
list = await call("list_snapshots", { course_id: courseId });
check(c.lessons[0].title === "One" && list.some((x) => x.automatic && /Before restoring/.test(x.name)), "restore_snapshot puts the version back and saves the current one first");
await call("delete_snapshot", { course_id: courseId, snapshot_id: snap.snapshot_id });
check(!(await call("list_snapshots", { course_id: courseId })).some((x) => x.id === snap.snapshot_id), "delete_snapshot");

// Live packages: options and turning off.
const pkg = await call("create_live_package", { course_id: courseId, standard: "scorm12" });
const opts = await call("set_live_package_options", { course_id: courseId, package_id: pkg.id, notify_updates: true });
check(opts.notify_updates === true && opts.reset_on_update === false, "set_live_package_options");
let pkgs = await call("list_live_packages", { course_id: courseId });
check(pkgs[0].notify_updates === true && pkgs[0].reset_on_update === false, "list_live_packages shows the update options");
await call("turn_off_live_package", { course_id: courseId, package_id: pkg.id });
pkgs = await call("list_live_packages", { course_id: courseId });
check(pkgs[0].turned_off === true, "turn_off_live_package");
const sr = await call("get_survey_results", { course_id: courseId });
check(Array.isArray(sr) && sr.length === 0, "get_survey_results (none yet)");

// LMS links (LTI 1.3): offer, publish, results, turn off; kept apart from live packages.
let lms = await call("list_lms_links", { course_id: courseId });
check(Array.isArray(lms.links) && lms.links.length === 0 && Array.isArray(lms.connected_lms), "list_lms_links (none yet, with the connected LMSs)");
const offered = await call("offer_course_to_lms", { course_id: courseId });
check(offered.status === "live" && offered.version === 1, "offer_course_to_lms");
const again = await call("offer_course_to_lms", { course_id: courseId });
check(again.id === offered.id, "offer_course_to_lms reuses the course's live link instead of making a second");
check((await call("publish_lms_link", { course_id: courseId, link_id: offered.id })).version === 2, "publish_lms_link");
const lr = await call("get_lms_link_results", { course_id: courseId, link_id: offered.id });
check(lr.status === "live" && lr.learners === 0 && Array.isArray(lr.learner_rows), "get_lms_link_results");
check(!(await call("list_live_packages", { course_id: courseId })).some((x) => x.id === offered.id), "an LMS link isn't listed as a live package");
check(await fails("publish_live_package", { course_id: courseId, package_id: offered.id }, /./), "live-package tools refuse an LMS link");
check(await fails("publish_lms_link", { course_id: courseId, link_id: pkg.id }, /doesn't belong/), "LMS-link tools refuse a live package");
await call("turn_off_lms_link", { course_id: courseId, link_id: offered.id });
lms = await call("list_lms_links", { course_id: courseId });
check(lms.links[0].status === "off", "turn_off_lms_link");
check(await fails("publish_lms_link", { course_id: courseId, link_id: offered.id }, /turned off/), "a turned-off LMS link can't be published");

// Review links and team comments
const link = await call("create_review_link", { course_id: courseId, title: "Round 1" });
const links = await call("list_review_links", { course_id: courseId });
check(links.some((l) => l.id === link.id && l.url && !l.turned_off), "list_review_links");
await call("revoke_review_link", { course_id: courseId, link_id: link.id });
check((await call("list_review_links", { course_id: courseId })).find((l) => l.id === link.id).turned_off, "revoke_review_link");
const cm = await call("add_comment", { course_id: courseId, block_id: a, body: "This heading could be a question." });
const threads = await call("list_review_comments", { course_id: courseId });
const flat = JSON.stringify(threads);
check(!!cm.comment_id && flat.includes("This heading could be a question.") && flat.includes(a), "add_comment pins a team comment to a block");
await call("add_comment", { course_id: courseId, body: "Agreed.", reply_to: cm.comment_id });
check(JSON.stringify(await call("list_review_comments", { course_id: courseId })).includes("Agreed."), "add_comment replies in a thread");
check(await fails("add_comment", { course_id: courseId, body: "x", block_id: "nope" }, /No block nope/), "add_comment checks the block");

// Media upload refuses unsafe URLs (no outbound download needed for the check).
check(await fails("upload_media_from_url", { url: "https://127.0.0.1/a.mp3" }, /./), "upload_media_from_url refuses private addresses");
check(await fails("upload_media_from_url", { url: "http://example.com/a.mp3" }, /./), "upload_media_from_url refuses plain http");

// delete_template
const saved = await call("save_template", { course_id: courseId, block_ids: [a], name: `MCP parity tmp ${run}` });
await call("delete_template", { template_id: saved.id });
check(!(await call("list_templates")).templates.some((t) => t.id === saved.id), "delete_template");
check(await fails("delete_template", { template_id: "builtin:opener" }, /can't be deleted/), "delete_template keeps built-ins");

// Several authors, a lesson's own author, and the full-screen menu's picture.
await call("update_course", { course_id: courseId, author: { name: "Dana Ruiz" }, authors: [{ id: "kai", name: "Kai Brennan" }], navigation: { type: "overlay", overlayImage: { src: "https://example.com/menu.jpg", alt: "", decorative: true }, overlayWash: { tone: "light", opacity: 0.9 } } });
const firstLesson = (await full()).lessons[0].id;
await call("update_lesson", { course_id: courseId, lesson_id: firstLesson, author_id: "kai" });
let au = await full();
check(au.authors?.[0]?.name === "Kai Brennan" && au.lessons[0].authorId === "kai" && au.navigation.overlayWash.tone === "light" && /menu\.jpg/.test(au.navigation.overlayImage?.src), "update_course authors + menu picture; update_lesson author_id");
check(await fails("update_lesson", { course_id: courseId, lesson_id: firstLesson, author_id: "nobody" }, /No author "nobody"/), "update_lesson checks the author");
check(await fails("update_course", { course_id: courseId, navigation: { overlayWash: { opacity: 0.3 } } }, /./), "the menu wash can't go below 75%");
await call("update_lesson", { course_id: courseId, lesson_id: firstLesson, author_id: "" });
au = await full();
check(!au.lessons[0].authorId, "author_id \"\" goes back to every author");

// Clean up.
await call("delete_course", { course_id: courseId, confirm_title: title });
await client.close();
await page.goto(base + "/settings/connections");
await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
await b.close();
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
