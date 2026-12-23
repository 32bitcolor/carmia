// Review links and comments end to end, plus PDF export:
// reviewer (no account) comments on a block → Claude reads and resolves it over MCP → the reviewer
// sees the reply → the editor's comments panel shows the thread. Usage: node tests/review.e2e.mjs [outDir]
import AxeBuilder from "@axe-core/playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? "."; mkdirSync(out, { recursive: true });
let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };
const axe = async (page, label, exclude) => {
  let b = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
  if (exclude) b = b.exclude(exclude);
  const v = (await b.analyze()).violations;
  check(v.length === 0, `${label}: no axe violations${v.length ? ` (${v.map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(" ") + " " + (n.any[0]?.message ?? "")).join(" | ")}`).join("; ")})` : ""}`);
};

const browser = await browserType.launch();
const team = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await team.goto(base + "/login"); await team.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await team.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await team.click("button:has-text('Sign in')"); await team.waitForURL(base + "/");
await team.goto(base + "/settings/connections"); // Unique names: the test server is shared.
const run = Date.now(); const tokenName = `Review e2e ${run}`; const title = `Review e2e ${run}`;
await team.fill("#t-name", tokenName); await team.click("button:has-text('Create token')");
const token = await team.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "review-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

const course = await call("create_course", {
  title,
  lessons: [
    { title: "Welcome", blocks: [{ type: "text", variant: "heading-paragraph", content: { heading: "Why security matters", body: "<p>Phishing costs millions every year.</p>" } }, { type: "statement", variant: "bold", content: { text: "<p>Think before you click.</p>" } }] },
    { title: "Check", blocks: [{ type: "knowledge-check", content: { question: "<p>Is this phishing?</p>", choices: [{ text: "<p>Yes</p>", correct: true }, { text: "<p>No</p>" }] } }] },
  ],
});
const link = await call("create_review_link", { course_id: course.id, title: "Security course review" });
check(/\/review\//.test(link.url), `review link created: ${link.url.replace(/[^/]+$/, "…")}`);
const locked = await call("create_review_link", { course_id: course.id, title: "Locked review", password: "open-sesame-42" });

// A reviewer with no account.
const rctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
const rev = await rctx.newPage();
await rev.goto(link.url);
await rev.getByRole("heading", { name: "Security course review" }).waitFor();
await axe(rev, "review gate");
await rev.fill("#r-name", "Rita Reviewer");
await rev.click("button:has-text('Start reviewing')");
const player = rev.frameLocator('iframe[title="Course"]');
await player.getByRole("button", { name: /Start course/ }).click();
const block = player.locator("[data-cf-block='text']").first();
await block.hover();
await block.getByRole("button", { name: "Comment on this block" }).click();
await rev.locator("#r-draft:focus").waitFor(); // the pin puts the keyboard in the box, in every browser
await rev.fill("#r-draft", "Can we cite a source for the cost figure?");
await rev.click("button:has-text('Post comment')");
await rev.locator("article", { hasText: "Can we cite a source" }).waitFor();
await player.locator("[data-cf-block='text'] .cf-commentpin[data-count]").first().waitFor();
check(true, "reviewer pinned a comment to a block; the pin shows its count");
await axe(rev, "review room", 'iframe[title="Course"]');
await rev.screenshot({ path: `${out}/review-room.png` });

// Claude reads and resolves it.
const comments = await call("list_review_comments", { course_id: course.id });
const c = comments[0];
check(comments.length === 1 && c.author === "Rita Reviewer" && /^text: Why security matters/.test(c.on) && c.via === "Security course review", `list_review_comments: "${c?.body}" on ${c?.on}`);
await call("resolve_comment", { course_id: course.id, comment_id: c.id, reply: "Added a source line under the paragraph." });
check((await call("list_review_comments", { course_id: course.id, status: "OPEN" })).length === 0, "resolved over MCP");

// The reviewer sees the reply and the resolution.
await rev.reload();
await rev.locator("article", { hasText: "Added a source line" }).getByText("Resolved").waitFor();
check(true, "reviewer sees the team's reply and the resolved state");

// Versions (Review 360): publishing changes adds version 2; version 1 stays readable; comments record theirs.
check(comments[0].version === 1, `the first comment records version 1 (got ${comments[0].version})`);
await call("update_block", { course_id: course.id, block_id: (await call("get_course", { course_id: course.id, detail: "outline" })).lessons[0].blocks[0].id, content: { body: "<p>Phishing costs millions every year (FBI IC3, 2025).</p>" } }).catch(() => {});
const v2 = await call("update_review_link", { course_id: course.id, link_id: link.id });
check(v2.version === 2, `update_review_link publishes version 2 (got ${v2.version})`);
check((await call("list_review_links", { course_id: course.id })).find((l) => l.id === link.id)?.version === 2, "list_review_links reports version 2");
await rev.reload();
const picker = rev.getByLabel("Version");
check((await picker.locator("option").allInnerTexts()).length === 2 && /Current version \(2\)/.test(await picker.locator("option:checked").innerText()), "reviewer has a Version menu on the current version (2)");
const block2 = player.locator("[data-cf-block='statement']").first();
await player.getByRole("button", { name: /Start course|Resume course/ }).click().catch(() => {});
await block2.hover();
await block2.getByRole("button", { name: "Comment on this block" }).click();
await rev.locator("#r-draft:focus").waitFor();
await rev.fill("#r-draft", "Make this bolder?");
await rev.click("button:has-text('Post comment')");
await rev.locator("article", { hasText: "Make this bolder?" }).getByText("· version 2").waitFor();
check(true, "a comment on the current version shows version 2");
await picker.selectOption("1");
await rev.waitForURL(/\?v=1$/);
await rev.getByText("You’re viewing version 1").waitFor();
check((await rev.locator("article", { hasText: "Make this bolder?" }).getByRole("button", { name: "Reply" }).count()) === 0, "version 1 is read only: no Reply");
await axe(rev, "review room (earlier version)", 'iframe[title="Course"]');
await rev.getByRole("button", { name: "Go to the current version" }).click();
await rev.waitForURL((u) => !u.search);
check(true, "back to the current version");

// Export comments (Rise's "Export comments"): CSV over MCP and from the editor.
const csv = await call("list_review_comments", { course_id: course.id, status: "ALL", format: "csv" });
check(typeof csv === "string" && csv.includes('"Thread","Type","Status"') && csv.includes("Rita Reviewer") && csv.includes('"Reply"') && csv.includes("Added a source line"), "list_review_comments format csv: comment and reply rows");
const csvRes = await team.request.get(`${base}/api/courses/${course.id}/comments?format=csv`);
check(csvRes.headers()["content-type"]?.startsWith("text/csv") && new RegExp(`attachment; filename="review-e2e-${run}-comments\\.csv"`).test(csvRes.headers()["content-disposition"] ?? "") && (await csvRes.text()).includes("Can we cite a source"), "editor CSV download");
const anonCsv = await (await browser.newContext()).request.get(`${base}/api/courses/${course.id}/comments?format=csv`, { maxRedirects: 0 });
check([307, 401].includes(anonCsv.status()) && !(await anonCsv.text()).includes("Can we cite"), `CSV export needs a sign-in (${anonCsv.status()})`);

// Comments off (Rise's "Disable comments"): reviewers can read, not post.
await call("set_review_comments", { course_id: course.id, link_id: link.id, on: false });
check((await call("list_review_links", { course_id: course.id })).find((l) => l.id === link.id)?.comments_off === true, "set_review_comments off; list_review_links reports it");
await rev.reload();
await rev.getByText("Comments are turned off for this review.").waitFor();
check((await rev.locator("article", { hasText: "Can we cite a source" }).getByRole("button", { name: "Reply" }).count()) === 0, "with comments off the reviewer sees the thread but no Reply button");
const blocked = await rev.request.post(`${link.url.replace("/review/", "/api/review/")}/comments`, { data: { body: "sneaky" } });
check(blocked.status() === 400 && /turned off/.test((await blocked.json()).error), `posting with comments off is refused (${blocked.status()})`);
await axe(rev, "review room (comments off)", 'iframe[title="Course"]');
await call("set_review_comments", { course_id: course.id, link_id: link.id, on: true });
await rev.reload();
await rev.getByText("Select the comment pin on any block").waitFor();
check(true, "comments back on");

// Wrong password is refused.
const p2 = await (await browser.newContext()).newPage();
await p2.goto(locked.url);
await p2.fill("#r-name", "Mallory");
await p2.fill("#r-pass", "guess");
await p2.click("button:has-text('Start reviewing')");
check(await p2.getByRole("alert").filter({ hasText: "password" }).waitFor({ timeout: 5000 }).then(() => true, () => false), "password-protected link refuses a wrong password");
const forged = await p2.request.post(`${locked.url.replace("/review/", "/api/review/")}/comments`, { data: { body: "spam" } });
check(forged.status() === 401, `commenting without a reviewer session is refused (${forged.status()})`);

// The editor's comments panel.
await team.goto(`${base}/courses/${course.id}`);
await team.waitForSelector(".cf-theme");
await team.getByRole("button", { name: /Comments/ }).click();
await team.getByRole("radio", { name: "Resolved" }).click();
await team.locator('aside[aria-label="Comments"] article', { hasText: "Can we cite a source" }).waitFor();
check(true, "editor comments panel lists the resolved thread");
check(await team.getByRole("link", { name: "Export comments (CSV)" }).isVisible(), "editor comments panel has an Export comments link");
await axe(team, "editor comments panel", ".ed-canvas");

// PDF export.
const pdf = await team.request.get(`${base}/api/courses/${course.id}/export?format=pdf`);
const bytes = await pdf.body();
writeFileSync(`${out}/review-e2e.pdf`, bytes);
check(pdf.headers()["content-type"] === "application/pdf" && bytes.subarray(0, 5).toString() === "%PDF-", `PDF export: ${bytes.length} bytes`);

await call("delete_course", { course_id: course.id, confirm_title: title });
await mcp.close();
await team.goto(base + "/settings/connections"); await team.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => team.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await team.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
await browser.close();
console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exitCode = failures ? 1 : 0;
