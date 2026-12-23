// Live deck checkpoints (gap plan C3). A presenter presents a Training Deck from the studio; on a slide with
// a multiple-choice knowledge check they "Ask the room": a join code and QR code appear. Three phones join at
// /join (no account), answer, one changes their answer; the presenter's bars fill in. "Show the answer" marks
// it on screen and on every phone, and closes answering. Moving on closes the question; a multiple-answer
// check works the same way; closing the deck ends the session on every phone. Then the results on Analytics,
// refusals (bad code, bad answer, signed out), and axe on the phone pages and the overlay.
// Needs the studio (STUDIO_URL, default :3100) with its collaboration server and the player built into public/demo. Usage: node tests/deck-checkpoints.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
import { list, settled } from "./settled.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const TITLE = `Checkpoints e2e ${Date.now().toString(36)}`;
const TOKEN = TITLE;
const axe = async (p, include) => {
  return list(await settled(() => {
    const b = new AxeBuilder({ page: p }).withTags(TAGS);
    return (include ? b.include(include) : b).analyze();
  }));
};
const shot = async (p, name) => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/${name}.png` });
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn().catch(() => undefined); if (v) return v; await sleep(150); } return v; };

const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "checkpoints-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

const ch = (id, text, correct) => ({ id, text: `<p>${text}</p>`, ...(correct && { correct: true }) });
const course = await call("create_course", {
  title: TITLE,
  format: "deck",
  lessons: [
    {
      title: "Phishing",
      blocks: [
        { type: "text", variant: "heading-paragraph", content: { heading: "Spot the signs", body: "<p>Urgency, odd senders, links.</p>" } },
        { type: "knowledge-check", content: { kind: "single", question: "<p>What do you do with a suspicious email?</p>", choices: [ch("c-report", "Report it", true), ch("c-spam", "Mark it as spam"), ch("c-reply", "Reply and ask")] } },
        { type: "knowledge-check", content: { kind: "multiple", question: "<p>Which are red flags?</p>", choices: [ch("m-urgent", "Urgent tone", true), ch("m-sender", "Unknown sender", true), ch("m-logo", "A company logo")] } },
        { type: "knowledge-check", content: { kind: "fill-in", question: "<p>Type the team you report to.</p>", answers: ["Security"] } },
      ],
    },
  ],
});

const phones = [];
try {
  /* ------------------------------------------------------------ presenting */
  // Opened from the studio's tab, as Present does.
  const [present] = await Promise.all([
    ctx.waitForEvent("page"),
    page.evaluate((href) => { const a = Object.assign(document.createElement("a"), { href, target: "_blank" }); document.body.append(a); a.click(); a.remove(); }, `${base}/demo/index.html?src=/api/courses/${course.id}/export&present=${course.id}#/slide/1`),
  ]);
  present.on("pageerror", (e) => console.log("deck error:", String(e)));
  await present.locator(".cf-deck").waitFor({ timeout: 15000 });
  const ask = present.getByRole("button", { name: /Ask the room/ });
  // Step forward until the slide shows `text` (each slide settles before it's checked).
  const goTo = async (text) => {
    for (let i = 0; i < 12; i++) {
      if (await present.locator(".cf-slide").getByText(text).first().waitFor({ timeout: 1500 }).then(() => true, () => false)) return;
      const n = await present.locator(".cf-deck__count").textContent();
      await present.getByRole("button", { name: "Next slide" }).click();
      await until(async () => (await present.locator(".cf-deck__count").textContent()) !== n, 3000);
    }
  };
  await goTo("Spot the signs");
  check((await ask.count()) === 0, "no Ask the room on a slide without a knowledge check");
  await goTo("What do you do with a suspicious email?");
  await ask.waitFor();
  check(true, "a slide with a multiple-choice knowledge check offers Ask the room");
  await ask.click();
  const overlay = present.locator(".cf-checkpoint");
  await overlay.locator(".cf-checkpoint__code").waitFor();
  const code = (await overlay.locator(".cf-checkpoint__code").textContent()).trim();
  check(/^[A-HJ-NP-Z2-9]{6}$/.test(code), `the room gets a join code (${code})`);
  check(/\/join/.test(await overlay.locator(".cf-checkpoint__joinat").textContent()), "…and where to join");
  const qrOk = await until(() => overlay.locator(".cf-checkpoint__qr").evaluate((i) => i.complete && i.naturalWidth > 0));
  check(qrOk, "…and a QR code");
  const qr = await (await fetch(`${base}/api/join/${code}/qr`)).text();
  check(qr.startsWith("<svg") || qr.includes("<svg"), "the QR code is an SVG");
  check(/What do you do with a suspicious email/.test(await overlay.textContent()), "the overlay shows the question");
  const va = await axe(present, ".cf-checkpoint");
  check(va.length === 0, `axe: presenter overlay ${va.join(", ")}`);

  /* ------------------------------------------------------------ the audience */
  for (let i = 0; i < 3; i++) {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    phones.push(await c.newPage());
  }
  const [p1, p2, p3] = phones;
  await p1.goto(`${base}/join`);
  const ve = await axe(p1);
  check(ve.length === 0, `axe: join page ${ve.join(", ")}`);
  await p1.fill("#code", "zzzzzz"); await p1.getByRole("button", { name: "Join" }).click();
  await p1.getByRole("alert").filter({ hasText: "No live presentation" }).waitFor();
  check(true, "a wrong code says so");
  await p1.fill("#code", code.toLowerCase()); await p1.getByRole("button", { name: "Join" }).click();
  await p1.waitForURL(new RegExp(`/join/${code}$`));
  check(true, "the right code (any case) joins, signed out");
  await p2.goto(`${base}/join/${code}`); await p3.goto(`${base}/join/${code}`);
  for (const p of phones) await p.getByRole("heading", { name: /suspicious email/ }).waitFor();
  check(true, "every phone shows the open question");
  const vo = await axe(p1);
  check(vo.length === 0, `axe: phone, question open ${vo.join(", ")}`);
  const answer = async (p, text) => { await p.getByLabel(text).check(); await p.getByRole("button", { name: /Send answer|Change my answer/ }).click(); await p.getByRole("status").filter({ hasText: "Sent." }).waitFor(); };
  await answer(p1, "Report it");
  await answer(p2, "Report it");
  await answer(p3, "Mark it as spam");
  const pct = async (label) => (await overlay.locator(".cf-checkpoint__bar", { hasText: label }).locator(".cf-checkpoint__pct").textContent()).trim();
  const three = await until(async () => (await overlay.locator(".cf-checkpoint__count").textContent()).includes("3") && (await pct("Report it")) === "67%");
  check(three, `the presenter's bars fill in live (${await overlay.locator(".cf-checkpoint__count").textContent()}, Report it ${await pct("Report it")}, spam ${await pct("Mark it as spam")})`);
  await shot(present, "cp-presenter-live"); await shot(p3, "cp-phone-open");
  await answer(p3, "Report it");
  check(await until(async () => (await pct("Report it")) === "100%"), "a phone can change its answer (now 100%)");
  await p3.reload();
  await p3.getByRole("heading", { name: /suspicious email/ }).waitFor();
  check(await p3.getByLabel("Report it").isChecked(), "a reloaded phone remembers its answer");
  check((await overlay.locator(".cf-checkpoint__bar[data-correct]").count()) === 0, "the answer stays hidden until shown");

  await overlay.getByRole("button", { name: "Show the answer" }).click();
  await overlay.locator('.cf-checkpoint__bar[data-correct]', { hasText: "Report it" }).waitFor();
  check(true, "Show the answer marks it on the presenter's screen");
  await p2.getByRole("list", { name: "How the room answered" }).waitFor();
  check((await p2.getByLabel("Correct answer").count()) === 1 && /your answer/.test(await p2.locator("li", { hasText: "Report it" }).textContent()), "…and on every phone, with their own answer");
  await shot(present, "cp-presenter-revealed"); await shot(p2, "cp-phone-revealed");
  const vr = await axe(p2);
  check(vr.length === 0, `axe: phone, answer shown ${vr.join(", ")}`);
  const voter = await p1.evaluate(() => localStorage.getItem("cf-voter"));
  const late = await fetch(`${base}/api/join/${code}/answer`, { method: "POST", body: JSON.stringify({ voter, blockId: "x", choiceIds: ["c-spam"] }) });
  check(late.status === 409, `answers stop once it's shown (${late.status})`);
  check((await fetch(`${base}/api/join/${code}/answer`, { method: "POST", body: JSON.stringify({ voter: "nope", blockId: "x", choiceIds: [] }) })).status === 400, "a malformed answer is refused (400)");
  const anon = (await fetch(`${base}/api/courses/${course.id}/presentations/x/checkpoint`, { method: "POST", body: "{}", redirect: "manual" })).status;
  check(anon === 401 || anon === 307, `signed out, nobody can open a checkpoint (${anon})`);

  // Moving on closes it for the room; the next check works the same way, with several answers.
  await present.getByRole("button", { name: "Next slide" }).click();
  await p1.getByRole("heading", { name: "You’re in" }).waitFor();
  check(await overlay.count() === 0, "moving to the next slide closes the question (phones wait again)");
  await ask.click();
  await p1.getByRole("heading", { name: /red flags/ }).waitFor();
  await shot(p1, "cp-phone-multi");
  check((await p1.getByRole("checkbox").count()) === 3, "a multiple-answer check shows checkboxes");
  await p1.getByLabel("Urgent tone").check(); await p1.getByLabel("Unknown sender").check();
  await p1.getByRole("button", { name: "Send answer" }).click();
  await p1.getByRole("status").filter({ hasText: "Sent." }).waitFor();
  check(await until(async () => (await overlay.locator(".cf-checkpoint__count").textContent()).includes("1")), "several choices count as one answer");
  await present.getByRole("button", { name: "Next slide" }).click();
  await sleep(300);
  check((await ask.count()) === 0, "a fill-in check isn't offered to the room");

  /* ------------------------------------------------------------ the end */
  // (Playwright's WebKit leaves a tab open here unless something in it listens for beforeunload.)
  await present.evaluate(() => addEventListener("beforeunload", () => {}));
  await present.close({ runBeforeUnload: true });
  check(await until(async () => present.isClosed()), "the deck's tab closed");
  await p1.getByRole("heading", { name: "This session has ended" }).waitFor({ timeout: 10000 });
  check(true, "closing the deck ends the session on every phone");
  check((await fetch(`${base}/api/join/${code}/answer`, { method: "POST", body: JSON.stringify({ voter, blockId: "x", choiceIds: ["a"] }) })).status === 404, "…and the code stops taking answers");

  await page.goto(`${base}/analytics`);
  const row = page.locator("tr", { hasText: TITLE }).first();
  await row.getByRole("link", { name: /live question/ }).click();
  await page.getByRole("heading", { name: /What do you do with a suspicious email/ }).waitFor();
  const body = await page.locator("main").textContent();
  check(/3 answers/.test(body) && /100% right/.test(body) && /Which are red flags/.test(body), "Analytics keeps each live question's results with the presentation");
  const vp = await axe(page);
  check(vp.length === 0, `axe: presentation results ${vp.join(", ")}`);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/checkpoint-results.png`, fullPage: true });
} finally {
  for (const p of phones) await p.context().close().catch(() => {});
  await call("delete_course", { course_id: course.id, confirm_title: TITLE }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
  await browser.close();
}
