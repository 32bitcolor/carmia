// Translation glossaries (Rise parity, audit 2026-12-21 gap 7). MCP: create a glossary from CSV, upsert and
// remove terms, get_translation_units returns the terms a course uses, apply_translation reports text that
// doesn't follow it, XLIFF export carries the terms (Glossary module) and import is checked. UI: the glossary
// page lists it and edits a term (axe), the translations dialog offers it.
// Hosted pattern: STUDIO_URL / STUDIO_EMAIL / STUDIO_PASSWORD (local defaults); everything it creates is deleted.
// Usage: node apps/studio/tests/glossaries.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const STAMP = Date.now().toString(36);
const TOKEN = `Glossary e2e ${STAMP}`;
const TITLE = `Glossary e2e ${STAMP}`;
const GLOSSARY = `Glossary e2e ${STAMP}`;

const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "glossaries-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
const created = [];
let glossaryId = null;

try {
  /* ------------------------------------------------------------- MCP */
  const g = await call("save_translation_glossary", { name: GLOSSARY, csv: "en,fr,de,do not translate,note\nsign in,se connecter,anmelden,,The action\nAcme Cloud,,,yes,Product name\npassword,mot de passe,Passwort,,\n" });
  glossaryId = g.id;
  check(g.terms === 3 && g.source_language === "en" && g.languages.join() === "de,fr", `save_translation_glossary from CSV: 3 terms, en → de, fr (${JSON.stringify(g)})`);
  const g2 = await call("save_translation_glossary", { glossary_id: g.id, upsert: [{ term: "Password", translations: { es: "contraseña" } }, { term: "vault", translations: { fr: "coffre-fort" } }], remove: ["sign in"] });
  check(g2.terms === 3 && g2.languages.includes("es"), "upsert adds a language to an existing term and a new term; remove drops one");
  const full = await call("get_translation_glossary", { glossary_id: g.id });
  const pw = full.entries.find((e) => e.term === "password");
  check(pw?.translations.fr === "mot de passe" && pw?.translations.es === "contraseña", "get_translation_glossary: upsert merged translations of the same term (any case)");
  check((await call("list_translation_glossaries")).some((x) => x.id === g.id), "list_translation_glossaries lists it");

  const course = await call("create_course", { title: TITLE, lessons: [{ title: "Getting started", blocks: [{ type: "text", variant: "paragraph", content: { body: "<p>Open <strong>Acme Cloud</strong> and choose a strong password for your vault.</p>" } }] }] });
  created.push([course.id, TITLE]);
  const u = await call("get_translation_units", { course_id: course.id, target_language: "fr", include_labels: false, glossary_id: g.id });
  const terms = Object.fromEntries(u.glossary.terms.map((t) => [t.term, t]));
  check(terms["Acme Cloud"]?.do_not_translate && terms.password?.translation === "mot de passe" && terms.vault?.translation === "coffre-fort" && Object.keys(terms).length === 3, `get_translation_units returns the terms the course uses (${Object.keys(terms).join(", ")})`);
  const body = u.units.find((x) => x.id.endsWith("content.body"));
  const texts = Object.fromEntries(u.units.map((x) => [x.id, x.text]));
  texts[body.id] = "<p>Ouvrez <strong>Acme Nuage</strong> et choisissez un mot de passe fort pour votre coffre.</p>";
  const r = await call("apply_translation", { course_id: course.id, target_language: "fr", texts, glossary_id: g.id });
  created.unshift([r.courseId, r.title]);
  const miss = (r.glossary?.examples ?? []).map((m) => m.term).sort().join();
  check(r.glossary?.mismatches === 2 && miss === "Acme Cloud,vault", `apply_translation reports text that doesn't follow the glossary (${miss})`);

  /* ------------------------------------------------------------- XLIFF */
  const xlf = await page.request.get(`${base}/api/courses/${course.id}/xliff?lang=fr&glossary=${g.id}`);
  const xml = await xlf.text();
  check(xml.includes('xmlns:gls="urn:oasis:names:tc:xliff:glossary:2.0"') && xml.includes("<gls:translation>mot de passe</gls:translation>") && xml.includes("Don't translate."), "XLIFF export carries the glossary terms (Glossary module)");
  const fixed = xml.replace(/<segment id="s1"><source>Open (.*?)<\/source>(<target>.*?<\/target>)?<\/segment>/, (_m, rest) => `<segment id="s1"><source>Open ${rest}</source><target>Ouvrez ${rest.replace("and choose a strong password for your vault.", "et choisissez un mot de passe fort pour votre coffre-fort.")}</target></segment>`);
  const imp = await (await page.request.post(`${base}/api/courses/${course.id}/xliff?glossary=${g.id}`, { data: fixed, headers: { "content-type": "application/xliff+xml" } })).json();
  check(imp.glossary && imp.glossary.mismatches === 0, `XLIFF import checked against the glossary: none missing (${JSON.stringify(imp.glossary ?? imp.error)})`);

  /* ------------------------------------------------------------- UI */
  await page.goto(`${base}/brand/glossaries`);
  await page.getByRole("button", { name: new RegExp(GLOSSARY) }).click();
  const term = page.getByRole("textbox", { name: "vault in French (fr)" });
  check((await term.inputValue()) === "coffre-fort", "glossary page shows the term's translation in its language column");
  await term.fill("coffre");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Saved" }).waitFor();
  check((await call("get_translation_glossary", { glossary_id: g.id })).entries.find((e) => e.term === "vault")?.translations.fr === "coffre", "editing a term on the page saves it");
  const axe = await new AxeBuilder({ page }).include("main").withTags(TAGS).analyze();
  check(axe.violations.length === 0, `axe: glossary page${axe.violations.length ? ` (${axe.violations.map((v) => v.id).join(", ")})` : ""}`);

  await page.goto(`${base}/courses/${course.id}`);
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: /Language and translations/ }).click();
  const dialog = page.getByRole("dialog", { name: "Language and translations" });
  await dialog.getByLabel("Glossary", { exact: true }).selectOption(g.id);
  const href = await dialog.getByRole("link", { name: "Download XLIFF" }).getAttribute("href");
  check(href?.includes(`glossary=${g.id}`), "translations dialog: the chosen glossary goes into the XLIFF download");
} catch (e) {
  check(false, String(e?.stack ?? e));
} finally {
  for (const [id, title] of created) await call("delete_course", { course_id: id, confirm_title: title }).catch((e) => console.log("cleanup:", e.message));
  if (glossaryId) await call("delete_translation_glossary", { glossary_id: glossaryId, confirm_name: GLOSSARY }).catch((e) => console.log("cleanup:", e.message));
  await mcp.close();
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
  await browser.close();
}
