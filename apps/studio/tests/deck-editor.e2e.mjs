// Training Deck slide editor (Rise's deck editor): MCP manage_slides (list, add, add onto a slide, move, duplicate,
// delete, set_notes) keeps slides whole; the editor opens a deck one slide at a time with a strip and the notes
// underneath (axe), moves with ←/→, Page Up/Down, Home/End and across sections, writes the slide's notes, resizes the
// notes (remembered after a reload), adds a slide from the block library, adds a block onto a slide, duplicates,
// moves and deletes slides, edits text in place, drags a block by its grip (it follows the pointer on the zoomed
// slide), points a block's Settings to the slide's notes, and switches to the stacked view and back (remembered).
// Needs the studio (STUDIO_URL, default :3100) with its collaboration server. Usage: node tests/deck-editor.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
import { list as places, settled } from "./settled.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = Date.now().toString(36);
const TOKEN = `Deck editor e2e ${run}`;
const TITLE = `Deck editor e2e ${run}`;

const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "deck-editor-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
const text = (heading) => ({ type: "text", variant: "heading", content: { heading } });
let courseId = null;

try {
  /* ------------------------------------------------------------ MCP: manage_slides */
  const course = await call("create_course", {
    title: TITLE,
    format: "deck",
    lessons: [
      { title: "Section one", blocks: [{ ...text("Alpha"), notes: "Say alpha." }, { ...text("Beta"), style: { joinNext: true } }, { type: "list", variant: "bulleted", content: { items: [{ text: "<p>Beta point</p>" }] } }, text("Gamma")] },
      { title: "Section two", blocks: [text("Delta")] },
    ],
  });
  courseId = course.id;
  const [s1, s2] = course.lessons;
  const list = async () => (await call("manage_slides", { course_id: courseId, action: "list" })).slides;
  let l = await list();
  check(l.length === 2 && l[0].slides.map((s) => s.number).join() === "2,3,4" && l[0].slides[1].block_ids.length === 2 && l[1].slides[0].number === 5, `list numbers slides as presented, a joined slide is one (${l[0].slides.map((s) => s.number)})`);
  check(l[0].slides[0].notes === "Say alpha." && l[0].slides[0].text === "Alpha", "list gives each slide's text and notes");
  const added = await call("manage_slides", { course_id: courseId, action: "add", lesson_id: s1.id, position: 1, blocks: [text("Inserted")] });
  l = await list();
  check(l[0].slides[1].slide_id === added.slide_id && l[0].slides.length === 4, "add puts a new slide at a slide position");
  await call("manage_slides", { course_id: courseId, action: "add", slide_id: added.slide_id, blocks: [{ type: "list", variant: "bulleted", content: { items: [{ text: "<p>On the same slide</p>" }] } }] });
  l = await list();
  check(l[0].slides[1].block_ids.length === 2 && l[0].slides.length === 4, "add with slide_id puts blocks onto that slide");
  const beta = l[0].slides[2].slide_id;
  await call("manage_slides", { course_id: courseId, action: "move", slide_id: beta, position: 0 });
  l = await list();
  check(l[0].slides[0].slide_id === beta && l[0].slides[0].block_ids.length === 2, "move takes the whole joined slide");
  await call("manage_slides", { course_id: courseId, action: "move", slide_id: beta, position: 99, lesson_id: s2.id });
  l = await list();
  check(l[1].slides.at(-1).slide_id === beta && l[1].slides.at(-1).block_ids.length === 2 && l[0].slides.length === 3, "move to another section keeps the slide whole");
  const dup = await call("manage_slides", { course_id: courseId, action: "duplicate", slide_id: l[0].slides[0].slide_id });
  l = await list();
  check(l[0].slides[1].slide_id === dup.slide_id && l[0].slides[1].notes === "Say alpha.", "duplicate copies the slide after it, notes included");
  await call("manage_slides", { course_id: courseId, action: "delete", slide_id: dup.slide_id });
  await call("manage_slides", { course_id: courseId, action: "set_notes", slide_id: l[0].slides[2].block_ids[1], notes: "Two paragraphs.\n\nSecond one." });
  l = await list();
  check(l[0].slides.length === 3 && l[0].slides[1].notes === "Two paragraphs.\n\nSecond one.", "delete removes a slide; set_notes sets a slide's notes (any of its blocks names it)");

  /* ------------------------------------------------------------ editor: the slide view */
  // Section one now: Alpha (notes) | Inserted + list (notes) | Gamma. Section two: Delta | Beta + list.
  await page.goto(`${base}/courses/${courseId}`);
  const editor = page.locator("[data-deck-editor]");
  await editor.waitFor();
  const count = () => editor.locator(".ed-deck__count").textContent();
  check((await count()).replace(/\s+/g, " ").trim() === "Slide 2 of 6", `a deck opens on its first slide, one at a time (${await count()})`);
  check((await editor.locator(".ed-thumb").count()) === 3, "the strip shows the section's slides");
  check((await editor.locator(".ed-slide [data-cf-block]").count()) === 1, "the stage shows only the current slide's blocks");
  const axe = places(await settled(() => new AxeBuilder({ page }).withTags(TAGS).include("[data-deck-editor]").analyze()));
  check(axe.length === 0, `axe: slide editor ${axe.join(", ")}`);
  const notes = page.getByLabel(/^Speaker notes/);
  check((await notes.inputValue()) === "Say alpha.", "the notes panel shows the slide's notes");

  // Keyboard: arrows, Page keys, Home/End, and on into the next section.
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("ArrowRight");
  check((await count()).includes("Slide 3"), "→ goes to the next slide");
  check((await notes.inputValue()) === "Two paragraphs.\n\nSecond one.", "…and the notes follow the slide");
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageDown");
  await page.waitForFunction(() => document.querySelector("[data-deck-editor] .ed-deck__section input")?.value === "Section two");
  check((await count()).includes("Slide 5"), "Page Down past the section's last slide opens the next section");
  await page.keyboard.press("PageUp");
  await page.waitForFunction(() => /Slide 4\b/.test(document.querySelector("[data-deck-editor] .ed-deck__count")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => {});
  check((await count()).includes("Slide 4") && (await page.locator(".ed-deck__section input").inputValue()) === "Section one", "Page Up goes back into the previous section's last slide");
  await page.keyboard.press("Home");
  check((await count()).includes("Slide 2"), "Home goes to the section's first slide");

  // Notes typed in the panel are saved to the slide.
  await notes.fill("Open with a story.");
  await sleep(1200);
  l = await list();
  check(l[0].slides[0].notes === "Open with a story.", "notes typed in the panel are saved");

  // A block's Settings point to the slide's notes instead of a second notes box.
  await editor.locator(".ed-slide .ed-block").first().click();
  const insp = page.locator('aside[aria-label="Block settings"]');
  if (!(await insp.isVisible().catch(() => false))) await editor.locator('button[aria-label="Block settings"]').first().click();
  await insp.waitFor();
  check((await insp.getByLabel("Speaker notes", { exact: true }).count()) === 0, "in slide view, Settings has no per-block notes box");
  await insp.getByRole("button", { name: "Edit the slide's notes" }).click();
  check(await page.evaluate(() => document.activeElement?.id === "deck-notes"), "…and its button goes to the notes panel");
  await page.evaluate(() => document.activeElement?.blur?.());

  // The notes panel resizes with the keyboard, and the size is remembered.
  const handle = page.getByRole("separator", { name: "Resize speaker notes" });
  const h0 = Number(await handle.getAttribute("aria-valuenow"));
  await handle.focus();
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("ArrowUp");
  const h1 = Number(await handle.getAttribute("aria-valuenow"));
  check(h1 === h0 + 80, `↑ on the handle makes the notes taller (${h0} → ${h1})`);
  await page.reload();
  await editor.waitFor();
  check(Number(await page.getByRole("separator", { name: "Resize speaker notes" }).getAttribute("aria-valuenow")) === h1, "the notes height is remembered after a reload");

  // Add a slide from the block library: it goes after the current slide.
  await editor.getByRole("toolbar", { name: "Slide" }).getByRole("button", { name: "Add slide" }).click();
  await page.waitForSelector('[aria-label="Add slide"][role="dialog"]');
  await page.keyboard.type("statement");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelectorAll("[data-deck-editor] .ed-thumb").length === 4);
  check((await count()).includes("Slide 3"), "Add slide adds a slide after the current one and shows it");
  l = await list();
  check(l[0].slides[1].block_ids.length === 1 && l[0].slides.length === 4, "…as a slide of its own");

  // Type on the slide in place.
  const stmt = editor.locator('.ed-slide [data-cf-block="statement"] [contenteditable="true"]').first();
  await stmt.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Typed on the slide");
  await sleep(1200);
  l = await list();
  check(l[0].slides[1].text.includes("Typed on the slide"), "text typed on the slide is saved");

  // Duplicate, move and delete slides from the bar.
  const bar = editor.getByRole("toolbar", { name: "Slide" });
  await bar.getByRole("button", { name: "Duplicate slide" }).click();
  await page.waitForFunction(() => document.querySelectorAll("[data-deck-editor] .ed-thumb").length === 5);
  check((await count()).includes("Slide 4"), "Duplicate slide shows the copy");
  await bar.getByRole("button", { name: "Move slide earlier" }).click();
  await sleep(500);
  l = await list();
  check((await count()).includes("Slide 3") && l[0].slides.length === 5, "Move slide earlier moves it and keeps it current");
  await bar.getByRole("button", { name: "Delete slide" }).click();
  await page.waitForFunction(() => document.querySelectorAll("[data-deck-editor] .ed-thumb").length === 4);
  l = await list();
  check(l[0].slides.length === 4, "Delete slide deletes it");
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => document.querySelectorAll("[data-deck-editor] .ed-thumb").length === 5);
  check(true, "Ctrl+Z brings a deleted slide back");

  // In the strip: Alt+→ moves the selected slide.
  const thumbs = editor.locator(".ed-thumb__hit");
  await thumbs.first().click();
  await thumbs.first().focus();
  const firstId = (await list())[0].slides[0].slide_id;
  await page.keyboard.press("Alt+ArrowRight");
  await sleep(500);
  l = await list();
  check(l[0].slides[1].slide_id === firstId, "Alt+→ on a slide in the strip moves it later");

  // A block added with + between a slide's blocks stays on that slide.
  await thumbs.nth(1).click();
  const before = (await list())[0].slides.length;
  const blocksOnSlide = await editor.locator(".ed-slide .ed-block").count();
  await editor.locator(".ed-slide .ed-block").first().hover();
  await editor.locator(".ed-slide .ed-inserter__btn").first().click({ force: true });
  await page.keyboard.type("divider");
  await page.keyboard.press("Enter");
  await page.waitForFunction((n) => document.querySelectorAll("[data-deck-editor] .ed-slide .ed-block").length === n + 1, blocksOnSlide);
  l = await list();
  check(l[0].slides.length === before, "a block added with + joins the slide instead of starting a new one");

  // Dragging a block by its grip on the zoomed slide follows the pointer exactly (not at the zoom ratio).
  const dragged = editor.locator(".ed-slide .ed-block").first();
  await dragged.click();
  const grip = dragged.locator(".ed-grip");
  await grip.waitFor();
  await sleep(1000); // let the selection's layout settle
  const g = await grip.boundingBox();
  const y0 = (await dragged.boundingBox()).y;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + i * 3);
  await sleep(150);
  const dy = (await dragged.boundingBox()).y - y0;
  for (let i = 5; i >= 0; i--) await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2 + i * 3);
  await page.mouse.up();
  check(Math.abs(dy - 18) < 2, `a block dragged by its grip follows the pointer on the zoomed slide (moved ${dy.toFixed(1)} px for 18)`);

  // Stacked view and back; the choice is remembered.
  await page.getByRole("group", { name: "Deck view" }).getByRole("button", { name: "Stacked" }).click();
  await page.locator(".ed-slide-label").first().waitFor();
  check((await editor.count()) === 0, "Stacked shows the section as one list, labeled by slide");
  await page.reload();
  await page.locator(".ed-slide-label").first().waitFor();
  check((await page.locator("[data-deck-editor]").count()) === 0, "the stacked view is remembered");
  await page.getByRole("group", { name: "Deck view" }).getByRole("button", { name: "Slides" }).click();
  await editor.waitFor();
  check(true, "Slides goes back to the slide editor");

  // Narrow window: the editor still fits.
  await page.setViewportSize({ width: 1024, height: 700 });
  await sleep(400);
  const box = await editor.locator(".ed-slide").boundingBox();
  check(box && box.width > 300 && Math.abs(box.width / box.height - 16 / 9) < 0.02, `at 1024×700 the slide keeps 16:9 (${Math.round(box?.width)}×${Math.round(box?.height)})`);
} finally {
  if (courseId) await call("delete_course", { course_id: courseId, confirm_title: TITLE }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
  await browser.close();
}
