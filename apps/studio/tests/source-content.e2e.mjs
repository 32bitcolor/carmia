// Course source content (Rise's Source content, MCP-first): upload reference files in the editor, their text
// is extracted (Word, PDF, Excel, captions), agents read it over MCP a slice at a time, files stay private.
// Usage: node --experimental-strip-types tests/source-content.e2e.mjs [outDir]   (needs the local stack)
import AxeBuilder from "@axe-core/playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { strToU8, zipSync } from "fflate";
import { mkdirSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeDocx, makePdf } from "../../../packages/import/src/fixtures/build.ts";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? "."; mkdirSync(out, { recursive: true });
let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };

// Files to upload.
const dir = mkdtempSync(join(tmpdir(), "cf-src-"));
const files = {
  "Password policy.docx": makeDocx([{ style: "Title", text: "Password policy" }, { style: "Heading1", text: "Length" }, { text: "Passwords need at least 14 characters." }, { bullet: "Never reuse a password" }]),
  "Onboarding deck.pdf": makePdf([[["Onboarding", 24], ["Day one", 18], ["Meet your buddy at 9am.", 11]]]),
  "Interview.vtt": strToU8("WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\nWe rotate keys every 90 days.\n\n2\n00:00:05.000 --> 00:00:07.000\n<v Sam>Ask the help desk first.\n"),
  "Roster.xlsx": zipSync({
    "xl/sharedStrings.xml": strToU8('<sst><si><t>Team</t></si><si><t>Owner</t></si><si><t>Support</t></si><si><t>Ana</t></si></sst>'),
    "xl/worksheets/sheet1.xml": strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c><c r="C2"><v>42</v></c></row></sheetData></worksheet>'),
  }),
  "Town hall.mp3": new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]),
};
for (const [n, d] of Object.entries(files)) writeFileSync(join(dir, n), d);

const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
const page = await ctx.newPage();
await page.emulateMedia({ reducedMotion: "reduce" });
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); // Unique names: the test server is shared.
const run = Date.now(); const tokenName = `Sources e2e ${run}`; const title = `Sources e2e ${run}`;
await page.fill("#t-name", tokenName); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "sources-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => { const r = await mcp.callTool({ name, arguments: args }); const t = r.content.find((c) => c.type === "text")?.text ?? ""; if (r.isError) throw new Error(`${name}: ${t}`); try { return JSON.parse(t.slice(t.search(/[[{]/))); } catch { return t; } };
const fails = async (name, args, re) => { try { await call(name, args); return false; } catch (e) { return re.test(e.message); } };
const course = await call("create_course", { title, lessons: [{ title: "One", blocks: [] }] });
const other = await call("create_course", { title: `${title} other`, lessons: [{ title: "One", blocks: [] }] });

