// Review links and comments end to end, plus PDF export:
// reviewer (no account) comments on a block → Claude reads and resolves it over MCP → the reviewer
// sees the reply → the editor's comments panel shows the thread. Usage: node tests/review.e2e.mjs [outDir]
import AxeBuilder from "@axe-core/playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? ".";
let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };
const axe = async (page, label, exclude) => {
  let b = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
  if (exclude) b = b.exclude(exclude);
  const v = (await b.analyze()).violations;
  check(v.length === 0, `${label}: no axe violations${v.length ? ` (${v.map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(" ") + " " + (n.any[0]?.message ?? "")).join(" | ")}`).join("; ")})` : ""}`);
};

const browser = await chromium.launch();
const team = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await team.goto(base + "/login"); await team.fill("#email", "owner@courseforge.local"); await team.fill("#password", "dev-password-123"); await team.click("button:has-text('Sign in')"); await team.waitForURL(base + "/");
await team.goto(base + "/settings/connections"); await team.fill("#t-name", "Review e2e"); await team.click("button:has-text('Create token')");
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
  title: "Review e2e",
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
await axe(team, "editor comments panel", ".ed-canvas");

// PDF export.
const pdf = await team.request.get(`${base}/api/courses/${course.id}/export?format=pdf`);
const bytes = await pdf.body();
writeFileSync(`${out}/review-e2e.pdf`, bytes);
check(pdf.headers()["content-type"] === "application/pdf" && bytes.subarray(0, 5).toString() === "%PDF-", `PDF export: ${bytes.length} bytes`);

await call("delete_course", { course_id: course.id, confirm_title: "Review e2e" });
await mcp.close();
await browser.close();
console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exitCode = failures ? 1 : 0;
