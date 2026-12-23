// Format presets + block defaults (gap plan phase B, Rise's "format presets" and block defaults).
// An org preset decides how new content starts: an agent's create_course and the studio's New course both
// get it, other formats don't, and imports never do. Block defaults: new blocks of a type start with them
// (the editor's insert, add_blocks), an explicit variant wins, and "apply to existing" restyles the blocks
// already there in one undoable change. Then the Format presets page and the Design panel's Block
// defaults section, with axe. Cleans up after itself (presets reset, courses deleted).
// Org-wide presets change how everyone's new content starts, so they are changed only on a local stack; against a
// hosted (shared) studio those parts are skipped and the block defaults are checked on this run's own courses.
// Needs the studio (STUDIO_URL, default :3100) with its collaboration server. Usage: node tests/format-presets.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(base);
const run = Date.now().toString(36);
const TOKEN = `Presets e2e ${run}`;
const axe = async (p, include) => {
  let b = new AxeBuilder({ page: p }).withTags(TAGS);
  if (include) b = b.include(include);
  return (await b.analyze()).violations.map((v) => `${v.id} (${v.nodes.length})`);
};

const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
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
  await page.goto(base + "/admin/settings");
  const owner = new URL(page.url()).pathname === "/admin/settings";
  if (local) check(before.can_edit === true && before.editors === "everyone", `get_format_presets: owners can edit; editors are "${before.editors}"`);
  else check(before.can_edit === (owner || before.editors === "everyone"), `get_format_presets: ${owner ? "an owner" : "an editor"} ${before.can_edit ? "can" : "can't"} edit; editors are "${before.editors}"`);
  if (before.can_edit) check(/preset/.test((await callErr("update_format_preset", { format: "course", preset: { navigation: { type: "sideways" } } })) ?? ""), "a bad preset is refused with a reason");
  if (!local) console.log("- org-wide preset changes skipped: they change everyone's new courses on a shared server");
  if (local) await call("update_format_preset", {
    format: "course",
    preset: { theme: { textSize: "compact", mode: "dark" }, navigation: { type: "topbar", search: false }, cover: { layout: "minimal" }, animateBlocks: false, blockDefaults: { quote: { variant: "centered", surface: "subtle" } } },
  });
  if (local) {
    const after = await call("get_format_presets");
    check(after.presets.course?.navigation?.type === "topbar" && !after.presets.microlearning, "the course preset is saved (and only for courses)");
  }

  // An agent creates a course: the preset applies; what it asks for wins; its blocks get the defaults.
  const quote = (variant) => ({ type: "quote", ...(variant && { variant }), content: { text: "<p>Q</p>", name: "N" } });
  const a = await call("create_course", { title: `Preset e2e A ${run}`, cover: { layout: "split" }, lessons: [{ title: "One", blocks: [quote(), quote("classic")] }] });
  made.push(a.id);
  const ca = await course(a.id);
  if (local) {
    check(ca.navigation.type === "topbar" && ca.navigation.search === false && ca.animateBlocks === false, `create_course starts from the preset (menu ${ca.navigation.type}, search ${ca.navigation.search}, animations ${ca.animateBlocks})`);
    check(ca.theme.textSize === "compact" && ca.theme.mode === "dark", `…including its theme choices (${ca.theme.textSize}, ${ca.theme.mode})`);
    check(ca.cover.layout === "split", `what the assistant asked for wins (cover ${ca.cover.layout})`);
    const [q1, q2] = blocksOf(ca);
    check(q1.variant === "centered" && q1.style.surface === "subtle" && q2.variant === "classic" && q2.style.surface === "subtle", `its blocks take the block defaults; an explicit variant is kept (${q1.variant}/${q1.style.surface}, ${q2.variant}/${q2.style.surface})`);
    check(JSON.stringify(ca.blockDefaults) === JSON.stringify({ quote: { variant: "centered", surface: "subtle" } }), "the course keeps the preset's block defaults");

    const m = await call("create_course", { title: `Preset e2e micro ${run}`, format: "microlearning", lessons: [{ title: "One", blocks: [quote()] }] });
    made.push(m.id);
    const cm = await course(m.id);
    check(cm.navigation.type !== "topbar" && blocksOf(cm)[0].variant !== "centered", `another format doesn't get the course preset (${cm.navigation.type}, ${blocksOf(cm)[0].variant})`);
  }

  // The studio's New course.
  await page.goto(base + "/");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Preset e2e B ${run}`); await page.locator("label:has(input[name=template][value=blank])").click(); await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//); await page.waitForSelector(".ed-block");
  const bId = page.url().split("/courses/")[1].split(/[/?#]/)[0];
  made.push(bId);
  const cb = await course(bId);
  if (local) check(cb.navigation.type === "topbar" && cb.cover.layout === "minimal" && cb.theme.textSize === "compact", `New course in the studio starts from the preset (${cb.navigation.type}, ${cb.cover.layout}, ${cb.theme.textSize})`);
  // No org preset to bring the block defaults: give this course the same ones directly.
  else await call("set_block_defaults", { course_id: bId, block_defaults: { quote: { variant: "centered", surface: "subtle" } } });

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
  if (local) {
    await page.getByRole("tab", { name: /Training deck/ }).click();
    await page.locator("#deck-text").selectOption("large");
    await page.getByRole("button", { name: /Save training deck preset/ }).click();
    await page.getByRole("status").filter({ hasText: "Saved" }).waitFor();
    check((await call("get_format_presets")).presets.deck?.theme?.textSize === "large", "the page saves a deck preset");
    const d = await call("create_course", { title: `Preset e2e deck ${run}`, format: "deck", lessons: [{ title: "One", blocks: [] }] });
    made.push(d.id);
    check((await course(d.id)).theme.textSize === "large", "a new deck starts with it");
    await page.getByRole("button", { name: "Reset to defaults" }).click();
    await page.getByRole("status").filter({ hasText: "Reset" }).waitFor();
    check(!(await call("get_format_presets")).presets.deck, "Reset clears the deck preset");
    if (!owner) console.log("- who manages format presets skipped: the test account is not an owner");
    else {
      await page.getByRole("radio", { name: "Owners only" }).check();
      await page.getByRole("status").filter({ hasText: "Only owners" }).waitFor();
      check((await call("get_format_presets")).editors === "owners", "owners can limit who changes presets");
      await page.getByRole("radio", { name: "Owners and editors" }).check();
      let back = "";
      for (let i = 0; i < 20 && back !== "everyone"; i++) { await page.waitForTimeout(250); back = (await call("get_format_presets")).editors; }
      check(back === "everyone", `…and open them to editors again (${back}; page says "${await page.getByRole("status").last().textContent().catch(() => "")}")`);
    }
  }
} finally {
  if (local) {
    await call("update_format_preset", { format: "course", preset: null }).catch((e) => console.log("cleanup:", e.message));
    await call("update_format_preset", { format: "deck", preset: null }).catch(() => undefined);
  }
  for (const id of made) {
    const t = await call("get_course", { course_id: id }).then((c) => (c.course ?? c).title).catch(() => null);
    if (t) await call("delete_course", { course_id: id, confirm_title: t }).catch((e) => console.log("cleanup:", e.message));
  }
  await mcp.close();
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
  await browser.close();
}
