// Save as image saves exactly what the capture's viewport shows: scroll a list inside the screen, save, and compare
// the saved image with a screenshot of the viewport. On the screen's page and in the editor (unpublished edits
// included); undo and publish keep things scrolled where they were.
// Usage: node tests/capture-wysiwyg.e2e.mjs [screenshot-dir]
import { browserType, cutOff } from "./browser.mjs";
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const base = (process.env.STUDIO_URL ?? "http://localhost:3100").replace(/\/$/, "");
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
let failures = 0;
const check = (ok, msg) => (console.log(`  ${ok ? "✓" : "✗"} ${msg}`), ok || failures++);
let n = 0;
const cf = () => `data-cf="${n++}"`;
const COLORS = ["#fde68a", "#bfdbfe", "#bbf7d0", "#fecaca", "#ddd6fe"];
// A list that scrolls inside the page, with an app's own smooth scrolling, a sticky header and a second list in a shadow root.
const html = `<!DOCTYPE html><html ${cf()} style="scroll-behavior:smooth"><head ${cf()}><title ${cf()}>Devices</title><style ${cf()}>*{box-sizing:border-box}body{margin:0;font:16px/1.4 Arial,sans-serif;background:#f4f5fa}#list{position:absolute;left:260px;top:90px;width:620px;height:560px;overflow:auto;scroll-behavior:smooth;background:#fff;border:1px solid #ccd}.h{position:sticky;top:0;background:#0b2545;color:#fff;padding:12px 16px}.r{padding:14px 16px;border-bottom:1px solid #e5e7ef;display:flex;justify-content:space-between}</style></head><body ${cf()}><h1 id="t" ${cf()} style="margin:24px 260px">Devices</h1><div id="list" ${cf()}><div class="h" ${cf()}>Device name</div>${Array.from({ length: 80 }, (_, i) => `<div class="r" ${cf()} style="background:${COLORS[i % 5]}"><b ${cf()}>Device ${i + 1}</b><span ${cf()}>Active</span></div>`).join("")}</div><div ${cf()} style="position:absolute;left:920px;top:90px;width:300px"><template shadowrootmode="open"><div ${cf()} id="side" style="height:300px;overflow:auto;background:#fff">${Array.from({ length: 30 }, (_, i) => `<p ${cf()} style="margin:0;padding:12px;background:${COLORS[(i * 2) % 5]}">Group ${i + 1}</p>`).join("")}</div></template></div></body></html>`;
const titleCf = /id="t" data-cf="(\d+)"/.exec(html)[1];

const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1100 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => cutOff(e) || errors.push(e.message));
await page.goto(base + "/login");
await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");

/** Average difference per channel (0–255) between two pictures of the same view, at the second one's size. */
async function difference(saved, seen) {
  const { width, height } = await sharp(seen).metadata();
  const raw = (b) => sharp(b).resize(width, height, { fit: "fill" }).blur(1.2).removeAlpha().raw().toBuffer();
  const [a, b] = await Promise.all([raw(saved), raw(seen)]);
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}
const saved = [];
/** What the frame shows (without the ring or outlines over it), then Save as image; how different are they? */
async function saveAndCompare(frameSel, name) {
  const seen = await page.locator(frameSel).screenshot({ animations: "disabled" });
  await page.getByRole("button", { name: "Save as image" }).click();
  const dialog = page.getByRole("dialog", { name: "Save as image" });
  const pre = dialog.getByRole("img", { name: "What will be saved" });
  await pre.waitFor({ timeout: 60_000 });
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
  await dialog.getByLabel("Name").fill(`WYSIWYG e2e ${name}`);
  const [res] = await Promise.all([page.waitForResponse((r) => /\/image$/.test(r.url()) && r.status() === 201, { timeout: 60_000 }), dialog.getByRole("button", { name: "Save image" }).click()]);
  const img = await res.json();
  saved.push(img);
  await dialog.getByRole("button", { name: "Close" }).last().click();
  await dialog.waitFor({ state: "detached" });
  const file = await (await page.request.get(base + img.src)).body();
  return { diff: await difference(file, seen), file, seen };
}

