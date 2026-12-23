// Rise import fidelity, end to end: upload a real Rise export through the Import dialog, then check that the
// dialog reports nothing left out, every picture and file the course uses is served, and every scenario pose
// and continue message came across. Pair with packages/import/scripts/rise-fidelity.ts (block by block).
//
//   node tests/rise-fidelity.e2e.mjs <rise-export.zip> [screens-dir]
// Uses STUDIO_URL / STUDIO_EMAIL / STUDIO_PASSWORD (an editor is enough). Deletes the course afterward.
import { mkdirSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";

const zip = process.argv[2];
const dir = process.argv[3];
// The runners pass every script a folder for its output; this one only makes sense with a real export.
if (!zip?.endsWith(".zip")) {
  console.log("skipped: usage: node tests/rise-fidelity.e2e.mjs <rise-export.zip> [screens-dir]");
  process.exit(0);
}
if (dir) mkdirSync(dir, { recursive: true });
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };

const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 } })).newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e)));
await page.goto(base + "/login");
await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");
const TOKEN_NAME = `Rise fidelity e2e ${Date.now().toString(36)}`;
await page.goto(base + "/settings/connections");
await page.fill("#t-name", TOKEN_NAME);
await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "rise-fidelity-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
await page.goto(base + "/");
await page.waitForLoadState("networkidle");

let id;
let title = "";
try {
  await page.getByRole("button", { name: "Import", exact: true }).click();
  const d = page.getByRole("dialog", { name: "Import courses" });
  await d.locator("#import-file").setInputFiles(zip);
  await d.getByRole("button", { name: "Import", exact: true }).click();
  await d.getByRole("link", { name: "Open the course" }).or(d.getByRole("alert")).first().waitFor({ timeout: 300_000 });
  const text = (await d.textContent()) ?? "";
  id = (await d.getByRole("link", { name: "Open the course" }).getAttribute("href").catch(() => null))?.split("/").pop();
  if (dir) await page.screenshot({ path: `${dir}/rise-1-dialog.png` });
  check(!!id, `imported (${text.match(/From Rise 360[^.]*/)?.[0] ?? text.slice(0, 120)})`);
  check(!/Not imported/i.test(text) || /Not imported[^]*empty/i.test(text), "nothing left out but empty Rise blocks");
  check(!/web pictures? couldn't be copied/.test(text), "no picture left loading from another website");

  const course = await (await page.request.get(`${base}/api/courses/${id}/export?format=json`)).json();
  title = course.title;
  const blocks = course.lessons.flatMap((l) => l.blocks ?? []);
  const srcs = new Set();
  const walk = (v) => {
    if (typeof v === "string" && v.startsWith("/assets/")) srcs.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(course);
  const bad = [];
  for (const s of srcs) {
    const r = await page.request.get(base + s, { maxRedirects: 2 });
    if (!r.ok()) bad.push(`${s} ${r.status()}`);
  }
  check(srcs.size > 0 && !bad.length, `all ${srcs.size} pictures and files are served${bad.length ? `: ${bad.join(", ")}` : ""}`);
  const sc = blocks.find((b) => b.type === "scenario");
  if (sc) {
    const poses = Object.keys(sc.content.characters[0]?.images ?? {});
    check(poses.length >= 12, `scenario character has ${poses.length} poses (${poses.join(", ")})`);
  }
  const lockedRise = blocks.filter((b) => b.type === "continue" && b.content.requireCompletion);
  check(lockedRise.every((b) => b.content.hint), `locked continue buttons keep their message (${lockedRise.length})`);
  check(!pageErrors.length, `no page errors (${pageErrors.join(" | ")})`);
  if (dir && sc) {
    await page.goto(`${base}/courses/${id}`);
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: `${dir}/rise-2-editor.png` });
  }
} finally {
  if (id) {
    // Dismiss this import from the imports tray, so it doesn't sit over other tests' panels.
    await page.goto(`${base}/`).catch(() => {});
    await page
      .locator(`a[href$="/courses/${id}"]`)
      .first()
      .locator("xpath=ancestor::*[.//button[normalize-space()='Dismiss']][1]")
      .getByRole("button", { name: "Dismiss", exact: true })
      .click({ timeout: 10_000 })
      .catch(() => console.log("couldn't dismiss the import from the tray"));
    const r = await mcp.callTool({ name: "delete_course", arguments: { course_id: id, confirm_title: title } }).catch((e) => ({ isError: true, e }));
    console.log(r.isError ? `couldn't delete course ${id}` : "cleaned up the imported course");
  }
  await page.goto(base + "/settings/connections");
  await page.locator("li, tr").filter({ hasText: TOKEN_NAME }).first().getByRole("button", { name: /Revoke/ }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click()).catch(() => {});
  await mcp.close().catch(() => {});
  await browser.close();
}
process.exit(process.exitCode ?? 0);
