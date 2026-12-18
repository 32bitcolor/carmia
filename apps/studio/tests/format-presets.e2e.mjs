// Format presets + block defaults (gap plan phase B, Rise's "format presets" and block defaults).
// An org preset decides how new content starts: an agent's create_course and the studio's New course both
// get it, other formats don't, and imports never do. Block defaults: new blocks of a type start with them
// (the editor's insert, add_blocks), an explicit variant wins, and "apply to existing" restyles the blocks
// already there in one undoable change. Then the Format presets page and the Design panel's Block
// defaults section, with axe. Cleans up after itself (presets reset, courses deleted).
// Needs studio :3100 + collab :3200. Usage: node tests/format-presets.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const axe = async (p, include) => {
  let b = new AxeBuilder({ page: p }).withTags(TAGS);
  if (include) b = b.include(include);
  return (await b.analyze()).violations.map((v) => `${v.id} (${v.nodes.length})`);
};

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", "owner@courseforge.local"); await page.fill("#password", "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", "Presets e2e"); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "presets-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
const callErr = async (name, args) => { try { await call(name, args); return null; } catch (e) { return String(e.message); } };
const made = [];
const course = async (id) => { const r = await call("get_course", { course_id: id, detail: "full" }); return r.course ?? r; };
const blocksOf = (c) => c.lessons.flatMap((l) => l.blocks);

