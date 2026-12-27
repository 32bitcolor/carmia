// File review (Review 360's uploaded-file review): share a video, PDF or image on its own and collect
// comments anchored to a moment, a page or a pin. The team shares a video from In review; a reviewer
// (no account) comments at a moment; the team replies and resolves; a new version keeps earlier comments
// tagged; a PDF renders with pdf.js and takes page pins; an image takes pins; upload checks (magic bytes,
// kind, a new version must be the same kind); comments off, password and link off; the file route needs a
// reviewer session and serves byte ranges; files over 95 MB go up in resumable chunks (API and dialog); CSV export neutralizes formulas; axe on every screen; delete.
// MCP: share from a URL (the repo's own public sample files on GitHub), comment with anchors, read them back,
// resolve, a new version, settings, refusing private addresses, delete.
// Needs studio :3100 and internet. Usage: node tests/file-review.e2e.mjs <dir with clip.mp4 clip2.mp4 doc.pdf mock.png fake.pdf>
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const dir = process.argv[2];
if (!dir) throw new Error("usage: node tests/file-review.e2e.mjs <fixtures dir>");
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const axe = async (p) => (await new AxeBuilder({ page: p }).withTags(TAGS).analyze()).violations.map((v) => `${v.id} (${v.nodes.length}: ${v.nodes.map((n) => n.target.join(" ") + " " + (n.any[0]?.message ?? "")).join(" | ").slice(0, 400)})`);

const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("studio page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");

const created = [];
// Unique titles: the test server is shared, so lists and notifications may hold other runs' reviews.
const run = Date.now();
const VIDEO = `Promo cut ${run}`, HANDOUT = `Handout ${run}`, LONG = `Long cut ${run}`, tokenName = `File review e2e ${run}`;
let tokenMade = false;
const api = (path, init) => page.request.fetch(base + path, init);
const uploadVia = async (path, file, type) => api(path, { method: "POST", headers: { "content-type": type }, data: await readFile(join(dir, file)) });
const reviewer = async (url, name = "Rita Reviewer", password) => {
  const c = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  const p = await c.newPage();
  p.on("pageerror", (e) => console.log("reviewer page error:", String(e)));
  await p.goto(url);
  await p.fill("#r-name", name);
  if (password) await p.fill("#r-pass", password);
  await p.click("button:has-text('Start reviewing')");
  await p.locator("#fr-draft, [role=alert]").first().waitFor();
  await sleep(400); // the page settles after the refresh that follows sign-in
  return { c, p };
};
/** Wait for the request a click sends (on a hosted server, the next step can otherwise outrun it). */
const sent = (p, method, re, click) => Promise.all([p.waitForResponse((r) => r.request().method() === method && re.test(new URL(r.url()).pathname)), click()]);
const comment = async (p, body) => {
  await p.fill("#fr-draft", body);
  await sent(p, "POST", /\/comments$/, () => p.click("button:has-text('Post comment')"));
  await p.getByText(body).first().waitFor();
};

