// Phase 3 exit criterion, end to end over MCP (studio :3100, collab :3200, renderer :3300):
// import jumpcloud.com and a Claude brand skill, then brand a course in ONE call.
// Kits made here are deleted at the end. If the organization lets only owners manage brands and the account isn't
// an owner, the brand checks are skipped; locking a kit is owner-only too.
// Usage: node tests/brand.e2e.mjs [outDir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? "."; mkdirSync(out, { recursive: true });
const email = process.env.STUDIO_EMAIL ?? process.env.CF_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? process.env.CF_PASSWORD ?? "dev-password-123";
const log = (...a) => console.log(...a);
const check = (ok, msg) => { log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };

const b = await browserType.launch(); const page = await (await b.newContext()).newPage();
await page.goto(base + "/login"); await page.fill("#email", email); await page.fill("#password", password); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); // Unique names: the test server is shared.
const run = Date.now(); const tokenName = `Brand e2e ${run}`; const title = `Brand e2e ${run}`;
await page.fill("#t-name", tokenName); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();

const client = new Client({ name: "brand-e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  const i = text.search(/[[{]/);
  let data = null;
  try { data = JSON.parse(text.slice(i)); } catch {}
  return { r, text, data };
};

const kits = []; // made by this run, deleted at the end
/** Delete a kit the way a person does (there's no MCP tool for it): the kit page's More menu. */
const deleteKit = async (id) => {
  await page.goto(`${base}/brand/${id}`);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Delete kit" }).click();
  await page.waitForURL(base + "/brand");
};
const cleanUp = async () => {
  for (const id of kits) await deleteKit(id).catch((e) => check(false, `delete brand kit ${id}: ${e.message.split("\n")[0]}`));
  await client.close();
  await page.goto(base + "/settings/connections"); await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
  await b.close();
};

let t = Date.now();
const first = await client.callTool({ name: "import_brand_kit", arguments: { url: "https://jumpcloud.com" } });
if (first.isError && /Only owners can create brand kits/.test(first.content[0]?.text)) {
  console.log("- brand kit checks skipped: this organization lets only owners manage brands, and the test account is not an owner");
  await cleanUp();
  process.exit(0);
}
if (first.isError) throw new Error(`import_brand_kit: ${first.content[0]?.text}`);
const jc = JSON.parse(first.content[0].text.slice(first.content[0].text.search(/[[{]/)));
kits.push(jc.id);
log(`jumpcloud.com imported in ${((Date.now() - t) / 1000).toFixed(1)}s:`, jc.colors, jc.fonts, jc.kit.provenance.notes);
check(jc.name === "JumpCloud", "name detected");
check(jc.colors.primary === "#002b49", "primary is JumpCloud navy #002b49");
check(jc.contrast.pass, `AA: ${jc.contrast.checks} checks pass`);
check(!!jc.kit.logo.primary || !!jc.kit.logo.onDark, "logo captured");
check(jc.kit.typography.heading.intended === "Canada Type Gibson", "licensed font recorded as intended, with an open stand-in");

t = Date.now();
const skill = readFileSync(new URL("../../../packages/brand/src/fixtures/claude-brand-skill.md", import.meta.url), "utf8");
const an = (await call("import_brand_kit", { files: { "brand-guidelines/SKILL.md": skill } })).data;
kits.push(an.id);
log(`skill imported in ${((Date.now() - t) / 1000).toFixed(1)}s:`, an.colors, an.fonts);
check(an.colors.primary === "#d97757" && an.colors.secondary === "#6a9bcc" && an.colors.accent === "#788c5d", "skill colors in the right roles");
check(an.fonts.heading === "Poppins" && an.fonts.body === "Lora", "skill fonts");
check(an.kit.typography.heading.faces.length > 0 && an.kit.typography.body.faces.length > 0, "Poppins and Lora self-hosted from Google Fonts");
check(an.kit.guidance.voice.length > 0 && an.kit.guidance.dont.length > 0, "voice and don'ts extracted");
check(an.contrast.pass, "AA passes");

const face = an.kit.typography.body.faces[0].src;
const fr = await fetch(base + face);
check(fr.ok && fr.headers.get("content-type") === "font/woff2", `font served: ${face} ${fr.headers.get("content-type")}`);

const course = (await call("create_course", { title, lessons: [{ title: "One", blocks: [{ type: "text", variant: "heading-paragraph", content: { heading: "Hello", body: "<p>Body text with a <a href='#'>link</a>.</p>" } }, { type: "statement", variant: "band", style: { surface: "brand" }, content: { text: "<p>Branded band</p>" } }, { type: "button", variant: "single", content: { items: [{ label: "Go", action: { kind: "url", url: "https://example.com" } }] } }] }] })).data;
const applied = await call("apply_brand_kit", { course_id: course.id, kit_id: an.id });
check(/Applied "Anthropic"/.test(applied.text) && /Voice:/.test(applied.text), "applied in one call, voice guidance returned");
const full = (await call("get_course", { course_id: course.id, detail: "full" })).data;
check(full.theme.kit?.id === an.id && full.theme.brand.primary === "#d97757" && full.theme.fonts.length > 0, "course theme snapshot has kit ref, colors and font files");

for (const [name, args] of [["render_preview", { course_id: course.id }], ["preview_brand_kit", { kit_id: jc.id }], ["preview_brand_kit", { kit_id: an.id }]]) {
  const r = await call(name, args);
  const img = r.r.content.find((c) => c.type === "image");
  const file = `${out}/${name}-${args.kit_id ?? "course"}.jpg`;
  writeFileSync(file, Buffer.from(img.data, "base64"));
  log("saved", file);
}
// Locks: an owner locks the kit's colors; agents can't override them in a course that uses it.
const lock = await client.callTool({ name: "update_brand_kit", arguments: { kit_id: an.id, locks: ["colors"] } });
if (lock.isError && /Only an owner can lock/.test(lock.content[0]?.text)) console.log("- brand kit lock checks skipped: the test account is not an owner");
else {
  check(!lock.isError, `update_brand_kit locks the colors${lock.isError ? `: ${lock.content[0]?.text}` : ""}`);
  await call("apply_brand_kit", { course_id: course.id, kit_id: an.id });
  const blocked = await client.callTool({ name: "set_theme", arguments: { course_id: course.id, theme: { brand: { primary: "#ff0000" } } } });
  check(blocked.isError && /locked/.test(blocked.content[0].text), "locked colors can't be changed with set_theme");
  const allowed = await client.callTool({ name: "set_theme", arguments: { course_id: course.id, theme: { mode: "dark" } } });
  check(!allowed.isError, "unlocked parts (mode) still change");
  await call("update_brand_kit", { kit_id: an.id, locks: [] });
}

// The heading color: set it in the kit editor, apply the kit, and the course has it; an assistant can take it away.
await page.goto(`${base}/brand/${an.id}`);
const headings = page.getByRole("textbox", { name: "Headings hex" });
await headings.fill("#002B49"); await headings.press("Enter");
await page.frameLocator("iframe").locator(".cf-theme").first().waitFor();
const seen = () => page.frameLocator("iframe").locator(".cf-theme").first().evaluate((el) => getComputedStyle(el).getPropertyValue("--cf-fg-heading").trim());
for (let i = 0; i < 40 && (await seen()) !== "#002b49"; i++) await page.waitForTimeout(250);
check((await seen()) === "#002b49", "the kit's preview shows the heading color");
await page.screenshot({ path: `${out}/kit-heading-color.png` });
await page.getByRole("button", { name: /^Save/ }).first().click();
let kitNow;
for (let i = 0; i < 40; i++) { kitNow = (await call("get_brand_kit", { kit_id: an.id })).data; if (kitNow.colors.heading) break; await page.waitForTimeout(250); }
check(kitNow.colors.heading === "#002b49", "the kit editor saves the heading color");
await call("apply_brand_kit", { course_id: course.id, kit_id: an.id });
check((await call("get_course", { course_id: course.id, detail: "full" })).data.theme.brand.headingColor === "#002b49", "courses with the kit get its heading color");
check(!(await call("update_brand_kit", { kit_id: an.id, colors: { heading: null } })).data.colors.heading, "an assistant can put headings back to automatic");

// Claude skill export → re-import gives the same brand.
const ctx2 = await (await browserType.launch()).newContext();
const p2 = await ctx2.newPage();
await p2.goto(base + "/login"); await p2.fill("#email", email); await p2.fill("#password", password); await p2.click("button:has-text('Sign in')"); await p2.waitForURL(base + "/");
const zip = await (await p2.request.get(`${base}/api/brand/${jc.id}/export?format=skill`)).body();
writeFileSync(`${out}/jumpcloud-skill.zip`, zip);
const re = await (await p2.request.post(`${base}/api/brand/import?name=jumpcloud-brand.zip`, { headers: { "content-type": "application/zip" }, data: zip })).json();
if (re.id) kits.push(re.id);
const reKit = await call("get_brand_kit", { kit_id: re.id });
check(reKit.data.colors.primary === jc.colors.primary && reKit.data.fonts.heading === jc.fonts.heading && reKit.data.has_logo, `skill package round-trips (${zip.length} bytes): colors, fonts and logo`);
for (const f of ["dtcg", "css", "tailwind"]) check((await p2.request.get(`${base}/api/brand/${jc.id}/export?format=${f}`)).ok(), `export ${f}`);
await ctx2.browser().close();

await call("delete_course", { course_id: course.id, confirm_title: title });
await cleanUp();