try {
  /* ------------------------------------------------------------ a preset for courses */
  const before = await call("get_format_presets");
  check(before.can_edit === true && before.editors === "everyone", `get_format_presets: owners can edit; editors are "${before.editors}"`);
  check(/preset/.test((await callErr("update_format_preset", { format: "course", preset: { navigation: { type: "sideways" } } })) ?? ""), "a bad preset is refused with a reason");
  await call("update_format_preset", {
    format: "course",
    preset: { theme: { textSize: "compact", mode: "dark" }, navigation: { type: "topbar", search: false }, cover: { layout: "minimal" }, animateBlocks: false, blockDefaults: { quote: { variant: "centered", surface: "subtle" } } },
  });
  const after = await call("get_format_presets");
  check(after.presets.course?.navigation?.type === "topbar" && !after.presets.microlearning, "the course preset is saved (and only for courses)");

  // An agent creates a course: the preset applies; what it asks for wins; its blocks get the defaults.
  const quote = (variant) => ({ type: "quote", ...(variant && { variant }), content: { text: "<p>Q</p>", name: "N" } });
  const a = await call("create_course", { title: "Preset e2e A", cover: { layout: "split" }, lessons: [{ title: "One", blocks: [quote(), quote("classic")] }] });
  made.push(a.id);
  const ca = await course(a.id);
  check(ca.navigation.type === "topbar" && ca.navigation.search === false && ca.animateBlocks === false, `create_course starts from the preset (menu ${ca.navigation.type}, search ${ca.navigation.search}, animations ${ca.animateBlocks})`);
  check(ca.theme.textSize === "compact" && ca.theme.mode === "dark", `…including its theme choices (${ca.theme.textSize}, ${ca.theme.mode})`);
  check(ca.cover.layout === "split", `what the assistant asked for wins (cover ${ca.cover.layout})`);
  const [q1, q2] = blocksOf(ca);
  check(q1.variant === "centered" && q1.style.surface === "subtle" && q2.variant === "classic" && q2.style.surface === "subtle", `its blocks take the block defaults; an explicit variant is kept (${q1.variant}/${q1.style.surface}, ${q2.variant}/${q2.style.surface})`);
  check(JSON.stringify(ca.blockDefaults) === JSON.stringify({ quote: { variant: "centered", surface: "subtle" } }), "the course keeps the preset's block defaults");

  const m = await call("create_course", { title: "Preset e2e micro", format: "microlearning", lessons: [{ title: "One", blocks: [quote()] }] });
  made.push(m.id);
  const cm = await course(m.id);
  check(cm.navigation.type !== "topbar" && blocksOf(cm)[0].variant !== "centered", `another format doesn't get the course preset (${cm.navigation.type}, ${blocksOf(cm)[0].variant})`);

  // The studio's New course.
  await page.goto(base + "/");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", "Preset e2e B"); await page.locator("label:has(input[name=template][value=blank])").click(); await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//); await page.waitForSelector(".ed-block");
  const bId = page.url().split("/courses/")[1].split(/[/?#]/)[0];
  made.push(bId);
  const cb = await course(bId);
  check(cb.navigation.type === "topbar" && cb.cover.layout === "minimal" && cb.theme.textSize === "compact", `New course in the studio starts from the preset (${cb.navigation.type}, ${cb.cover.layout}, ${cb.theme.textSize})`);

  /* ------------------------------------------------------------ block defaults in a course */
  // The editor's insert: a starter quote becomes the default variant and style.
  await page.locator(".ed-block").first().click({ position: { x: 60, y: 60 } });
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("/"); await page.waitForSelector('[aria-label="Insert block"]');
  await page.keyboard.type("quote"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelectorAll(".ed-block").length === 2);
  const inserted = page.locator('[data-cf-block="quote"]').first();
  await inserted.waitFor();
  check((await inserted.getAttribute("data-variant")) === "centered" && (await inserted.getAttribute("data-surface")) === "subtle", `a block added in the editor starts with its defaults (${await inserted.getAttribute("data-variant")}, ${await inserted.getAttribute("data-surface")})`);

  // set_block_defaults + apply to existing, add_blocks fills.
  check(/variant/.test((await callErr("set_block_defaults", { course_id: a.id, block_defaults: { note: { variant: "sideways" } } })) ?? ""), "a bad block default is refused");
  const notes = { type: "note", variant: "tip", content: { body: "<p>n</p>" } };
  const lid = ca.lessons[0].id;
  await call("add_blocks", { course_id: a.id, lesson_id: lid, blocks: [notes, notes] });
  const r = await call("set_block_defaults", { course_id: a.id, block_defaults: { note: { variant: "accent", paddingTop: "L" } }, apply_to_existing: ["note"] });
  check(r.restyled_blocks === 2, `apply_to_existing restyles the blocks already there (${r.restyled_blocks})`);
  await call("add_blocks", { course_id: a.id, lesson_id: lid, blocks: [{ type: "note", content: { body: "<p>new</p>" } }] });
  const notesNow = blocksOf(await course(a.id)).filter((b) => b.type === "note");
  check(notesNow.length === 3 && notesNow.every((b) => b.variant === "accent" && b.style.paddingTop === "L"), `every note now matches the defaults (${notesNow.map((b) => `${b.variant}/${b.style.paddingTop}`).join(", ")})`);
  check(JSON.stringify((await call("get_block_defaults", { course_id: a.id })).block_defaults) === JSON.stringify({ note: { variant: "accent", paddingTop: "L" } }), "get_block_defaults returns them (replacing the old ones)");

  // The Design panel's Block defaults section.
  await page.getByRole("button", { name: "Design", exact: true }).click();
  const panel = page.locator('aside[aria-label="Design"]');
  await panel.getByRole("heading", { name: "Block defaults" }).scrollIntoViewIfNeeded();
  check(await panel.getByText("Quote", { exact: true }).count() === 1, "the Design panel lists the course's block defaults");
  await panel.getByLabel("Block type to set defaults for").selectOption("note");
  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await panel.locator("#bd-note-variant").selectOption("warning");
  for (let i = 0; i < 20 && (await course(bId)).blockDefaults?.note?.variant !== "warning"; i++) await page.waitForTimeout(250);
  check((await course(bId)).blockDefaults?.note?.variant === "warning", "a default set in the Design panel is saved to the course");
  const v = await axe(page, 'aside[aria-label="Design"]');
  check(v.length === 0, `axe: Design panel ${v.join(", ")}`);

  /* ------------------------------------------------------------ the Format presets page */
  await page.goto(base + "/brand");
  await page.getByRole("link", { name: "Format presets" }).click();
  await page.waitForURL(/\/brand\/presets/);
  check(await page.getByRole("tab", { name: /Course/ }).getAttribute("aria-selected") === "true", "Brand kits → Format presets opens on the Course tab");
  const va = await axe(page);
  check(va.length === 0, `axe: format presets page ${va.join(", ")}`);
  await page.getByRole("tab", { name: /Training deck/ }).click();
  await page.locator("#deck-text").selectOption("large");
  await page.getByRole("button", { name: /Save training deck preset/ }).click();
  await page.getByRole("status").filter({ hasText: "Saved" }).waitFor();
  check((await call("get_format_presets")).presets.deck?.theme?.textSize === "large", "the page saves a deck preset");
  const d = await call("create_course", { title: "Preset e2e deck", format: "deck", lessons: [{ title: "One", blocks: [] }] });
  made.push(d.id);
  check((await course(d.id)).theme.textSize === "large", "a new deck starts with it");
  await page.getByRole("button", { name: "Reset to defaults" }).click();
  await page.getByRole("status").filter({ hasText: "Reset" }).waitFor();
  check(!(await call("get_format_presets")).presets.deck, "Reset clears the deck preset");
  await page.getByRole("radio", { name: "Owners only" }).check();
  await page.getByRole("status").filter({ hasText: "Only owners" }).waitFor();
  check((await call("get_format_presets")).editors === "owners", "owners can limit who changes presets");
  await page.getByRole("radio", { name: "Owners and editors" }).check();
  let back = "";
  for (let i = 0; i < 20 && back !== "everyone"; i++) { await page.waitForTimeout(250); back = (await call("get_format_presets")).editors; }
  check(back === "everyone", `…and open them to editors again (${back}; page says "${await page.getByRole("status").last().textContent().catch(() => "")}")`);
} finally {
  await call("update_format_preset", { format: "course", preset: null }).catch((e) => console.log("cleanup:", e.message));
  await call("update_format_preset", { format: "deck", preset: null }).catch(() => undefined);
  for (const id of made) {
    const t = await call("get_course", { course_id: id }).then((c) => (c.course ?? c).title).catch(() => null);
    if (t) await call("delete_course", { course_id: id, confirm_title: t }).catch((e) => console.log("cleanup:", e.message));
  }
  await browser.close();
  await mcp.close();
}
