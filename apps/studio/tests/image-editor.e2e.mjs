// The image editor: draw on a library image (arrow, callout, steps, highlight, redact, blur, crop) in the brand's
// colors, save, and compare the saved picture with the canvas; reopen it with its marks still editable; replace an
// image that a course uses; annotate over MCP. Usage: node tests/image-editor.e2e.mjs [screenshot-dir]
import AxeBuilder from "@axe-core/playwright";
import { browserType, cutOff } from "./browser.mjs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const base = (process.env.STUDIO_URL ?? "http://localhost:3100").replace(/\/$/, "");
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
let failures = 0;
const check = (ok, msg) => (console.log(`  ${ok ? "✓" : "✗"} ${msg}`), ok || failures++);
const run = Date.now().toString(36);
const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => cutOff(e) || errors.push(`${new URL(page.url()).pathname}: ${e.message.slice(0, 60)}`));
page.on("dialog", (d) => d.accept());
await page.goto(base + "/login");
await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");

const canvas = page.locator("svg[data-editor-canvas]");
let size = { w: 1600, h: 1000 };
/** A point of the picture, on screen. */
const at = async (x, y) => {
  const b = await canvas.boundingBox();
  return [b.x + (x * b.width) / size.w, b.y + (y * b.height) / size.h];
};
const drag = async (x1, y1, x2, y2) => {
  const [a, b] = [await at(x1, y1), await at(x2, y2)];
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
  await page.mouse.move(...b, { steps: 4 });
  await page.mouse.up();
};
const click = async (x, y) => page.mouse.click(...(await at(x, y)));
const tool = (name) => page.getByRole("toolbar", { name: "Tools" }).getByRole("button", { name, exact: true }).click();
async function difference(a, b) {
  const { width, height } = await sharp(b).metadata();
  const raw = (x) => sharp(x).resize(width, height, { fit: "fill" }).blur(1.2).removeAlpha().raw().toBuffer();
  const [p, q] = await Promise.all([raw(a), raw(b)]);
  let sum = 0;
  for (let i = 0; i < p.length; i++) sum += Math.abs(p[i] - q[i]);
  return sum / p.length;
}
const get = async (src) => (await page.request.get(base + src)).body();
/** What the canvas shows, without the editor's own handles. */
const look = async () => {
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.mouse.move(700, 5);
  await page.waitForTimeout(300);
  return canvas.screenshot();
};
const save = async (button) => {
  const [r] = await Promise.all([page.waitForResponse((x) => /\/api\/images\/.*\/edit$/.test(x.url()), { timeout: 90_000 }), page.getByRole("button", { name: button }).click()]);
  const body = await r.json();
  if (!r.ok()) throw new Error(`save: ${r.status()} ${body.error}`);
  await page.getByRole("dialog").waitFor();
  return body;
};