try {
  /* ------------------------------------------------------- share a video */
  await page.goto(base + "/review");
  await page.click("button:has-text('Review a file')");
  await page.locator("[role=dialog]").waitFor();
  await sleep(600); // let the dialog finish fading in before checking contrast
  { const v = await axe(page); check(v.length === 0, `axe: share dialog ${v.join(", ")}`); }
  await page.setInputFiles("#fr-file", join(dir, "clip.mp4"));
  await page.fill("#fr-title", VIDEO);
  await page.click("button:has-text('Share for review')");
  await page.waitForURL(/\/review\/files\/[^/]+$/);
  const videoId = page.url().split("/").pop();
  created.push(videoId);
  const video = await (await api(`/api/file-reviews/${videoId}`)).json();
  check(video.kind === "video" && video.version === 1 && video.url.includes("/review/file/"), "In review → Review a file creates a video review with a link");
  await page.locator("video").waitFor();
  { const v = await axe(page); check(v.length === 0, `axe: studio file review ${v.join(", ")}`); }

  // The file is only served through the review.
  const anon = await fetch(video.url.replace("/review/file/", "/api/file-review/") + "/file");
  check(anon.status === 401, `the file needs a reviewer session (${anon.status})`);
  const ranged = await api(`/api/file-reviews/${videoId}/file?v=1`, { headers: { range: "bytes=0-99" } });
  check(ranged.status() === 206 && ranged.headers()["content-range"]?.startsWith("bytes 0-99/"), "byte ranges for video seeking");
  check(ranged.headers()["content-security-policy"]?.startsWith("sandbox"), "served sandboxed");

  /* -------------------------------------------------- a reviewer comments */
  const r1 = await reviewer(video.url);
  { const v = await axe(r1.p); check(v.length === 0, `axe: reviewer room ${v.join(", ")}`); }
  await r1.p.locator("video").evaluate((v) => new Promise((ok) => { v.currentTime = 4.2; v.addEventListener("seeked", ok, { once: true }); }));
  await r1.p.focus("#fr-draft");
  check((await r1.p.textContent("[data-testid=anchor]"))?.includes("At 0:04"), "focusing the box anchors the comment at the current time");
  await comment(r1.p, "The logo flashes too fast here.");
  await r1.p.locator('[aria-label^="Comment at 0:04"]').waitFor();
  check(true, "the comment shows on the timeline");
  await r1.p.fill("#fr-draft", "General: lovely pacing overall.");
  await r1.p.focus("#fr-draft");
  await r1.p.click('[aria-label="Make it a general comment"]');
  await sent(r1.p, "POST", /\/comments$/, () => r1.p.click("button:has-text('Post comment')"));
  await r1.p.getByText("General: lovely pacing overall.").waitFor();
  const list1 = (await (await api(`/api/file-reviews/${videoId}/comments`)).json()).comments;
  check(list1.length === 2 && list1[0].timecode === 4.2 && list1[1].timecode == null, `anchors stored (${list1.map((c) => c.timecode).join(", ")})`);

  // The owner is told.
  const notes = await (await api("/notifications")).text();
  check(notes.includes(`Rita Reviewer commented on “${VIDEO}”`), "the owner gets a notification");

  /* ---------------------------------------------- the team replies, resolves */
  await page.reload();
  await page.getByText("The logo flashes too fast here.").waitFor();
  const thread = page.locator("article", { hasText: "The logo flashes too fast here." });
  await thread.getByRole("button", { name: "Reply" }).click();
  await thread.locator("textarea").fill("Slowed it down in v2.");
  await sent(page, "POST", /\/comments$/, () => thread.getByRole("button", { name: "Reply", exact: true }).last().click());
  await page.getByText("Slowed it down in v2.").waitFor();
  await sent(page, "PATCH", /\/comments\/[^/]+$/, () => thread.getByRole("button", { name: "Resolve" }).click());
  let st;
  for (let i = 0; i < 40 && st !== "RESOLVED"; i++) (await sleep(250), (st = (await (await api(`/api/file-reviews/${videoId}/comments`)).json()).comments[0].status));
  check(st === "RESOLVED", "the team resolves a thread");
  await page.getByText("The logo flashes too fast here.").waitFor({ state: "hidden" }).catch(() => {});
  check(!(await page.getByText("The logo flashes too fast here.").isVisible()), "resolved threads hide under Open");
  await page.click('[role=radio]:has-text("All")');
  check(await page.getByText("The logo flashes too fast here.").isVisible(), "…and show under All");
  check(!(await r1.p.locator('article button:has-text("Resolve")').count()), "reviewers can't resolve");

  /* -------------------------------------------------------- new versions */
  const wrongKind = await uploadVia(`/api/file-reviews/${videoId}/versions?name=mock.png`, "mock.png", "image/png");
  check(wrongKind.status() === 422 && (await wrongKind.json()).error.includes("same kind"), "a new version must be the same kind of file");
  await page.setInputFiles("[data-testid=new-version]", join(dir, "clip2.mp4"));
  await page.locator("#fr-version").waitFor();
  check((await page.locator("#fr-version option").count()) === 2, "New version adds version 2");
  await r1.p.reload();
  await r1.p.locator("#fr-version").waitFor();
  check((await r1.p.inputValue("#fr-version")) === "2", "reviewers open the current version");
  await r1.p.getByText("General: lovely pacing overall.").waitFor(); // the comments load after the page does
  await r1.p.click('[role=radio]:has-text("All")');
  check(await r1.p.locator("article", { hasText: "The logo flashes" }).getByText("version 1").first().waitFor().then(() => true, () => false), "earlier comments keep their version");
  await r1.p.selectOption("#fr-version", "1");
  check(await r1.p.getByText("an earlier version").isVisible(), "an earlier version is read-only");

  /* --------------------------------------------------------- upload checks */
  const fake = await uploadVia(`/api/file-reviews?name=fake.pdf`, "fake.pdf", "application/pdf");
  check(fake.status() === 422 && (await fake.json()).error.includes("isn't a valid PDF"), "a file that isn't what its name says is refused");
  const txt = await api(`/api/file-reviews?name=notes.txt`, { method: "POST", headers: { "content-type": "text/plain" }, data: "hello" });
  check(txt.status() === 422, "unsupported file types are refused");

  /* ------------------------------------------------------------------ PDF */
  const pdfRes = await uploadVia(`/api/file-reviews?name=doc.pdf&title=${encodeURIComponent(HANDOUT)}`, "doc.pdf", "application/pdf");
  const pdf = await pdfRes.json();
  created.push(pdf.id);
  const r2 = await reviewer(pdf.url, "Pat PDF");
  await r2.p.locator("#page-3 canvas").waitFor();
  await sleep(800);
  check((await r2.p.locator("[data-page]").count()) === 3, "pdf.js lays out all 3 pages");
  const painted = await r2.p.locator("#page-1 canvas").evaluate((c) => c.width > 0 && c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 !== 3 && v < 200));
  check(painted, "page 1 is drawn");
  await r2.p.locator("#page-2").scrollIntoViewIfNeeded();
  const box = await r2.p.locator("#page-2 > div").boundingBox();
  await r2.p.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.5);
  check((await r2.p.textContent("[data-testid=anchor]"))?.includes("Page 2 · Pinned"), "clicking a page pins the comment there");
  await comment(r2.p, "Typo in the second paragraph.");
  await r2.p.locator('#page-2 [aria-label^="Pin 1"]').waitFor();
  check(true, "the pin sits on page 2");
  const pc = (await (await api(`/api/file-reviews/${pdf.id}/comments`)).json()).comments[0];
  check(pc.page === 2 && Math.abs(pc.x - 0.25) < 0.02 && Math.abs(pc.y - 0.5) < 0.02, `page and point stored (${pc.page}, ${pc.x?.toFixed(2)}, ${pc.y?.toFixed(2)})`);
  { const v = await axe(r2.p); check(v.length === 0, `axe: PDF review ${v.join(", ")}`); }
  await comment(r2.p, "=HYPERLINK(\"http://evil\")");
  const csv = await (await api(`/api/file-reviews/${pdf.id}/export`)).text();
  check(csv.includes('"Page 2 (pinned)"') && csv.includes(`"'=HYPERLINK(""http://evil"")"`), "CSV export with where-labels, formulas neutralized");

  /* ---------------------------------------------------------------- image */
  const img = await (await uploadVia(`/api/file-reviews?name=mock.png`, "mock.png", "image/png")).json();
  created.push(img.id);
  const r3 = await reviewer(img.url, "Ivy Image");
  const ib = await r3.p.locator("[data-testid=file-stage] img").boundingBox();
  await r3.p.mouse.click(ib.x + ib.width * 0.8, ib.y + ib.height * 0.2);
  await comment(r3.p, "Make the headline bigger.");
  await r3.p.locator('[aria-label^="Pin 1"]').waitFor();
  const ic = (await (await api(`/api/file-reviews/${img.id}/comments`)).json()).comments[0];
  check(Math.abs(ic.x - 0.8) < 0.02 && Math.abs(ic.y - 0.2) < 0.02 && ic.page == null, "image pins store a point");

  /* ------------------------------------------------------------- settings */
  await api(`/api/file-reviews/${img.id}`, { method: "PATCH", data: { commentsOff: true } });
  await r3.p.reload();
  check(await r3.p.getByText("Comments are turned off").isVisible(), "comments off: reviewers see why");
  const blocked = await r3.p.request.post(img.url.replace("/review/file/", "/api/file-review/") + "/comments", { data: { body: "sneaky" } });
  check(blocked.status() === 400, "comments off: posting is refused");
  await api(`/api/file-reviews/${img.id}`, { method: "PATCH", data: { commentsOff: false, password: "s3cret-pass" } });
  const gate = await (await browser.newContext()).newPage();
  await gate.goto(img.url);
  check(await gate.locator("#r-pass").isVisible(), "a password is asked for");
  await gate.fill("#r-name", "No Pass"); await gate.fill("#r-pass", "wrong"); await gate.click("button:has-text('Start reviewing')");
  await gate.getByText("That password isn't right.").waitFor();
  check(true, "a wrong password is refused");
  await api(`/api/file-reviews/${img.id}`, { method: "PATCH", data: { on: false } });
  await gate.reload();
  check(await gate.getByText("This review link has been turned off.").isVisible(), "turning the link off closes it");

  /* ------------------------------------------------------- In review list */
  await page.goto(base + "/review");
  check(await page.getByRole("link", { name: VIDEO }).isVisible() && await page.getByRole("link", { name: HANDOUT }).isVisible(), "In review lists the files");
  { const v = await axe(page); check(v.length === 0, `axe: In review ${v.join(", ")}`); }

  /* ------------------------------------------- chunked upload (over 95 MB) */
  {
    const bigPath = join(dir, "big.mp4");
    if (!existsSync(bigPath)) {
      // A real MP4 header padded to 150 MB: enough to pass the magic-byte check, and over one request's limit.
      const buf = Buffer.alloc(150 * 1048576);
      (await readFile(join(dir, "clip.mp4"))).copy(buf);
      await writeFile(bigPath, buf);
    }
    const big = await readFile(bigPath);
    const json = async (r) => r.json().catch(() => ({}));
    const direct = await api("/api/file-reviews?name=big.mp4", { method: "POST", headers: { "content-type": "video/mp4" }, data: big });
    if (direct.status() === 413 && direct.headers()["server"] === "cloudflare") {
      // A hosted server behind Cloudflare: its 100 MB request limit answers before Carmia sees the body.
      console.log("- the \"upload in parts\" message for a 150 MB request skipped: Cloudflare refuses the body (413) before it reaches Carmia");
      check(true, "a file over 95 MB in one request is refused (413, by Cloudflare in front of Carmia)");
    } else check(direct.status() === 413 && /in parts/.test((await json(direct)).error), "a file over 95 MB in one request is refused, pointing to an upload in parts");
    const huge = await api("/api/file-reviews/uploads", { method: "POST", data: { name: "huge.mp4", size: 2 * 1024 ** 3 } });
    check(huge.status() === 422 && /1 GB/.test((await json(huge)).error), "a chunked upload over the 1 GB video limit is refused before any bytes are sent");
    const exe = await api("/api/file-reviews/uploads", { method: "POST", data: { name: "setup.exe", size: 200 * 1048576 } });
    check(exe.status() === 422, "a chunked upload of a kind that can't be reviewed is refused up front");
    const st = await json(await api("/api/file-reviews/uploads", { method: "POST", data: { name: "big.mp4", size: big.length } }));
    check(typeof st.id === "string" && st.chunkBytes === 32 * 1048576, "starting a chunked upload returns an id and the chunk size");
    const early = await api(`/api/file-reviews?name=big.mp4&upload=${st.id}`, { method: "POST" });
    check(early.status() === 400 && /isn't finished/.test((await json(early)).error), "an unfinished upload can't be shared yet");
    // The first chunk is cut short (a dropped connection), then the retry at offset 0 is told where the server is.
    const part = await api(`/api/file-reviews/uploads/${st.id}?offset=0`, { method: "PUT", data: big.subarray(0, 1_000_000) });
    const retry = await api(`/api/file-reviews/uploads/${st.id}?offset=0`, { method: "PUT", data: big.subarray(0, st.chunkBytes) });
    const rj = await json(retry);
    check(part.ok() && retry.status() === 409 && rj.received === 1_000_000, "a retry at the wrong offset writes nothing and says how much arrived (resume)");
    let at = rj.received;
    while (at < big.length) at = (await json(await api(`/api/file-reviews/uploads/${st.id}?offset=${at}`, { method: "PUT", data: big.subarray(at, Math.min(at + st.chunkBytes, big.length)) }))).received;
    check(at === big.length, `the rest arrives chunk by chunk (${at} bytes)`);
    const fin = await api(`/api/file-reviews?name=big.mp4&title=${encodeURIComponent(LONG)}&upload=${st.id}`, { method: "POST" });
    const fr = await json(fin);
    if (fr.id) created.push(fr.id);
    check(fin.ok() && (await json(await api(`/api/file-reviews/${fr.id}`))).kind === "video", "the finished upload is shared for review by its id");
    const head = await api(`/api/file-reviews/${fr.id}/file?v=1`, { headers: { range: "bytes=0-15" } });
    check(head.status() === 206 && head.headers()["content-range"] === `bytes 0-15/${big.length}`, "the stored video is the whole 150 MB, served in ranges");
    check((await api(`/api/file-reviews?name=big.mp4&upload=${st.id}`, { method: "POST" })).status() === 400, "an upload id can only be used once");
    // In the studio: the dialog sends a big file in parts and opens its review.
    await page.goto(base + "/review");
    await page.click("button:has-text('Review a file')");
    await page.setInputFiles("#fr-file", bigPath);
    await page.fill("#fr-title", `${LONG} (dialog)`);
    await page.click("button:has-text('Share for review')");
    await page.waitForURL(/\/review\/files\/[^/]+$/, { timeout: 120_000 });
    const uiId = page.url().split("/").pop();
    created.push(uiId);
    const ui = await json(await api(`/api/file-reviews/${uiId}`));
    check(ui.kind === "video" && ui.title === `${LONG} (dialog)`, "Review a file uploads a 150 MB video in parts and opens its review");
  }

  /* ------------------------------------------------------------------ MCP */
  await page.goto(base + "/settings/connections"); await page.fill("#t-name", tokenName); await page.click("button:has-text('Create token')");
  const tok = await page.locator('[role="status"] code').first().textContent();
  tokenMade = true;
  const mcp = new Client({ name: "file-review-e2e", version: "1.0.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${tok}` } } }));
  const call = async (name, args = {}) => {
    const r = await mcp.callTool({ name, arguments: args });
    const text = r.content.find((c) => c.type === "text")?.text ?? "";
    if (r.isError) throw new Error(`${name}: ${text}`);
    try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
  };
  const RAW = "https://raw.githubusercontent.com/32bitcolor/carmia/main";
  try {
    const m = await call("share_file_for_review", { url: `${RAW}/apps/player/public/golden/meeting-planner.pdf`, title: `MCP handout ${run}` });
    created.push(m.file_review_id);
    check(m.kind === "pdf" && m.version === 1 && m.url.includes("/review/file/"), "share_file_for_review from a URL");
    const cm = await call("add_file_comment", { file_review_id: m.file_review_id, body: "Check the dates on page 1.", page: 1, x: 0.4, y: 0.3 });
    const got = await call("get_file_review", { file_review_id: m.file_review_id });
    const c0 = got.comments[0];
    check(c0.page === 1 && c0.x === 0.4 && c0.author.includes("(AI)"), "get_file_review returns anchors, marked as from an AI assistant");
    await call("resolve_file_comment", { file_review_id: m.file_review_id, comment_id: cm.comment_id, reply: "Fixed." });
    const after = await call("get_file_review", { file_review_id: m.file_review_id, status: "ALL" });
    check(after.comments[0].status === "RESOLVED" && after.comments[0].replies[0].body === "Fixed.", "resolve_file_comment replies and resolves");
    check((await call("get_file_review", { file_review_id: m.file_review_id, format: "csv" })).includes("Fixed."), "get_file_review format csv");
    check((await call("add_file_review_version", { file_review_id: m.file_review_id, url: `${RAW}/apps/player/public/golden/meeting-planner.pdf` })).version === 2, "add_file_review_version");
    const wrong = await call("add_file_review_version", { file_review_id: m.file_review_id, url: `${RAW}/docs/readme/block-before-after.jpg` }).catch((e) => e.message);
    check(/same kind/.test(wrong), "a new version must be the same kind (MCP)");
    const v = await call("share_file_for_review", { url: `${RAW}/apps/player/public/golden/sbi-intro.mp4` });
    created.push(v.file_review_id);
    await call("add_file_comment", { file_review_id: v.file_review_id, body: "Cut this pause.", timecode: 3.5 });
    check((await call("get_file_review", { file_review_id: v.file_review_id })).comments[0].at === "0:03", "video comments come back with a time");
    const upd = await call("update_file_review", { file_review_id: v.file_review_id, comments_off: true, password: "pw-123456", expires_days: 7 });
    check(upd.comments_off && upd.has_password && upd.expires_at, "update_file_review changes settings");
    check((await call("list_file_reviews")).some((f) => f.file_review_id === v.file_review_id), "list_file_reviews");
    const priv = await call("share_file_for_review", { url: "https://127.0.0.1/a.pdf" }).catch((e) => e.message);
    check(/public/i.test(priv), "share_file_for_review refuses private addresses");
    check((await call("update_file_review", { file_review_id: v.file_review_id, delete: true })).deleted, "update_file_review delete");
    created.splice(created.indexOf(v.file_review_id), 1);
  } finally {
    await mcp.close();
  }

  for (const x of [r1, r2, r3]) await x.c.close();
} finally {
  for (const id of created) {
    const r = await api(`/api/file-reviews/${id}`, { method: "DELETE" });
    if (!r.ok()) console.log("cleanup:", id, r.status());
  }
  if (created.length) check((await api(`/api/file-reviews/${created[0]}`)).status() === 404, "delete removes the review");
  if (tokenMade) {
    await page.goto(base + "/settings/connections"); await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
    await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
  }
  await browser.close();
}