// The checks run in a try so a failure still deletes the run's courses and token (the test server is shared).
try {
// Upload in the editor.
await page.goto(`${base}/courses/${course.id}`);
await page.getByRole("button", { name: "More", exact: true }).last().click();
await page.getByRole("menuitem", { name: "Source content" }).click();
const dialog = page.getByRole("dialog", { name: "Source content" });
await dialog.getByText("No source content yet.").waitFor();
await dialog.locator('input[type="file"]').setInputFiles(Object.keys(files).map((n) => join(dir, n)));
// The status line says "Added …" when every file is in, or names the file that was refused.
const status = await dialog.getByRole("status").filter({ hasText: /\S/ });
await status.waitFor({ timeout: 60_000 });
if (!/^Added /.test(await status.innerText())) throw new Error(`upload refused: ${await status.innerText()}`);
const list = dialog.getByRole("list", { name: "Source files" });
check((await list.getByRole("listitem").count()) === 5, "five files listed");
check(await list.getByRole("listitem").filter({ hasText: "Town hall.mp3" }).getByText(/no text to extract/).isVisible(), "audio: kept, with a note that it has no text");
await list.getByRole("listitem").filter({ hasText: "Password policy.docx" }).getByRole("button", { name: "Text" }).click();
check(/at least 14 characters/.test(await dialog.getByLabel("Text of Password policy.docx").textContent()), "the Word text shows in the dialog");
let v = (await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze()).violations;
check(!v.length, `dialog: no axe violations ${v.map((x) => `${x.id} ${x.nodes[0]?.target}`)}`);
await dialog.screenshot({ path: `${out}/source-content.png` });

// Agents read it over MCP.
const srcs = await call("list_source_content", { course_id: course.id });
const by = (n) => srcs.find((s) => s.name === n);
check(srcs.length === 5 && by("Town hall.mp3").chars === 0 && by("Town hall.mp3").note && by("Password policy.docx").has_file, "list_source_content: names, characters, notes");
const docx = await call("get_source_content", { course_id: course.id, source_id: by("Password policy.docx").id });
check(/Password policy/.test(docx.text) && /Never reuse a password/.test(docx.text) && docx.next_offset === null, `get_source_content: Word text, complete (${JSON.stringify(docx.text)})`);
const pdf = await call("get_source_content", { course_id: course.id, source_id: by("Onboarding deck.pdf").id });
check(/Meet your buddy at 9am/.test(pdf.text), "PDF text extracted");
const vtt = await call("get_source_content", { course_id: course.id, source_id: by("Interview.vtt").id });
check(vtt.text === "We rotate keys every 90 days.\nAsk the help desk first.", `captions: just the spoken lines (${JSON.stringify(vtt.text)})`);
const xlsx = await call("get_source_content", { course_id: course.id, source_id: by("Roster.xlsx").id });
check(/Team\tOwner/.test(xlsx.text) && /Support\tAna\t42/.test(xlsx.text), "spreadsheet cells, row by row");
// Paging through long text.
const long = await call("add_source_content", { course_id: course.id, name: "Notes", text: "x".repeat(2500) + "END" });
const p1 = await call("get_source_content", { course_id: course.id, source_id: long.id, max_chars: 1000 });
const p3 = await call("get_source_content", { course_id: course.id, source_id: long.id, max_chars: 1000, offset: 2000 });
check(p1.text.length === 1000 && p1.next_offset === 1000 && p3.text.endsWith("END") && p3.next_offset === null, "long text comes a slice at a time");
// A course that keeps some of what a procedure requires, changes a deadline and drops a duty.
const sop = "1. Reporting\n1.1 Staff must report every lost device to security@acme.example within 24 hours.\n1.2 Never share your password with anyone, including IT.\n1.3 Managers must tell the privacy officer about any lost customer data within three days.\nOur office opened in 1998.";
const sopSrc = await call("add_source_content", { course_id: other.id, name: "Lost devices procedure", text: sop });
await call("add_blocks", { course_id: other.id, lesson_id: (await call("get_course", { course_id: other.id, detail: "outline" })).lessons[0].id, blocks: [{ type: "text", content: { heading: "Lost something?", body: "<p>Report every lost device to <strong>security@acme.example</strong> within 48 hours.</p>" } }, { type: "note", content: { body: "<p>Never share your password with anyone, not even IT.</p>" } }] });
const gaps = await call("check_against_source", { course_id: other.id, source_id: sopSrc.id });
const g0 = gaps.sources[0];
check(g0.requirements === 3 && g0.covered === 1 && g0.missing === 1 && g0.partly === 1, `check_against_source: 3 requirements, 1 covered, 1 differs, 1 missing (${JSON.stringify({ ...g0, items: undefined })})`);
check(g0.items[0].status === "missing" && /privacy officer/.test(g0.items[0].statement), "…the dropped duty comes first");
check(/“24”/.test(g0.items[1].reason) && /48 hours/.test(g0.items[1].closest.says) && !!g0.items[1].closest.block_id, `…and the changed deadline is named, with the block to fix (${g0.items[1].reason})`);
const book = await call("add_source_content", { course_id: other.id, name: "Handbook", text: `${"Our history is long and pleasant. ".repeat(4000)}\n\nDrivers must report every collision to fleet@acme.example within 2 hours.` });
const end = await call("check_against_source", { course_id: other.id, source_id: book.id });
check(end.sources[0].covered === 0 && /collision/.test(end.sources[0].items[0].statement), `…a requirement at the very end of a long document is found (${book.chars} characters)`);
check(await fails("check_against_source", { course_id: other.id, source_id: long.id }, /no source with that id/), "…another course's source can't be used");
check(await fails("get_source_content", { course_id: other.id, source_id: long.id }, /No such source file/), "a source can't be read through another course");

// Files stay private: download needs a signed-in collaborator, and nothing lands under /assets.
const dl = page.waitForEvent("download");
await list.getByRole("listitem").filter({ hasText: "Roster.xlsx" }).getByRole("link", { name: "Download Roster.xlsx" }).click();
check((await (await dl).suggestedFilename()) === "Roster.xlsx", "collaborators can download the original");
const anon = await (await browser.newContext()).request.get(`${base}/api/sources/${by("Roster.xlsx").id}`, { maxRedirects: 0 });
check([401, 404].includes(anon.status()), `signed out: no download (${anon.status()})`);

// Remove.
await list.getByRole("listitem").filter({ hasText: "Town hall.mp3" }).getByRole("button", { name: "Remove Town hall.mp3" }).click();
await list.getByRole("listitem").filter({ hasText: "Town hall.mp3" }).getByRole("button", { name: "Remove", exact: true }).click();
await dialog.getByRole("status").filter({ hasText: "Removed Town hall.mp3." }).waitFor();
check((await call("list_source_content", { course_id: course.id })).length === 5, "removed (5 left, counting the MCP notes)");
v = (await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze()).violations;
check(!v.length, `dialog after removing: no axe violations ${v.map((x) => x.id)}`);
} catch (e) {
  check(false, `stopped early: ${String(e.message ?? e).split("\n")[0]}`);
}

for (const c of [course, other]) await call("delete_course", { course_id: c.id, confirm_title: c.id === course.id ? title : `${title} other` });
await mcp.close();
await page.goto(base + "/settings/connections"); await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
await browser.close();
console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exitCode = failures ? 1 : 0;