const made = [];
let courseId;
let courseTitle;
let mcp;
const tokenName = `Image editor e2e ${run}`;
try {
  const rows = Array.from({ length: 9 }, (_, i) => `<rect x="300" y="${190 + i * 80}" width="1000" height="70" fill="${i % 2 ? "#eef2ff" : "#ffffff"}"/><text x="330" y="${234 + i * 80}" font-family="Arial" font-size="26" fill="#1f2937">person${i + 1}@acme.example</text>`).join("");
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="#f4f5fa"/><rect width="240" height="1000" fill="#0b2545"/><text x="300" y="120" font-family="Arial" font-size="48" font-weight="700" fill="#111827">Users</text><rect x="1320" y="70" width="200" height="64" rx="10" fill="#0d9488"/><text x="1358" y="111" font-family="Arial" font-size="26" fill="#fff">Add user</text>${rows}</svg>`)).png().toBuffer();
  const up = await (await page.request.post(`${base}/api/assets?name=editor-e2e-${run}.png`, { headers: { "content-type": "image/png" }, data: png })).json();
  const key = up.src.split("/").pop();
  made.push(key);

  /* ---- from the library, draw */
  await page.goto(`${base}/images?open=i:${key}`);
  await page.getByRole("link", { name: "Edit image" }).click();
  await canvas.waitFor();
  check(true, "Edit image opens the editor");
  const swatches = page.getByRole("group", { name: "Color" }).getByRole("button");
  const brand = page.getByRole("combobox", { name: "Brand" });
  if (await brand.count()) check((await swatches.count()) > 5, `the brand kit's colors are offered (${await brand.locator("option:checked").textContent()}: ${await swatches.count()} colors)`);
  const markColor = await swatches.first().getAttribute("title");

  await tool("Arrow");
  await drag(1000, 300, 1330, 130);
  check((await canvas.locator("[data-id] path").count()) === 1 && (await canvas.innerHTML()).includes(markColor), "an arrow, in the brand's first color");
  await tool("Callout");
  await drag(340, 235, 900, 560);
  await page.getByRole("textbox", { name: "Callout words" }).fill("Select a person to see their details and devices");
  await page.keyboard.press("Escape");
  check((await canvas.locator("[data-text]").textContent()).startsWith("Select a person"), "a callout, typed in place");
  await tool("Step number");
  await click(150, 200);
  await click(150, 320);
  await click(150, 440);
  check((await canvas.locator("[data-id] circle + *, [data-id] > text").allTextContents()).join("") === "123", "step numbers count up");
  await tool("Select");
  await click(150, 200);
  await page.keyboard.press("Delete");
  check((await canvas.locator("[data-id] > text").allTextContents()).join("") === "12", "deleting a step renumbers the rest");
  await page.keyboard.press("Control+z");
  check((await canvas.locator("[data-id] > text").allTextContents()).join("") === "123", "undo brings it back");
  await tool("Highlight");
  await drag(320, 270, 700, 330);
  await tool("Redact");
  await drag(320, 750, 760, 820);
  await tool("Blur");
  await drag(320, 830, 760, 900);
  await page.keyboard.press("Escape");

  /* ---- with single clicks alone: nothing needs dragging */
  const shape = () => canvas.locator("[data-id]").last();
  const where = async (l) => {
    const [b, c] = [await l.boundingBox(), await canvas.boundingBox()];
    const k = size.w / c.width;
    return { x: (b.x - c.x) * k, y: (b.y - c.y) * k, w: b.width * k, h: b.height * k };
  };
  const near = (a, b, by = 14) => Math.abs(a - b) <= by;
  const count = await canvas.locator("[data-id]").count();
  await tool("Line");
  await click(1000, 700);
  check((await canvas.locator("[data-id]").count()) === count && (await page.getByText("Click where the other end goes").count()) === 1, "a line: the first click places one end, and it says what's next");
  await click(1300, 900);
  let w = await where(shape());
  check((await canvas.locator("[data-id]").count()) === count + 1 && near(w.x, 1000) && near(w.x + w.w, 1300) && near(w.y + w.h, 900), `…the second click the other (${Object.values(w).map(Math.round)})`);
  await click(1300, 900); // its end's handle
  await click(1200, 960);
  w = await where(shape());
  check(near(w.x + w.w, 1200) && near(w.y + w.h, 960), "a handle: click it, then where it goes");
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await click(1100, 500);
  w = await where(shape());
  check(near(w.x + w.w / 2, 1100) && near(w.y + w.h / 2, 500), `Move: then click where the middle goes (${Object.values(w).map(Math.round)})`);
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await page.mouse.move(...(await at(600, 600)));
  await page.keyboard.press("Escape");
  const still = await where(shape());
  check(near(still.x, w.x, 1) && near(still.y, w.y, 1), "Escape leaves it where it was");
  await page.keyboard.press("Delete");
  await tool("Box");
  await click(1100, 600);
  w = await where(shape());
  await click(w.x + w.w - 3, w.y + w.h - 3);
  await click(1300, 800);
  const box = await where(shape());
  check(near(box.x, w.x) && near(box.x + box.w, 1300) && near(box.y + box.h, 800), "a box: one click makes it, two more size it");
  await page.keyboard.press("Delete");
  await tool("Crop");
  await click(1600 - 2, 1000 - 2);
  await click(1400, 900);
  const kept = (await page.getByText(/^\d+ × \d+ px$/).textContent()).match(/\d+/g).map(Number);
  check(near(kept[0], 1400, 4) && near(kept[1], 900, 4), `crop: a corner by clicks (${kept})`);
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await click(900, 550);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  const view = (await canvas.getAttribute("viewBox")).split(" ").map(Number);
  check(near(view[0], 200, 6) && near(view[1], 100, 6) && view[2] === kept[0] && view[3] === kept[1], `…and what's kept moves by a click (${view})`);
  await tool("Crop");
  await page.getByRole("button", { name: "Whole image" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await tool("Select");
  if (shots) await page.screenshot({ path: `${shots}/editor.png` });
  const ax = await new AxeBuilder({ page }).exclude("svg[data-editor-canvas]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  check(ax.violations.length === 0, `the editor has no accessibility violations ${ax.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`).join("; ")}`);

  /* ---- saved = seen */
  let seen = await look();
  const copy = await save("Save as a copy");
  made.push(copy.key);
  let d = await difference(await get(copy.src), seen);
  check(copy.width === 1600 && copy.height === 1000 && d < 3, `the saved picture is what the canvas shows (difference ${d.toFixed(2)})`);
  const { data } = await sharp(await get(copy.src)).extract({ left: 330, top: 760, width: 400, height: 50 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  check(new Set(Array.from({ length: data.length / 3 }, (_, i) => `${data[i * 3]},${data[i * 3 + 1]},${data[i * 3 + 2]}`)).size === 1, "redacted: one flat color, nothing left of what was there");
  check((await difference(await get(up.src), png)) < 3, "the original is unchanged");
  if (shots) await page.screenshot({ path: `${shots}/saved.png` });

  /* ---- reopen: the marks are still objects; crop; replace it in a course */
  await page.goto(base + "/settings/connections");
  await page.fill("#t-name", tokenName);
  await page.click("button:has-text('Create token')");
  const token = await page.locator('[role="status"] code').first().textContent();
  mcp = new Client({ name: "image-editor-e2e", version: "1.0.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name, args) => {
    const r = await mcp.callTool({ name, arguments: args });
    const text = r.content.find((c) => c.type === "text")?.text ?? "";
    if (r.isError) throw new Error(`${name}: ${text}`);
    try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
  };
  courseTitle = `Image editor e2e ${run}`;
  courseId = (await call("create_course", { title: courseTitle, lessons: [{ title: "Users", blocks: [{ type: "image", variant: "centered", content: { image: { src: copy.src, alt: "Users", width: copy.width, height: copy.height } } }] }] })).id;
  await page.waitForTimeout(3000);
  await page.goto(`${base}/images/edit/${copy.key}`);
  await canvas.waitFor();
  check((await canvas.locator("[data-id]").count()) === 8, "reopened with every mark still there to change");
  await click(860, 590); // the callout's words
  await page.keyboard.press("Enter");
  await page.getByRole("textbox", { name: "Callout words" }).fill("Select a person");
  await page.keyboard.press("Escape");
  await tool("Crop");
  await drag(1600, 1000, 1560, 950);
  await page.getByRole("button", { name: "Done" }).click();
  size = { w: 1560, h: 950 };
  seen = await look();
  const button = page.getByRole("button", { name: /^Save( and update 1 course)?$/ });
  const label = await button.textContent();
  const next = await save(/^Save( and update 1 course)?$/);
  made.push(next.key);
  d = await difference(await get(next.src), seen);
  check(Math.abs(next.width - 1560) <= 3 && Math.abs(next.height - 950) <= 3 && d < 3, `cropped and saved as seen (${next.width}×${next.height}, difference ${d.toFixed(2)})`);
  check(/update 1 course/.test(label) && next.courses === 1, `it says it updates the course, and does (“${label.trim()}”)`);
  const doc = await call("get_course", { course_id: courseId, detail: "full" });
  check(JSON.stringify(doc).includes(next.src) && !JSON.stringify(doc).includes(copy.src), "the course shows the new picture");

  /* ---- an assistant */
  const ai = await call("annotate_image", { image: up.src, marks: [{ type: "arrow", x1: 1000, y1: 300, x2: 1330, y2: 130 }, { type: "callout", x: 760, y: 300, w: 380, tx: 1330, ty: 130, text: "Add people here" }, { type: "step", x: 1290, y: 60 }], name: `AI ${run}` });
  made.push(ai.src.split("/").pop());
  check((await difference(await get(ai.src), await get(up.src))) > 0.5 && ai.width === 1600, "annotate_image (MCP) draws on an image");
  if (shots) await sharp(await get(ai.src)).png().toFile(`${shots}/assistant.png`);
  const wrong = await mcp.callTool({ name: "annotate_image", arguments: { image: up.src, marks: [{ type: "arrow", x1: 5 }] } });
  check(wrong.isError === true && /Mark 1 \(arrow\)/.test(wrong.content[0].text), "…and says which mark is wrong");
  /* ---- without a mouse */
  await page.goto(`${base}/images/edit/${copy.key}`);
  await canvas.waitFor();
  await page.waitForTimeout(500);
  const marks = async () => Number(/with (\d+) mark/.exec(await canvas.getAttribute("aria-label"))[1]);
  const start = await marks();
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.type("rx");
  check((await page.getByRole("button", { name: "Select", exact: true }).getAttribute("aria-pressed")) === "true", "letters do nothing away from the picture (dictation)");
  await page.getByRole("toolbar", { name: "Tools" }).getByRole("button", { name: "Box", exact: true }).focus();
  await page.keyboard.press("Enter");
  check(await canvas.evaluate((e) => document.activeElement === e), "choosing a tool by keyboard goes to the picture");
  await page.keyboard.press("Enter");
  check((await marks()) === start + 1, "Enter adds a box");
  const boxOf = () => canvas.evaluate((e) => { const r = [...e.querySelectorAll("[data-id]")].at(-1).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); });
  const b0 = await boxOf();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
  const b1 = await boxOf();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Alt+Shift+ArrowDown");
  const b2 = await boxOf();
  check(b1[0] > b0[0] && Math.abs(b1[2] - b0[2]) <= 1 && b2[3] > b1[3] && Math.abs(b2[0] - b1[0]) <= 1, `arrow keys move it, Alt and arrow keys resize it (${b0} → ${b1} → ${b2})`);
  await page.keyboard.press("Escape");
  await page.keyboard.press("t");
  await page.keyboard.press("Enter");
  await page.keyboard.type("By keyboard");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  check((await marks()) === start + 2 && (await canvas.evaluate((e) => document.activeElement === e)), "text is added and typed, and the keyboard is back on the picture");
  await page.keyboard.press("Escape");
  await page.keyboard.press("PageUp");
  const said = await page.locator('p[aria-live="polite"]').textContent();
  await page.keyboard.press("Delete");
  check(/mark \d+ of \d+/.test(said) && (await marks()) === start + 1, `Page Up picks a mark and says which (“${said}”); Delete removes it`);

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
} catch (e) {
  check(false, String(e?.message ?? e).split("\n")[0]);
  if (shots) await page.screenshot({ path: `${shots}/failure.png` });
} finally {
  if (courseId && mcp) await mcp.callTool({ name: "delete_course", arguments: { course_id: courseId, confirm_title: courseTitle } }).catch(() => {});
  // Out of the library's way (courses in the trash still count as using theirs).
  if (mcp) await mcp.callTool({ name: "organize_images", arguments: { image_ids: made.map((k) => `i:${k}`), archived: true } }).catch(() => {});
  await page.goto(base + "/settings/connections").catch(() => {});
  await page.locator("li, tr").filter({ hasText: tokenName }).first().getByRole("button", { name: /Revoke/ }).click({ timeout: 5000 }).then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click()).catch(() => {});
  await page.waitForTimeout(500);
  await mcp?.close().catch(() => {});
  await browser.close();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nimage editor e2e passed");
process.exit(failures ? 1 : 0);
