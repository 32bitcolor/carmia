// Rise parity Tier 2 in the editor: more authors, a lesson's own author, and the full-screen menu's picture.
// Usage: node tests/authors-menu.e2e.mjs [outDir]
import AxeBuilder from "@axe-core/playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? ".";
let failures = 0;
const run = Date.now().toString(36);
const TITLE = `Authors e2e ${run}`;
const TOKEN = `Authors e2e ${run}`;
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };
const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await page.emulateMedia({ reducedMotion: "reduce" });
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "authors-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => { const r = await mcp.callTool({ name, arguments: args }); const t = r.content.find((c) => c.type === "text")?.text ?? ""; if (r.isError) throw new Error(t); try { return JSON.parse(t.slice(t.search(/[[{]/))); } catch { return t; } };
const course = await call("create_course", { title: TITLE, lessons: [{ title: "One", blocks: [{ type: "text", content: { body: "<p>Hi</p>" } }] }, { title: "Two", blocks: [] }] });
const get = () => call("get_course", { course_id: course.id, detail: "full" });

await page.goto(`${base}/courses/${course.id}`);
await page.getByRole("button", { name: "Design", exact: true }).click();
const design = page.getByRole("complementary", { name: "Design" });
await design.getByPlaceholder("Shown on the cover and lesson headers when turned on").fill("Dana Ruiz");
await design.getByRole("button", { name: "+ Add an author" }).click();
await design.getByLabel("Author 2 name").fill("Kai Brennan");
await page.waitForTimeout(1200);
let c = await get();
check(c.author?.name === "Dana Ruiz" && c.authors?.[0]?.name === "Kai Brennan", `two authors saved (${c.author?.name}; ${c.authors?.map((a) => a.name)})`);

// Full-screen menu: the picture field appears, with the wash controls once there's a picture.
await design.getByRole("radiogroup", { name: "Menu" }).getByRole("radio", { name: "Full screen" }).click();
await design.getByText("Menu background picture").waitFor();
await design.getByText("Menu background picture").locator("..").getByLabel("Image URL").fill("https://example.com/menu.jpg");
await design.getByRole("slider", { name: "Menu wash strength" }).waitFor();
await design.getByRole("radio", { name: "Light" }).click().catch(() => design.getByRole("button", { name: "Light" }).click());
await page.waitForTimeout(1200);
c = await get();
check(c.navigation.type === "overlay" && /menu\.jpg/.test(c.navigation.overlayImage?.src) && c.navigation.overlayWash.tone === "light", "menu picture and light wash saved");
check(!/menu\.jpg/.test(c.cover.logo?.src ?? "") && !/menu\.jpg/.test(c.cover.image?.src ?? ""), `the cover image and logo are untouched (${JSON.stringify({ logo: c.cover.logo?.src, image: c.cover.image?.src })})`);
await design.getByText("Menu background picture").scrollIntoViewIfNeeded();
await design.screenshot({ path: `${out}/design-menu-picture.png` });
let v = (await new AxeBuilder({ page }).include('aside[aria-label="Design"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze()).violations;
check(!v.length, `design panel: no axe violations ${v.map((x) => x.id)}`);

// Lesson author under the lesson title.
await page.getByRole("button", { name: "Design", exact: true }).click();
const pick = page.getByLabel("Lesson author");
await pick.selectOption({ label: "Kai Brennan" });
await page.waitForTimeout(1000);
c = await get();
check(c.lessons[0].authorId === c.authors[0].id, "lesson author saved");
await pick.selectOption({ label: "All course authors" });
await page.waitForTimeout(1000);
check(!(await get()).lessons[0].authorId, "back to all authors");
v = (await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze()).violations;
check(!v.length, `editor: no axe violations ${v.map((x) => `${x.id} ${x.nodes[0]?.target}`)}`);

await call("delete_course", { course_id: course.id, confirm_title: TITLE });
await mcp.close();
await page.goto(base + "/settings/connections");
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
await browser.close();
console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exitCode = failures ? 1 : 0;