const col = await (await page.request.post(`${base}/api/captures/collections`, { data: { name: `WYSIWYG e2e ${Date.now().toString(36)}`, viewport: { width: 1280, height: 800 } } })).json();
try {
  const cap = await (await page.request.post(`${base}/api/captures/collections/${col.id}/captures`, { data: { format: "cf-capture/1", url: "https://admin.acme.example/devices", title: "Devices", viewport: { width: 1280, height: 800, dpr: 1 }, html, scroll: [], click: null, assets: [], capturedAt: new Date().toISOString(), extension: "e2e" } })).json();
  check(!!cap.id, "a screen with a scrolling list");
  const FRAME = `iframe[data-capture="${cap.id}"]`;
  const inFrame = (fn, sel = FRAME) => page.evaluate(([sel, f]) => new Function("doc", `return (${f})(doc)`)(document.querySelector(sel).contentDocument), [sel, String(fn)]);

  /* ---- the screen's page */
  await page.goto(`${base}/captures/${col.id}/${cap.id}`);
  await page.frameLocator(FRAME).locator("#list").waitFor();
  await page.waitForTimeout(500);
  const top = await saveAndCompare(FRAME, "as-captured");
  check(top.diff < 3, `unscrolled: the image is what the screen shows (difference ${top.diff.toFixed(2)})`);
  // Scroll the list with the mouse wheel, as a person does, and the one in the shadow root.
  const f = await page.locator(FRAME).boundingBox();
  await page.mouse.move(f.x + f.width * 0.45, f.y + f.height * 0.5);
  for (let i = 0; i < 6; i++) (await page.mouse.wheel(0, 240), await page.waitForTimeout(120));
  await page.mouse.move(f.x + f.width * 0.83, f.y + f.height * 0.25);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(900);
  const at = await inFrame((doc) => doc.querySelector("#list").scrollTop);
  check(at > 500, `the list is scrolled (${Math.round(at)} px)`);
  const down = await saveAndCompare(FRAME, "scrolled");
  check(down.diff < 3, `scrolled: the image is what the screen shows (difference ${down.diff.toFixed(2)})`);
  check((await difference(down.file, top.seen)) > 8, "…and not the screen as it was captured");
  await page.getByRole("button", { name: "Back to how it was captured" }).click();
  await page.waitForTimeout(300);
  check((await inFrame((doc) => doc.querySelector("#list").scrollTop)) === 0, "Back to how it was captured scrolls it back");

  /* ---- the editor, with an unpublished edit */
  await page.goto(`${base}/captures/${col.id}/${cap.id}/edit`);
  const ED = 'iframe[title^="Capture:"]';
  await page.frameLocator(ED).locator("#list").waitFor();
  await page.waitForTimeout(800);
  await page.frameLocator(ED).locator("#t").click();
  await page.getByRole("button", { name: "Edit text" }).click();
  await page.keyboard.type("My devices");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  const e = await page.locator(ED).boundingBox();
  await page.mouse.move(e.x + e.width * 0.45, e.y + e.height * 0.5);
  for (let i = 0; i < 4; i++) (await page.mouse.wheel(0, 200), await page.waitForTimeout(120));
  await page.waitForTimeout(700);
  const edAt = () => inFrame((doc) => doc.querySelector("#list").scrollTop, ED);
  const was = await edAt();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(200);
  const ed = await saveAndCompare(ED, "editor");
  check(ed.diff < 3, `in the editor: the image is what the canvas shows, unpublished edit included (difference ${ed.diff.toFixed(2)})`);
  // Undo, redo and publishing leave the list where it was.
  await page.getByRole("button", { name: "Undo" }).first().click();
  await page.waitForTimeout(400);
  check(Math.abs((await edAt()) - was) < 2, "undo keeps the list where it was scrolled");
  await page.getByRole("button", { name: "Redo" }).click();
  await page.getByRole("button", { name: /Publish changes/ }).click();
  await page.getByText("Published as version 2").waitFor({ timeout: 20_000 });
  await page.waitForTimeout(1200);
  check((await page.frameLocator(ED).locator(`[data-cf="${titleCf}"]`).textContent()) === "My devices" && Math.abs((await edAt()) - was) < 2, "publishing keeps it too");
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
} catch (err) {
  check(false, String(err?.message ?? err).split("\n")[0]);
  if (shots) await page.screenshot({ path: `${shots}/failure.png` });
} finally {
  await page.goto(`${base}/captures/${col.id}`).catch(() => {});
  await page.getByRole("button", { name: "Delete collection" }).click({ timeout: 5000 }).then(() => page.getByRole("dialog").getByRole("button", { name: "Delete collection" }).click({ timeout: 5000 })).catch(() => {});
  await page.waitForTimeout(800);
  await browser.close();
}
console.log(failures ? `\n${failures} check(s) failed` : "\ncapture WYSIWYG e2e passed");
process.exit(failures ? 1 : 0);
