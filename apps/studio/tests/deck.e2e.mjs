// Training Deck (Tier 3): an agent creates a deck over MCP with speaker notes and a joined slide; the checks
// flag a wordy slide and a Continue block; the editor labels slides, edits notes and offers Present; the
// preview's presenter window gets the course from the preview and shows the notes; the PDF has one 16:9 page
// per slide; Present reports a live session to Analytics → Presented live; a New course from the Training Deck template; and a PowerPoint imported as a deck.
// Needs the studio (STUDIO_URL, default :3100) with its collaboration server and renderer, and the player built (pnpm --filter @carmia/player build && pnpm --filter @carmia/studio assets).
// Locally it reads and back-dates the presentation row in the database; against a hosted studio (no database access) it
// checks the same things through the deck's requests and Analytics, waiting out the minute a session needs to be listed.
// Usage: node tests/deck.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType, cutOff } from "./browser.mjs";
import pg from "pg";
import { makePptx } from "../../../packages/import/src/fixtures/build.ts";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(base);
const run = Date.now().toString(36);
const TOKEN = `Deck e2e ${run}`;
const TEMPLATE_TITLE = `Deck e2e template ${run}`;

const browser = await browserType.launch();
const db = local ? new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" }) : null;
await db?.connect();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await ctx.newPage();
// (Firefox reports a request cut short by leaving the page as an error in it.)
page.on("pageerror", (e) => !cutOff(e) && console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "deck-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
const cleanup = [];

const TITLE = `Deck e2e: five-minute stand-ups ${run}`;
const long = Array.from({ length: 30 }, () => "Stand-ups drift when people report to the manager.").join(" ");
try {
  /* ------------------------------------------------------------ MCP */
  const course = await call("create_course", {
    title: TITLE,
    format: "deck",
    lessons: [
      {
        title: "Why",
        blocks: [
          { type: "statement", variant: "bold", content: { text: "<p>Five minutes keeps the team pointed the same way.</p>" }, notes: "Open with a question.\n\nThen make the point." },
          { type: "text", variant: "heading", content: { heading: "Three questions" }, style: { joinNext: true } },
          { type: "list", variant: "numbered", content: { items: [{ text: "<p>Done?</p>" }, { text: "<p>Next?</p>" }, { text: "<p>Blocked?</p>" }] }, notes: "Stress the third." },
          { type: "continue", content: { label: "Continue" } },
          { type: "text", variant: "heading-paragraph", content: { heading: "When it goes wrong", body: `<p>${long}</p>` } },
        ],
      },
    ],
  });
  cleanup.push(course.id);
  check(course.format === "deck", `create_course makes a deck (${course.format})`);
  const blocks = course.lessons[0].blocks;
  check(blocks[0].notes === "Open with a question.\n\nThen make the point." && blocks[1].same_slide_as_next === true, "notes and same-slide come back in the outline");
  await call("update_block", { course_id: course.id, block_id: blocks[2].id, notes: null });
  const got = await call("get_course", { course_id: course.id });
  const raw = JSON.stringify(got);
  check(!raw.includes("Stress the third"), "update_block notes: null removes the notes");
  await call("update_block", { course_id: course.id, block_id: blocks[2].id, notes: "Stress the third question." });
  const v = await call("validate_course", { course_id: course.id });
  const codes = JSON.stringify(v);
  check(codes.includes("deck-slide-long") && codes.includes("deck-continue"), "validate_course flags the wordy slide and the Continue block");

  /* ------------------------------------------------------------ editor */
  await page.goto(`${base}/courses/${course.id}`);
  // Decks open in the slide editor (tests/deck-editor.e2e.mjs); the stacked view labels each block's slide.
  const stacked = page.getByRole("group", { name: "Deck view" }).getByRole("button", { name: "Stacked" });
  await Promise.race([stacked.waitFor(), page.locator(".ed-slide-label").first().waitFor()]);
  if (await stacked.count()) await stacked.click();
  await page.locator(".ed-slide-label").first().waitFor();
  const labels = await page.locator(".ed-slide-label").allTextContents();
  check(JSON.stringify(labels) === JSON.stringify(["Slide 2 · notes", "Slide 3", "Not shown in a Training Deck", "Slide 4"]), `the editor labels each slide (${labels.join(" | ")})`);
  const present = page.getByRole("link", { name: /Present/ });
  check((await present.getAttribute("href"))?.endsWith(`/demo/index.html?src=/api/courses/${course.id}/export&present=${course.id}#/slide/1`), "Present opens the deck in a new tab, reporting the session");
  await page.locator(`[data-block-id="${blocks[4].id}"]`).click();
  const notesBox = page.getByLabel("Speaker notes");
  await notesBox.waitFor();
  await notesBox.fill("Ask the room what goes wrong for them.");
  await sleep(1200);
  const after = await call("get_course", { course_id: course.id });
  check(JSON.stringify(after).includes("Ask the room what goes wrong for them."), "speaker notes typed in the editor are saved");
  await page.getByRole("button", { name: "Design" }).click();
  check(await page.getByRole("radio", { name: "Training Deck" }).getAttribute("aria-checked") === "true" || (await page.getByRole("button", { name: "Training Deck", pressed: true }).count()) === 1, "Design shows the Training Deck format");
  check(await page.getByText("Show a title slide").count() === 1, "Design has the title-slide settings");
  const axe = (await new AxeBuilder({ page }).withTags(TAGS).include('aside[aria-label="Design"]').analyze()).violations.map((x) => x.id);
  check(axe.length === 0, `axe: Design panel ${axe.join(", ")}`);
  await page.getByRole("button", { name: "Close design" }).click();

  /* ------------------------------------------------------------ preview + presenter */
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const frame = page.frameLocator('iframe[title="Learner preview"]');
  await frame.locator(".cf-deck").waitFor();
  check(true, "the preview shows the deck");
  const [presenter] = await Promise.all([ctx.waitForEvent("page"), frame.getByRole("button", { name: "Presenter view" }).click()]);
  await presenter.locator(".cf-presenter").waitFor({ timeout: 15000 });
  // The preview opened on the lesson's first slide (2: the title slide is 1).
  await presenter.getByText("Open with a question.").waitFor();
  await frame.getByRole("button", { name: "Next slide" }).click();
  await presenter.getByText("Stress the third question.").waitFor();
  await presenter.getByRole("button", { name: "Next slide" }).click();
  await frame.getByRole("heading", { name: "When it goes wrong" }).waitFor();
  check(true, "the preview's presenter window gets the course from the preview and follows it");
  await presenter.close();
  await page.getByRole("button", { name: "Close preview" }).click();

  /* ------------------------------------------------------------ the deck in its own tab + PDF */
  // Every presentation the decks start (POST …/presentations), to tell a reporting deck from a quiet one.
  const started = [];
  ctx.on("request", (r) => r.method() === "POST" && r.url().endsWith(`/api/courses/${course.id}/presentations`) && started.push(r.url()));
  const tab = await ctx.newPage();
  await tab.goto(`${base}/demo/index.html?src=/api/courses/${course.id}/export#/slide/1`);
  await tab.locator(".cf-deck").waitFor();
  check((await tab.locator(".cf-deck__count").textContent()) === "1 / 4", `Present: 4 slides (title, statement, joined heading + list, long text; Continue not shown) (${await tab.locator(".cf-deck__count").textContent()})`);
  await tab.close();

  /* ------------------------------------------------------------ Presented live (Analytics) */
  const before = db ? Number((await db.query(`select count(*) from "DeckPresentation" where "courseId" = $1`, [course.id])).rows[0].count) : started.length;
  check(before === 0, "a deck opened without ?present (an export or share link) reports nothing");
  const show = await ctx.newPage();
  const startedAt = Date.now();
  const made = show.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith(`/api/courses/${course.id}/presentations`));
  // What the deck reports as slides change (checked here when there's no database to read).
  const reports = [];
  show.on("request", (r) => r.method() === "POST" && /\/presentations\/[^/]+$/.test(r.url()) && reports.push(r.postDataJSON()));
  await show.goto(`${base}/demo/index.html?src=/api/courses/${course.id}/export&present=${course.id}#/slide/1`);
  await show.locator(".cf-deck").waitFor();
  const pid = (await (await made).json()).id;
  await show.keyboard.press("ArrowRight");
  await show.keyboard.press("ArrowRight");
  await sleep(1500);
  const row = async () => (await db.query(`select id, seen, slides, "presenterView" from "DeckPresentation" where "courseId" = $1`, [course.id])).rows;
  if (db) {
    const r1 = await row();
    check(r1.length === 1 && r1[0].id === pid && r1[0].slides === 4 && r1[0].seen.join() === "1,2,3", `Present records the slides shown (${JSON.stringify(r1)})`);
  } else {
    const seen = [...new Set(reports.map((r) => r?.slide))].sort().join();
    check(!!pid && started.length === 1 && seen === "1,2,3" && reports.every((r) => r?.slides === 4), `Present reports the slides shown (${seen} of ${reports[0]?.slides}); Analytics checks what was stored`);
  }
  await show.close();
  const other = await page.request.post(`${base}/api/courses/${course.id}/presentations/${pid}`, { data: { slide: 9, slides: 4 } });
  check(other.status() === 400, "a slide past the end is refused");
  const rival = await browser.newContext();
  const anon = await rival.request.post(`${base}/api/courses/${course.id}/presentations/${pid}`, { data: { slide: 4, slides: 4 }, maxRedirects: 0 });
  check([401, 307].includes(anon.status()) && (!db || (await row())[0].seen.join() === "1,2,3"), `signed out, a session can't be updated (${anon.status()})`);
  await rival.close();
  // A session shorter than a minute was a quick check. Locally, back-date this one so it counts; hosted, keep it
  // going past half a minute (it's listed in whole minutes, rounded) with the report a deck sends on a slide change.
  if (db) await db.query(`update "DeckPresentation" set "startedAt" = now() - interval '12 minutes' where id = $1`, [pid]);
  else {
    await sleep(Math.max(0, startedAt + 40_000 - Date.now()));
    const again = await page.request.post(`${base}/api/courses/${course.id}/presentations/${pid}`, { data: { slide: 3, slides: 4 } });
    check(again.status() === 204, `the presenting deck's report is accepted (${again.status()})`);
  }
  const minutes = db ? "12 min" : "1 min";
  await page.goto(base + "/analytics");
  const live = page.locator("section", { has: page.getByRole("heading", { name: "Presented live" }) });
  const tr = live.getByRole("row", { name: new RegExp(TITLE) });
  check((await tr.count()) === 1 && (await tr.textContent()).includes(minutes) && /3 of 4/.test(await tr.textContent()), `Analytics → Presented live lists the session (${await tr.textContent().catch(() => "none")})`);
  { const v = (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((x) => x.id); check(v.length === 0, `axe: Analytics ${v.join(", ")}`); }
  const pdf = await page.request.get(`${base}/api/courses/${course.id}/export?format=pdf`, { timeout: 120000 });
  const buf = await pdf.body();
  const pages = (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  const box = buf.toString("latin1").match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/);
  check(pdf.ok() && pages === 4, `the PDF has one page per slide (${pdf.status()}, ${pages} pages)`);
  check(box && Math.abs(Number(box[1]) / Number(box[2]) - 16 / 9) < 0.01, `PDF pages are 16:9 (${box?.[1]}×${box?.[2]})`);

  /* ------------------------------------------------------------ New course from the template */
  await page.goto(base + "/");
  await page.getByRole("button", { name: "New course" }).click();
  await page.locator("#title").fill(TEMPLATE_TITLE);
  await page.getByText("Training Deck", { exact: true }).click();
  await Promise.all([page.waitForURL(/\/courses\/[^/]+$/), page.getByRole("button", { name: /^Create/ }).click()]);
  const tid = page.url().split("/").pop();
  cleanup.push(tid);
  const t = await call("get_course", { course_id: tid });
  check(t.format === "deck" && JSON.stringify(t).includes("presenter view"), "the Training Deck template makes a deck with example notes");
  await page.goto(`${base}/?type=deck&q=${run}`);
  check(await page.getByText(TEMPLATE_TITLE).count() >= 1 && await page.getByText(TITLE).count() >= 1, "the library's Training Decks filter lists decks");
  await page.goto(`${base}/?type=course&q=${run}`);
  check(await page.getByText(TEMPLATE_TITLE).count() === 0, "…and Courses leaves them out");

  /* ------------------------------------------------------------ PowerPoint as a deck */
  const pptx = makePptx([{ layout: "title", title: "Quarterly kickoff", subtitle: "Plans for Q1" }, { title: "Goals", bullets: ["Ship", "Learn"], notes: "Keep it short." }, { title: "Next", text: "Questions?" }]);
  const res = await page.request.post(`${base}/api/import?name=kickoff.pptx&deck=1`, { headers: { "content-type": "application/octet-stream" }, data: Buffer.from(pptx) });
  const imp = await res.json();
  if (imp.courseId) cleanup.push(imp.courseId);
  const k = imp.courseId && (await call("get_course", { course_id: imp.courseId }));
  check(res.ok() && k?.format === "deck" && k.title === "Quarterly kickoff" && JSON.stringify(k).includes("Keep it short."), `a PowerPoint imports as a deck with its notes (${res.status()})`);
} finally {
  for (const id of cleanup) {
    const c = await call("get_course", { course_id: id }).catch(() => null);
    if (c) await call("delete_course", { course_id: id, confirm_title: c.title }).catch((e) => console.log("cleanup:", e.message));
  }
  await mcp.close();
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
  await browser.close();
  await db?.end();
}
