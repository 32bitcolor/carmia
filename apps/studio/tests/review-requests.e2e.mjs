// Review requests (Review 360's "Request review") end to end: invite by email with a message and due date →
// the reviewer opens their own invite → comments → says they're done (the team hears) → the day-before
// reminder and the overdue notice → withdraw an invite. Over MCP too.
// Needs tests/mock-notify.mjs (:4625 SMTP, :4626 inspect) and the studio started with
//   SMTP_URL=smtp://127.0.0.1:4625 MAIL_FROM="Carmia <cf@example.test>" SCHEDULER_TICK_MS=5000
// Against a hosted server (STUDIO_URL not localhost) there's no mock mail and no database: invite links come from
// list_review_requests, the "finished" notice is read on the Notifications page, and the reminder and overdue
// checks (they move the due date in the database) are skipped.
// Usage: node tests/review-requests.e2e.mjs [outDir]
import AxeBuilder from "@axe-core/playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import pg from "pg";
import { mkdirSync } from "node:fs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const MOCK = "http://127.0.0.1:4626";
const out = process.argv[2] ?? "."; mkdirSync(out, { recursive: true });
const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(base);
const db = local ? new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" }) : null;
await db?.connect();
let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };
const axe = async (page, label, include) => {
  let b = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
  if (include) b = b.include(include);
  const v = (await b.analyze()).violations;
  check(v.length === 0, `${label}: no axe violations${v.length ? ` (${v.map((x) => `${x.id}: ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; ")})` : ""}`);
};
const mails = async () => (await (await fetch(`${MOCK}/__received`)).json()).mail;
// Quoted-printable bodies (UTF-8): join soft breaks, then turn =XX runs back into bytes.
const decodeQp = (raw) => raw.replace(/=\r?\n/g, "").replace(/(?:=[0-9A-F]{2})+/g, (run) => Buffer.from(run.split("=").slice(1).map((h) => parseInt(h, 16))).toString("utf8"));
const waitFor = async (fn, ms = 20_000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 500)); } return null; };

if (local) await fetch(`${MOCK}/__reset`, { method: "POST" });
const browser = await browserType.launch();
const team = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await team.emulateMedia({ reducedMotion: "reduce" });
await team.goto(base + "/login"); await team.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await team.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await team.click("button:has-text('Sign in')"); await team.waitForURL(base + "/");
await team.goto(base + "/settings/connections"); // Unique names: the test server is shared.
const run = Date.now(); const tokenName = `Requests e2e ${run}`; const title = `Requests e2e ${run}`;
await team.fill("#t-name", tokenName); await team.click("button:has-text('Create token')");
const token = await team.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "requests-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

const course = await call("create_course", { title, lessons: [{ title: "Welcome", blocks: [{ type: "text", variant: "heading-paragraph", content: { heading: "Hello", body: "<p>First draft.</p>" } }] }] });
const link = await call("create_review_link", { course_id: course.id, title: "SME review" });

// The team asks two people from the Share dialog.
await team.goto(`${base}/courses/${course.id}?share=1`);
const dialog = team.getByRole("dialog");
await dialog.getByRole("button", { name: "Request review" }).click();
const emails = dialog.getByLabel("Reviewers’ emails");
await emails.fill("sam@example.test, not-an-email");
await dialog.getByRole("button", { name: "Send requests" }).click();
check(await dialog.getByRole("alert").filter({ hasText: "isn't an email address: not-an-email" }).waitFor({ timeout: 8000 }).then(() => true, () => false), "a bad address is refused with its name");
const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
await emails.fill("sam@example.test\nana@example.test");
await dialog.getByLabel(/^Message/).fill("Please check the facts in lesson 1.");
await dialog.getByLabel(/^Due date/).fill(tomorrow);
await dialog.getByRole("button", { name: "Send requests" }).click();
// A hosted server may not send email; then the dialog says to copy the invite links instead.
const sent = await dialog.getByRole("status").filter({ hasText: local ? /^Emailed 2 people\./ : /^(Emailed 2 people|Invited 2)\./ }).waitFor().then(() => dialog.getByRole("status").innerText());
const mailOn = /^Emailed/.test(sent);
check(true, mailOn ? "two requests emailed" : "two requests made (this server can't send email)");
await dialog.getByRole("list", { name: "People asked to review" }).getByText("ana@example.test").waitFor();
check((await dialog.getByRole("list", { name: "People asked to review" }).getByText("Invited").count()) === 2, "both show as Invited");
await axe(team, "share dialog with request review", '[role="dialog"]');
await dialog.screenshot({ path: `${out}/request-review.png` });

let invite;
if (local) {
  const toSam = await waitFor(async () => (await mails()).find((m) => m.to.includes("sam@example.test")));
  const raw = decodeQp(toSam?.raw ?? "");
  check(raw.includes(`would like your feedback on “${title}”`) && raw.includes("Please check the facts in lesson 1.") && /Please review it by/.test(raw), "invite email: subject, message and due date");
  invite = /(https?:\/\/[^\s"<>]+\/review\/[^\s"<>?]+\?invite=[A-Za-z0-9_-]+)/.exec(raw)?.[1];
  check(!!invite, "invite email carries the person's own invite link");
} else {
  console.log("- invite email checks skipped: no mock mail server on a hosted server; the invite link comes from list_review_requests");
  invite = (await call("list_review_requests", { course_id: course.id, link_id: link.id })).find((r) => r.email === "sam@example.test")?.url;
  check(/\?invite=[A-Za-z0-9_-]+$/.test(invite ?? ""), "list_review_requests gives Sam's own invite link");
}

// Sam opens the invite: the message and due date are shown, the email is filled in.
const rctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
const rev = await rctx.newPage();
await rev.emulateMedia({ reducedMotion: "reduce" });
await rev.goto(invite);
await rev.getByText("Please check the facts in lesson 1.").waitFor();
check(await rev.getByText(/Please review it by/).isVisible(), "gate shows the due date");
check((await rev.locator("#r-email").inputValue()) === "sam@example.test", "gate fills in the invited email");
await axe(rev, "review gate (invite)");
await rev.fill("#r-name", "Sam Expert");
await rev.click("button:has-text('Start reviewing')");
const player = rev.frameLocator('iframe[title="Course"]');
await player.getByRole("button", { name: /Start course/ }).click();
const block = player.locator("[data-cf-block='text']").first();
await block.hover();
await block.getByRole("button", { name: "Comment on this block" }).click();
await rev.locator("#r-draft:focus").waitFor(); // the pin puts the keyboard in the box, in every browser
await rev.fill("#r-draft", "The second sentence needs a source.");
await rev.click("button:has-text('Post comment')");
await rev.locator("article", { hasText: "needs a source" }).waitFor();
let reqs = await call("list_review_requests", { course_id: course.id, link_id: link.id });
const sam = reqs.find((r) => r.email === "sam@example.test");
check(sam?.status === "opened" && sam.comments === 1 && sam.emailed === mailOn, `list_review_requests: Sam is reviewing with 1 comment (${JSON.stringify(sam && { status: sam.status, comments: sam.comments })})`);
await axe(rev, "review room (invited)", 'iframe[title="Course"]');

// Sam is done: the team hears.
await rev.getByRole("button", { name: "Review complete" }).click();
await rev.getByRole("button", { name: "Reopen" }).waitFor();
reqs = await call("list_review_requests", { course_id: course.id, link_id: link.id });
check(reqs.find((r) => r.email === "sam@example.test")?.status === "done", "Sam's request is done");
const doneNote = local
  ? await waitFor(async () => (await db.query(`select n.title from "Notification" n join "User" u on u.id = n."userId" where u.email = 'owner@courseforge.local' and n.kind = 'review-progress' and n.title like $1`, [`%finished reviewing “${title}”%`])).rows[0])
  : await waitFor(async () => {
      // The signed-in account owns the course, so the notice is theirs (the page only lists; it marks nothing read).
      await team.goto(`${base}/notifications`);
      const t = await team.locator("main li p.font-semibold", { hasText: `finished reviewing “${title}”` }).first().textContent({ timeout: 1000 }).catch(() => null);
      return t && { title: t.replace(" (unread)", "") };
    });
check(!!doneNote, `the owner is told: ${doneNote?.title}`);
const forged = await (await browser.newContext()).request.post(`${link.url.replace("/review/", "/api/review/")}/done`, { data: { done: true } });
check(forged.status() === 403, `a review can't be marked done without a reviewer session (${forged.status()})`);

// Reminder the day before the due date, then the overdue notice (the scheduler ticks every 5 s here).
if (!local) console.log("- reminder and overdue checks skipped: they move the due date in the database, which a hosted server doesn't expose");
else {
await db.query(`update "ReviewRequest" set "dueAt" = now() + interval '2 hours' where email = 'ana@example.test' and "reviewLinkId" = $1`, [link.id]);
const reminder = await waitFor(async () => (await mails()).find((m) => m.to.includes("ana@example.test") && /Reminder: your review of/.test(decodeQp(m.raw))));
check(!!reminder, "Ana gets a reminder before the due date");
check(!(await mails()).some((m) => m.to.includes("sam@example.test") && /Reminder/.test(decodeQp(m.raw))), "Sam, who is done, gets no reminder");
await db.query(`update "ReviewRequest" set "dueAt" = now() - interval '1 minute' where email = 'ana@example.test' and "reviewLinkId" = $1`, [link.id]);
const late = await waitFor(async () => (await db.query(`select n.body from "Notification" n join "User" u on u.id = n."userId" where u.email = 'owner@courseforge.local' and n.title = $1`, [`The review of “${title}” is past its due date`])).rows[0]);
check(late?.body?.includes("ana@example.test") && !late.body.includes("sam@"), `overdue notice names who hasn't finished: ${late?.body}`);
reqs = await call("list_review_requests", { course_id: course.id, link_id: link.id });
check(reqs.find((r) => r.email === "ana@example.test")?.status === "overdue", "Ana shows as overdue");
}

// MCP request + withdraw in the dialog.
const viaMcp = await call("request_review", { course_id: course.id, link_id: link.id, emails: ["lee@example.test"], due_date: tomorrow });
check(viaMcp.invites.length === 1 && viaMcp.invites[0].emailed === mailOn && viaMcp.email_configured === mailOn && /\?invite=/.test(viaMcp.invites[0].url), mailOn ? "request_review over MCP emails an invite" : "request_review over MCP makes an invite (no email on this server)");
if (local) await team.reload();
else await team.goto(`${base}/courses/${course.id}?share=1`);
await dialog.getByRole("button", { name: "Request review" }).click();
await dialog.getByRole("button", { name: "Withdraw ana@example.test’s invite" }).click();
await dialog.getByRole("list", { name: "People asked to review" }).getByText("ana@example.test").waitFor({ state: "detached" });
check((await call("list_review_requests", { course_id: course.id, link_id: link.id })).map((r) => r.email).sort().join() === "lee@example.test,sam@example.test", "withdrawn invite is gone");

await call("delete_course", { course_id: course.id, confirm_title: title });
await mcp.close();
await team.goto(base + "/settings/connections"); await team.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => team.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await team.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
await browser.close();
await db?.end();
console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exitCode = failures ? 1 : 0;
