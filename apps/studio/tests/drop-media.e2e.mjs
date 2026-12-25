// Drag-and-drop media (gap plan D): files dragged from the desktop onto a lesson. Between blocks a line shows
// where they'll land, and each image, video or audio file becomes its own block there, in order (other files
// are skipped with a note), filling in as its upload finishes. One file over the middle of a block of its own
// kind replaces that block's file instead. Undo takes the whole drop back. A file the server refuses takes its
// block away again. Video over one request's worth (95 MB) goes up in resumable chunks with progress.
// Needs the studio (STUDIO_URL, default :3100) with its collaboration server. Usage: node tests/drop-media.e2e.mjs
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
import sharp from "sharp";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TITLE = `Drop media e2e ${Date.now().toString(36)}`;
const TOKEN = TITLE;
const golden = new URL("../../player/public/golden/", import.meta.url);

const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "drop-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

const course = await call("create_course", {
  title: TITLE,
  lessons: [{ title: "Drops", blocks: [
    { type: "text", variant: "heading-paragraph", content: { heading: "First", body: "<p>Before the drop.</p>" } },
    { type: "image", variant: "centered", content: { image: { src: "/golden/canoe.jpg", alt: "A canoe on a lake" }, caption: "Keep me" } },
    { type: "text", variant: "heading-paragraph", content: { heading: "Last", body: "<p>After the drop.</p>" } },
  ] }],
});
const blocks = async () => {
  const c = await call("get_course", { course_id: course.id, detail: "full" });
  return (c.course ?? c).lessons[0].blocks;
};

/** Files for the page: [name, type, base64] (big ones are made in the page). */
const file = (name, type, buf) => [name, type, Buffer.from(buf).toString("base64")];
/** Drag the files over (x, y) on the page, optionally drop them. Returns nothing; the page shows the result. */
const drag = (files, x, y, drop = true, bigMp4 = 0) =>
  page.evaluate(({ files, x, y, drop, bigMp4 }) => {
    const dt = new DataTransfer();
    for (const [name, type, b64] of files) dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type }));
    if (bigMp4) dt.items.add(new File([new Uint8Array(bigMp4)], "big-walkthrough.mp4", { type: "video/mp4" }));
    // Off-screen points (below the fold) go to the lesson itself; only the pointer's y decides where files land.
    const el = document.elementFromPoint(x, y) ?? document.querySelector(".ed-drop");
    const fire = (type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
    fire("dragenter");
    fire("dragover");
    if (drop) fire("drop");
  }, { files, x, y, drop, bigMp4 });
const boxes = () => page.locator(".ed-blocks > .ed-block").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, x: r.left + r.width / 2, type: e.querySelector(".ed-toolbar__label")?.textContent?.trim() }; }));
const toast = () => page.evaluate(() => [...document.querySelectorAll('[role="alert"]')].map((a) => a.textContent).join(" ").trim());
const shot = (name) => process.env.SHOT && page.screenshot({ path: `${process.env.SHOT}/${name}.png` });
const settle = () => page.waitForFunction(() => !document.querySelector(".ed-upload"), null, { timeout: 120_000 });

const jpg = await sharp({ create: { width: 640, height: 400, channels: 3, background: "#2a6f97" } }).jpeg().toBuffer();
const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#c33" } }).png().toBuffer();
const mp3 = readFileSync(new URL("coach-check-in.mp3", golden));
const mp4 = readFileSync(new URL("sbi-intro.mp4", golden));

