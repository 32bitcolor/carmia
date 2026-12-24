// Help-center screenshots for the Training Deck slide editor, block copy and paste, the canvas reading order,
// multi-language publishing, translation glossaries and reviewer wording suggestions (docs/help → /help/*.png in
// apps/studio/public/help). Same sizes and conventions as help-screens.mjs (1440×900, 1×, reduced motion,
// a neutral fictional look), but it needs only an editor account, so it also runs against a hosted server.
// Everything it creates has a unique name and is deleted afterwards.
// Usage: STUDIO_URL=… STUDIO_EMAIL=… STUDIO_PASSWORD=… node tests/help-screens-hosted.mjs [only,these,names]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = new URL("../public/help/", import.meta.url).pathname;
const only = process.argv[2]?.split(",");
const want = (name) => !only || only.includes(name);
mkdirSync(out, { recursive: true });
const STAMP = Date.now().toString(36);
const TOKEN = `Help screenshots ${STAMP}`;
// Hide what isn't part of the feature: Next.js's development badge and this account's own import notices.
const HIDE = 'nextjs-portal, section[aria-label="Import status"] { display: none !important; }';

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce", locale: "en-US" });
await ctx.addInitScript((css) => {
  const add = () => document.head && !document.getElementById("help-hide") && document.head.insertAdjacentHTML("beforeend", `<style id="help-hide">${css}</style>`);
  document.addEventListener("DOMContentLoaded", add);
  add();
}, HIDE);
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
const shot = async (p, name, opts = {}) => {
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}${name}.png`, ...opts });
  console.log("✓", name);
};
/** A screenshot of one element, with some breathing room. */
const shotOf = async (p, name, locator, pad = 24) => {
  await p.waitForTimeout(500);
  const r = await locator.boundingBox();
  const vp = p.viewportSize();
  const x = Math.max(0, r.x - pad);
  const y = Math.max(0, r.y - pad);
  await p.screenshot({ path: `${out}${name}.png`, clip: { x, y, width: Math.min(vp.width - x, r.width + pad * 2), height: Math.min(vp.height - y, r.height + pad * 2) } });
  console.log("✓", name);
};
/** Dialogs fade and slide in: wait until they've settled. */
const settled = (p) => p.waitForFunction(() => { const d = document.querySelector('[role="dialog"]'); return !!d && getComputedStyle(d.parentElement).opacity === "1" && getComputedStyle(d).transform === "none"; }, null, { timeout: 5000 }).catch(() => {});

await page.goto(base + "/login");
await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections");
await page.fill("#t-name", TOKEN);
await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "help-screens-hosted", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
// A neutral, fictional look (never a real organization's kit, whatever the server's default kit is).
const THEME = { preset: "meridian", brand: { primary: "#1f4e5f", accent: "#c8643b", shape: "soft" } };
const created = [];
let glossary = null;
const make = async (title, args) => {
  const c = await call("create_course", { title, theme: THEME, ...args });
  created.unshift([c.id, title]);
  return c;
};
// Titles show in the pictures, so they carry no run stamp: everything is found and deleted by its id.
const unique = (t) => t;
const text = (heading, body) => ({ type: "text", variant: "heading-paragraph", content: { heading, body } });

try {
  /* ------------------------------------------------------------------ Training Deck slide editor */
  if (want("deck-slide-editor")) {
    const T = unique("Five-minute stand-ups");
    const deck = await make(T, {
      format: "deck",
      lessons: [{
        title: "Why stand-ups drift",
        blocks: [
          { type: "statement", variant: "bold", content: { text: "<p>Five minutes keeps the team pointed the same way.</p>" }, notes: "Open with a question: when did a stand-up last run long?\n\nThen make the point." },
          { type: "text", variant: "heading", content: { heading: "Three questions" }, style: { joinNext: true } },
          { type: "list", variant: "numbered", content: { items: [{ text: "<p>What did you finish?</p>" }, { text: "<p>What's next?</p>" }, { text: "<p>What's in your way?</p>" }] }, notes: "Stress the third question: it's the reason to meet." },
          { type: "quote", content: { text: "<p>The stand-up is for the team, not for the manager.</p>", name: "Team lead" } },
          { type: "stats", content: { items: [{ value: 5, label: "minutes" }, { value: 3, label: "questions" }, { value: 0, label: "status reports" }] } },
        ],
      }],
    });
    await page.goto(`${base}/courses/${deck.id}`);
    await page.locator("[data-deck-editor]").waitFor();
    await page.getByRole("button", { name: /^Slide 3/ }).click();
    await page.waitForTimeout(800);
    await shotOf(page, "deck-slide-editor", page.locator("[data-deck-editor]"), 0);
  }

  /* ------------------------------------------------------------------ tables, empty media blocks, links */
  if (want("table-tools") || want("media-starter") || want("link-panel")) {
    const c = await make(unique("Device basics"), { lessons: [{ title: "Enrolling a device", blocks: [
      text("Before you start", "<p>Check the requirements in our setup guide.</p>"),
      { type: "table", variant: "striped", content: { caption: "What you need", header: true, rows: ["Device|Minimum version|Time", "Laptop|macOS 15 or Windows 11|10 minutes", "Phone|iOS 18 or Android 14|5 minutes", "Tablet|iPadOS 18|5 minutes"].map((r, i) => ({ id: `r${i}`, cells: r.split("|").map((x) => `<p>${x}</p>`) })) } },
      { type: "video", content: { source: "embed", src: "", title: "" } },
    ] }] });
    await page.goto(`${base}/courses/${c.id}`);
    const blocks = page.locator(".ed-blocks > .ed-block");
    await blocks.nth(2).waitFor();
    if (want("table-tools")) {
      await blocks.nth(1).getByRole("textbox", { name: "Row 3, column 1" }).click();
      await page.keyboard.press("Escape");
      await blocks.nth(1).evaluate((el) => el.scrollIntoView({ block: "start" })); // room for the menu below it
      await blocks.nth(1).getByRole("textbox", { name: "Row 3, column 1" }).hover();
      await blocks.nth(1).getByRole("button", { name: "Row 3 options" }).click();
      const menu = page.getByRole("menu");
      await menu.waitFor();
      await page.waitForTimeout(400);
      const [t, m] = [await blocks.nth(1).boundingBox(), await menu.boundingBox()];
      const x = Math.min(t.x, m.x) - 16;
      await page.screenshot({ path: `${out}table-tools.png`, clip: { x, y: Math.min(t.y - 28, m.y - 12), width: t.x + t.width + 16 - x, height: Math.max(t.y + t.height, m.y + m.height) + 16 - Math.min(t.y - 28, m.y - 12) } });
      console.log("✓ table-tools");
      await page.keyboard.press("Escape");
    }
    if (want("media-starter")) {
      await blocks.nth(2).scrollIntoViewIfNeeded();
      await page.mouse.move(5, 500);
      await shotOf(page, "media-starter", blocks.nth(2).locator(".cf-video__frame"), 16);
    }
    if (want("link-panel")) {
      await blocks.nth(0).scrollIntoViewIfNeeded();
      const words = blocks.nth(0).locator(".cf-prose [contenteditable=true], [contenteditable=true].cf-rich-edit").last();
      await words.click();
      await page.keyboard.press("End");
      await page.keyboard.press("ArrowLeft");
      for (let i = 0; i < "setup guide".length; i++) await page.keyboard.press("Shift+ArrowLeft");
      const bar = page.getByRole("toolbar", { name: "Text formatting" });
      await bar.getByRole("button", { name: "Link", exact: true }).click();
      await bar.getByRole("textbox", { name: "Web address or email" }).fill("https://example.com/setup-guide");
      await page.waitForTimeout(400);
      const [w, p] = [await words.boundingBox(), await bar.locator("form").boundingBox()];
      const b1 = await bar.boundingBox();
      const x = Math.min(w.x, b1.x) - 20;
      await page.screenshot({ path: `${out}link-panel.png`, clip: { x, y: Math.min(w.y, b1.y, p.y) - 20, width: b1.x + b1.width + 20 - x, height: Math.max(w.y + w.height, b1.y + b1.height, p.y + p.height) + 20 - Math.min(w.y, b1.y, p.y) + 20 } });
      console.log("✓ link-panel");
      await page.keyboard.press("Escape");
    }
  }

  /* ------------------------------------------------------------------ block menu, Manage blocks */
  if (want("block-menu") || want("manage-blocks-clipboard")) {
    const T = unique("Giving feedback");
    const c = await make(T, { lessons: [{ title: "The SBI model", blocks: [
      text("Situation", "<p>Start with when and where it happened, so the other person knows exactly what you mean.</p>"),
      text("Behavior", "<p>Describe what they did, not what you think of them.</p>"),
      text("Impact", "<p>Say what it led to, for you, the team or the customer.</p>"),
    ] }] });
    await page.goto(`${base}/courses/${c.id}`);
    const blocks = page.locator(".ed-blocks > .ed-block");
    await blocks.first().waitFor();
    if (want("block-menu")) {
      await blocks.nth(1).locator("[contenteditable=true]").first().click();
      await page.keyboard.press("Escape");
      await blocks.nth(1).getByRole("toolbar").getByRole("button", { name: "More block actions" }).click();
      const menu = page.getByRole("menu");
      await menu.waitFor();
      const r1 = await blocks.nth(1).boundingBox();
      const r2 = await menu.boundingBox();
      await page.waitForTimeout(400);
      const x = r1.x - 16;
      const bottom = Math.max(r1.y + r1.height, r2.y + r2.height) + 16;
      await page.screenshot({ path: `${out}block-menu.png`, clip: { x, y: r1.y - 28, width: r1.width + 32, height: bottom - r1.y + 28 } });
      console.log("✓ block-menu");
      await page.keyboard.press("Escape");
    }
    if (want("manage-blocks-clipboard")) {
      await page.getByRole("button", { name: "Manage blocks" }).click();
      const bar = page.getByRole("toolbar", { name: "Manage blocks" });
      await bar.waitFor();
      await blocks.nth(0).locator(".ed-manage-hit").click();
      await blocks.nth(1).locator(".ed-manage-hit").click();
      await page.waitForTimeout(300);
      const rb = await bar.boundingBox();
      await page.screenshot({ path: `${out}manage-blocks-clipboard.png`, clip: { x: rb.x - 16, y: rb.y - 16, width: rb.width + 32, height: 430 } });
      console.log("✓ manage-blocks-clipboard");
      await page.getByRole("button", { name: "Done" }).click();
    }
  }

  /* ------------------------------------------------------------------ canvas reading order */
  if (want("canvas-reading-order")) {
    const T = unique("Reset a password");
    const f = (x, y, w = 24, h = 12) => ({ x, y, w, h });
    const c = await make(T, { lessons: [{ title: "Three steps", blocks: [{ type: "canvas", content: { title: "Reset a password", elements: [
      { id: "intro", name: "Introduction", kind: "text", frame: f(6, 6, 60, 10), text: "<p>Three steps, in this order.</p>" },
      { id: "s1", name: "Open Settings", kind: "button", frame: f(6, 30), text: "1. Open Settings", surface: "brand" },
      { id: "s2", name: "Choose Security", kind: "button", frame: f(60, 30), text: "2. Choose Security", surface: "brand" },
      { id: "s3", name: "Reset password", kind: "button", frame: f(33, 62), text: "3. Reset password", surface: "brand" },
      { id: "arrow", name: "Arrow", kind: "line", frame: f(33, 45, 24, 6) },
      { id: "tip", name: "Tip", kind: "text", frame: f(6, 84, 60, 10), text: "<p>Tip: you'll get an email to confirm.</p>" },
    ] } }] }] });
    const blockId = (await call("get_course", { course_id: c.id, detail: "full" })).lessons[0].blocks[0].id;
    await call("update_canvas", { course_id: c.id, block_id: blockId, reading_order: ["intro", "s1", "s2", "s3", "tip"] });
    await page.goto(`${base}/courses/${c.id}`);
    await page.locator(".cf-cv__stage").first().click();
    await page.getByRole("button", { name: "Open canvas editor" }).click();
    const dlg = page.getByRole("dialog", { name: "Canvas editor" });
    await dlg.waitFor();
    await dlg.getByRole("tab", { name: "Reading order" }).click();
    await dlg.locator("[data-order-row]").first().waitFor();
    await shot(page, "canvas-reading-order");
    await page.keyboard.press("Escape");
  }

  /* ------------------------------------------------------------------ a course and two translations */
  let L = null;
  if (["publish-languages", "player-language-picker", "player-arabic", "review-suggestion", "apply-suggestion"].some(want)) {
    const T = unique("Giving great feedback");
    const c = await make(T, { lessons: [
      { title: "Why it matters", blocks: [text("Feedback is a gift", "<p>Good feedback is specific, timely and kind.</p>")] },
      { title: "The SBI model", blocks: [text("Situation, behavior, impact", "<p>Say when it happened, what they did and what it led to.</p>")] },
      { title: "Practice", blocks: [{ type: "text", variant: "paragraph", content: { body: "<p>Try it with a colleague this week.</p>" } }] },
    ] });
    const dict = {
      fr: { [T]: "Bien donner un retour", "Why it matters": "Pourquoi c'est important", "The SBI model": "Le modèle SBI", Practice: "Pratique", "Feedback is a gift": "Un retour est un cadeau", "Good feedback is specific, timely and kind.": "Un bon retour est précis, rapide et bienveillant.", "Situation, behavior, impact": "Situation, comportement, impact", "Say when it happened, what they did and what it led to.": "Dites quand c'est arrivé, ce que la personne a fait et ce que cela a entraîné.", "Try it with a colleague this week.": "Essayez avec un collègue cette semaine." },
      ar: { [T]: "تقديم ملاحظات بنّاءة", "Why it matters": "لماذا يهم ذلك", "The SBI model": "نموذج SBI", Practice: "تدريب", "Feedback is a gift": "الملاحظات هدية", "Good feedback is specific, timely and kind.": "الملاحظات الجيدة محددة وفي وقتها ولطيفة.", "Situation, behavior, impact": "الموقف والسلوك والأثر", "Say when it happened, what they did and what it led to.": "اذكر متى حدث ذلك، وماذا فعل الشخص، وإلى ماذا أدى.", "Try it with a colleague this week.": "جرّب ذلك مع زميل هذا الأسبوع." },
    };
    const labels = {
      fr: { lessonOf: "Leçon {n} sur {total}", lessonNumber: "Leçon {n}", percentComplete: "{n} % terminé", upNext: "À suivre", darkMode: "Mode sombre", lightMode: "Mode clair", reduceMotion: "Réduire les animations", startCourse: "Commencer le cours", resumeCourse: "Reprendre le cours", chooseLanguage: "Choisissez votre langue", lessonCount: "{n, plural, one {# leçon} other {# leçons}}" },
      ar: { lessonOf: "الدرس {n} من {total}", lessonNumber: "الدرس {n}", percentComplete: "اكتمل {n}٪", upNext: "التالي", darkMode: "الوضع الداكن", lightMode: "الوضع الفاتح", reduceMotion: "تقليل الحركة", startCourse: "ابدأ الدورة", resumeCourse: "تابع الدورة", chooseLanguage: "اختر لغتك", lessonCount: "{n, plural, one {درس واحد} two {درسان} few {# دروس} other {# درسًا}}" },
    };
    const tr = {};
    for (const lang of ["fr", "ar"]) {
      const u = await call("get_translation_units", { course_id: c.id, target_language: lang, include_labels: true });
      const texts = Object.fromEntries(u.units.map((x) => {
        if (x.id.startsWith("labels.")) return [x.id, labels[lang][x.id.slice(7)] ?? x.text];
        return [x.id, x.kind === "rich" ? x.text.replace(/>([^<]+)</g, (_m, s) => `>${dict[lang][s] ?? s}<`) : (dict[lang][x.text] ?? x.text)];
      }));
      const r = await call("apply_translation", { course_id: c.id, target_language: lang, texts });
      created.unshift([r.courseId, r.title]);
      tr[lang] = r;
    }
    L = { course: c, tr };
  }

  if (L && want("publish-languages")) {
    await page.goto(`${base}/courses/${L.course.id}`);
    await page.locator(".ed-blocks > .ed-block").first().waitFor();
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: /Share link/ }).click();
    const dlg = page.getByRole("dialog", { name: "Share link" });
    const g = dlg.getByRole("group", { name: "Languages" });
    await g.waitFor();
    await settled(page);
    await g.getByRole("checkbox", { name: /French/ }).check();
    await g.getByRole("checkbox", { name: /Arabic/ }).check();
    await g.scrollIntoViewIfNeeded();
    await shotOf(page, "publish-languages", g, 20);
    await dlg.getByRole("button", { name: "Close" }).click();
  }

  if (L && (want("player-language-picker") || want("player-arabic"))) {
    const link = await call("create_share_link", { course_id: L.course.id, languages: ["all"] });
    const pctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-FR", reducedMotion: "reduce" });
    // The anonymous-results notice is the share link's, not the language picker's.
    await pctx.addInitScript((css) => { const add = () => document.head && !document.getElementById("help-hide") && document.head.insertAdjacentHTML("beforeend", `<style id="help-hide">${css}</style>`); document.addEventListener("DOMContentLoaded", add); add(); }, ".cf-analytics { display: none !important; }");
    const p = await pctx.newPage();
    await p.goto(link.url);
    const dlg = p.getByRole("dialog");
    await dlg.waitFor({ timeout: 30_000 });
    await p.waitForFunction(() => [...document.querySelectorAll(".cf-langs__box")].every((el) => getComputedStyle(el).opacity === "1"));
    await p.evaluate(() => document.activeElement?.blur?.());
    if (want("player-language-picker")) await shot(p, "player-language-picker");
    await dlg.getByRole("button", { name: /Français/ }).click();
    await p.locator("html[lang=fr]").waitFor({ state: "attached" });
    await p.getByRole("button", { name: /Commencer|Start/ }).first().click();
    await p.locator(".cf-lessons").waitFor();
    await p.locator("[data-cf-language]").first().click();
    await p.getByRole("dialog").getByRole("button", { name: /العربية/ }).click();
    await p.locator("html[dir=rtl]").waitFor({ state: "attached" });
    await p.waitForTimeout(800);
    if (want("player-arabic")) await shot(p, "player-arabic");
    await pctx.close();
    await call("turn_off_share_link", { course_id: L.course.id, share_id: link.id }).catch(() => {});
  }

  if (L && (want("review-suggestion") || want("apply-suggestion"))) {
    const frId = L.tr.fr.courseId;
    const link = await call("create_review_link", { course_id: frId, title: "Relecture" });
    const rctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    await rctx.addInitScript((css) => { const add = () => document.head && !document.getElementById("help-hide") && document.head.insertAdjacentHTML("beforeend", `<style id="help-hide">${css}</style>`); document.addEventListener("DOMContentLoaded", add); add(); }, HIDE);
    const rev = await rctx.newPage();
    await rev.goto(link.url);
    await rev.fill("#r-name", "Camille Laurent");
    await rev.click("button:has-text('Start reviewing')");
    const player = rev.frameLocator('iframe[title="Course"]');
    await player.getByRole("button", { name: /Commencer|Start/ }).first().click().catch(() => {});
    const block = player.locator("[data-cf-block='text']").first();
    await block.hover();
    await block.getByRole("button", { name: /Comment on this block|Commenter/ }).click();
    await rev.getByRole("button", { name: "Suggest new wording" }).click();
    const unit = rev.locator("#r-unit");
    if (await unit.count()) {
      const body = await unit.locator("option", { hasText: /body|text/i }).first().getAttribute("value").catch(() => null);
      if (body) await unit.selectOption(body);
    }
    await rev.getByLabel("Suggested text").fill("Un bon retour est précis, opportun et bienveillant.");
    await rev.getByLabel("Why (optional)").fill("« Opportun » est plus naturel ici.");
    await rev.waitForTimeout(400);
    if (want("review-suggestion")) await shot(rev, "review-suggestion");
    await rev.getByRole("button", { name: "Post suggestion" }).click();
    await rev.locator("article", { hasText: "plus naturel" }).waitFor();
    await rctx.close();
    if (want("apply-suggestion")) {
      await page.goto(`${base}/courses/${frId}`);
      await page.getByRole("button", { name: /Comments/ }).first().click();
      const thread = page.locator('aside[aria-label="Comments"] article', { hasText: "plus naturel" });
      await thread.waitFor();
      await page.waitForTimeout(800);
      const panel = await page.locator('aside[aria-label="Comments"]').boundingBox();
      const t = await thread.boundingBox();
      await page.screenshot({ path: `${out}apply-suggestion.png`, clip: { x: panel.x, y: panel.y, width: panel.width, height: t.y + t.height + 16 - panel.y } });
      console.log("✓ apply-suggestion");
    }
  }

  /* ------------------------------------------------------------------ translation glossaries */
  if (want("translation-glossaries")) {
    // Glossary names are unique in an organization: fall back to a stamped name if this one is taken.
    const taken = (await call("list_translation_glossaries")).some((x) => x.name === "Product terms");
    glossary = { name: taken ? `Product terms ${STAMP}` : "Product terms" };
    const g = await call("save_translation_glossary", {
      name: glossary.name,
      csv: "en,de,es,fr,do not translate,note\nsign in,anmelden,iniciar sesión,se connecter,,The action (verb)\nFernwood Cloud,,,,yes,Product name\npassword,Passwort,contraseña,mot de passe,,\nvault,Tresor,bóveda,coffre-fort,,Where passwords are kept\nadmin console,Admin-Konsole,consola de administración,console d'administration,,\n",
    });
    glossary.id = g.id;
    await page.goto(`${base}/brand/glossaries`);
    await page.getByRole("button", { name: new RegExp(glossary.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).click();
    await page.waitForTimeout(400);
    await shotOf(page, "translation-glossaries", page.locator("main"), 0);
  }
} catch (e) {
  console.log("✗", e?.stack ?? e);
  process.exitCode = 1;
} finally {
  for (const [id, title] of created) await call("delete_course", { course_id: id, confirm_title: title }).catch((e) => console.log("cleanup:", e.message));
  if (glossary?.id) await call("delete_translation_glossary", { glossary_id: glossary.id, confirm_name: glossary.name }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
  await b.close();
}