try {
  await page.goto(`${base}/courses/${course.id}`);
  await page.waitForFunction(() => document.querySelectorAll(".ed-blocks > .ed-block").length === 3);
  await page.locator(".ed-block").first().scrollIntoViewIfNeeded();

  /* ------------------------------------------------------------ several files between two blocks */
  let b = await boxes();
  const gapY = Math.round(b[0].bottom + 2);
  await drag([file("Valley view.jpg", "image/jpeg", jpg)], b[0].x, gapY, false);
  await shot("drop-line");
  const line = await page.locator(".ed-dropline").boundingBox();
  check(!!line && Math.abs(line.y + line.height / 2 - (b[0].bottom + b[1].top) / 2) < 12, `dragging files between two blocks shows a line in the gap (${line && Math.round(line.y)} vs ${Math.round(b[0].bottom)}–${Math.round(b[1].top)})`);
  await page.mouse.move(5, 5);
  await page.evaluate(() => document.querySelector(".ed-drop").dispatchEvent(new DragEvent("dragleave", { bubbles: true, relatedTarget: null })));
  check(await page.locator(".ed-dropline").waitFor({ state: "detached", timeout: 5000 }).then(() => true, () => false), "leaving the lesson hides the line");

  // Uploads on this machine finish fast: note any progress bar the moment it appears.
  await page.evaluate(() => { window.__sawUpload = 0; new MutationObserver(() => document.querySelector(".ed-upload") && (window.__sawUpload += 1)).observe(document.body, { subtree: true, childList: true }); });
  await drag([file("valley-view.jpg", "image/jpeg", jpg), file("coach_check-in.mp3", "audio/mpeg", mp3), file("notes.txt", "text/plain", Buffer.from("hi")), file("sbi-intro.mp4", "video/mp4", mp4)], b[0].x, gapY);
  await page.waitForFunction(() => document.querySelectorAll(".ed-blocks > .ed-block").length === 6);
  await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some((a) => /isn't an image/.test(a.textContent)), null, { timeout: 5000 }).catch(() => {});
  const alert = await toast();
  check(/1 file isn't an image, video or audio file/.test(alert), `a file that isn't media is skipped, with a note ("${alert}")`);
  await settle();
  check(await page.evaluate(() => window.__sawUpload > 0), "the new blocks showed their upload's progress");
  await settle();
  await sleep(800);
  let saved = await blocks();
  check(saved.map((x) => x.type).join(",") === "text,image,audio,video,image,text", `each file became its block, in order, where it was dropped (${saved.map((x) => x.type)})`);
  const [, img, aud, vid] = saved;
  check(/^\/assets\/.+\.webp$/.test(img.content.image.src) && img.content.image.width === 640 && img.content.image.alt === "" && !img.content.caption, `the image is uploaded and in its block, with no placeholder alt or caption (${img.content.image.src} ${img.content.image.width})`);
  check(/^\/assets\/.+\.mp3$/.test(aud.content.src) && aud.content.title === "Coach check in", `the audio is uploaded and titled from its file name (${aud.content.src}, "${aud.content.title}")`);
  check(vid.content.source === "file" && /^\/assets\/.+\.mp4$/.test(vid.content.src) && vid.content.title === "Sbi intro", `the video is an uploaded file (${vid.content.source} ${vid.content.src}, "${vid.content.title}")`);
  check(saved[4].content.caption === "Keep me" && saved[4].content.image.src === "/golden/canoe.jpg", "the block that was there is untouched");
  const served = await ctx.request.get(base + aud.content.src);
  check(served.ok() && Buffer.from(await served.body()).equals(mp3), "the audio is served byte for byte");

  /* ------------------------------------------------------------ undo takes the drop back */
  await page.locator(".ed-block").first().click({ position: { x: 8, y: 8 } });
  await page.keyboard.press("Escape");
  await page.locator("button[aria-label='Undo']").click();
  await page.waitForFunction(() => document.querySelectorAll(".ed-blocks > .ed-block").length === 3, null, { timeout: 5000 }).catch(() => {});
  await sleep(800);
  saved = await blocks();
  check(saved.length === 3 && saved[1].content.image.src === "/golden/canoe.jpg", `one Undo removes every block the drop added (${saved.length} blocks)`);

  /* ------------------------------------------------------------ one file onto a block of its kind replaces its file */
  b = await boxes();
  const mid = Math.round((b[1].top + b[1].bottom) / 2);
  await drag([file("red.png", "image/png", png)], b[1].x, mid, false);
  await shot("drop-replace");
  check(await page.locator(".ed-block[data-file-over]").count() === 1 && await page.locator(".ed-dropline").count() === 0, "an image over the middle of an image block highlights the block, with no line");
  await drag([file("red.png", "image/png", png)], b[1].x, mid);
  await settle();
  await sleep(800);
  saved = await blocks();
  check(saved.length === 3 && /\.webp$/.test(saved[1].content.image.src) && saved[1].content.image.width === 300 && saved[1].content.image.alt === "A canoe on a lake" && saved[1].content.caption === "Keep me", `dropping it replaces the block's image, keeping its alt text and caption (${saved[1].content.image.src}, "${saved[1].content.image.alt}")`);
  await drag([file("clip.mp4", "video/mp4", mp4)], b[1].x, mid, false);
  check(await page.locator(".ed-block[data-file-over]").count() === 0 && await page.locator(".ed-dropline").count() === 1, "a video over an image block goes between blocks instead");
  await page.evaluate(() => document.querySelector(".ed-drop").dispatchEvent(new DragEvent("dragleave", { bubbles: true, relatedTarget: null })));

  /* ------------------------------------------------------------ a file the server refuses */
  b = await boxes();
  await drag([file("broken.png", "image/png", Buffer.from("this is not an image"))], b[2].x, Math.round(b[2].bottom + 30));
  await page.waitForFunction(() => /broken\.png/.test(document.querySelector('[role="alert"]')?.textContent ?? ""), null, { timeout: 15000 }).catch(() => {});
  const err = await toast();
  await page.waitForFunction(() => document.querySelectorAll(".ed-blocks > .ed-block").length === 3, null, { timeout: 5000 }).catch(() => {});
  await sleep(600);
  check(/broken\.png: That file couldn't be read as an image/.test(err) && (await blocks()).length === 3, `a refused file says why, and its block goes away (${err}; ${(await blocks()).length} blocks)`);

  /* ------------------------------------------------------------ a big video in chunks */
  const BIG = 100 * 1024 * 1024;
  b = await boxes();
  await page.evaluate(() => { window.__pct = new Set(); new MutationObserver(() => { const t = document.querySelector(".ed-upload__pct")?.textContent; if (t) window.__pct.add(t); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  // A quick machine finishes before its progress can be looked at: the end of the upload waits until it has been.
  let looked, sent = 0;
  const held = new Promise((r) => (looked = r));
  await page.route(/\/api\/assets\/uploads\//, async (r) => { if (++sent > 1) await held; await r.continue(); });
  await drag([], b[2].x, Math.round(b[2].bottom + 30), true, BIG);
  await page.waitForSelector(".ed-upload", { timeout: 10000 });
  await page.locator(".ed-upload").scrollIntoViewIfNeeded();
  await shot("drop-progress");
  const status = await page.locator(".ed-upload").textContent();
  check(/Uploading big-walkthrough\.mp4\s*\d+%/.test(status), `a big video shows its progress on the block ("${status}")`);
  const axe = await new AxeBuilder({ page }).include(".ed-upload").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  check(axe.violations.length === 0, `axe: the progress bar has no violations (${axe.violations.map((v) => v.id)})`);
  looked();
  await settle();
  const seen = new Set(await page.evaluate(() => [...window.__pct]));
  await sleep(800);
  saved = await blocks();
  const big = saved[3];
  check(seen.size >= 2, `progress moved while it uploaded (${[...seen].slice(0, 6).join(" ")})`);
  check(big?.type === "video" && big.content.source === "file" && /\.mp4$/.test(big.content.src) && big.content.title === "Big walkthrough", `over 95 MB it arrives in chunks and fills its video block (${big?.content.src})`);
  const part = await ctx.request.get(base + big.content.src, { headers: { range: "bytes=0-0" } });
  const total = Number((part.headers()["content-range"] ?? "").split("/")[1]);
  check(total === BIG, `the server has the whole file (${part.headers()["content-range"]})`);

  /* ------------------------------------------------------------ the chunk endpoints guard themselves */
  const start = (name, size) => ctx.request.post(base + "/api/assets/uploads", { data: { name, size } });
  const pdf = await start("handbook.pdf", 200 * 1024 * 1024);
  check(pdf.status() === 422, `only video and audio may be uploaded in chunks (${pdf.status()}: ${(await pdf.json()).error})`);
  const huge = await start("huge.mp4", 2 * 1024 * 1024 * 1024);
  check(huge.status() === 422 && /max 1 GB/.test((await huge.json()).error), `a video over 1 GB is refused before it starts (${huge.status()})`);
  const unfinished = (await (await start("part.mp4", 200 * 1024 * 1024)).json()).id;
  const early = await ctx.request.post(`${base}/api/assets?name=part.mp4&upload=${unfinished}`, { headers: { "content-type": "video/mp4" } });
  check(early.status() === 400 && /isn't finished/.test((await early.json()).error), `an unfinished upload can't be stored (${early.status()})`);
  await ctx.request.delete(`${base}/api/assets/uploads/${unfinished}`);
  const anon = await (await browser.newContext()).request.post(base + "/api/assets/uploads", { data: { name: "a.mp4", size: 10 } });
  check([401, 307].includes(anon.status()), `signed out, uploads can't start (${anon.status()})`);
} finally {
  await call("delete_course", { course_id: course.id, confirm_title: TITLE }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
  await browser.close();
}
