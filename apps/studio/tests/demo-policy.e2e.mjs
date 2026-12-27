// The player at /demo under its content security policy (deploy/nginx.conf), on a real server: the whole showcase
// course works with nothing stopped, script that got into the page doesn't run, a code block runs in the studio's
// preview, and the renderer still draws one. The policy comes from the player's own web server, so this needs a
// hosted studio (STUDIO_URL, STUDIO_EMAIL, STUDIO_PASSWORD); against a local one it says so and stops.
// Usage: node tests/demo-policy.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import sharp from "sharp";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
const stamp = Date.now().toString(36);
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const policyOf = async (path) => (await fetch(base + path)).headers.get("content-security-policy") ?? "";
const nonceOf = (p) => /script-src[^;]*'nonce-([0-9a-f]{32})'/.exec(p)?.[1];

if (/localhost|127\.0\.0\.1/.test(base) && !nonceOf(await policyOf("/demo/index.html"))) {
  console.log("local only: this server sends /demo without the player's own web server, so without its policy");
  process.exit(0);
}

const [a, b, tour] = [await policyOf("/demo/"), await policyOf("/demo/"), await policyOf("/demo/tour/")];
check(nonceOf(a) && nonceOf(b) && nonceOf(tour) && nonceOf(a) !== nonceOf(b), `every visit has a policy with a nonce of its own (${a})`);
check(!(await (await fetch(base + "/demo/tour/")).text()).includes("__CF_NONCE__"), "and the page carries it");

const browser = await browserType.launch();
/** A page that notes what its policy stops, and its errors, in every frame. */
async function watched(options = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", ...options })).newPage();
  const stopped = [], errors = [];
  await page.exposeFunction("__stopped", (w) => void stopped.push(w));
  await page.addInitScript(() => addEventListener("securitypolicyviolation", (e) => window.__stopped?.(`${location.pathname}${location.hash}: ${e.effectiveDirective} ${e.blockedURI} ${e.sourceFile}`)));
  page.on("pageerror", (e) => errors.push(String(e)));
  return { page, stopped, errors };
}

const { page: tp, stopped, errors } = await watched();
await tp.goto(`${base}/demo/tour/`);
await tp.getByRole("button", { name: /Start course/ }).click();
await tp.locator(".cf-lesson-link").first().waitFor({ state: "attached" });
const lessons = await tp.locator("a.cf-lesson-link").evaluateAll((l) => [...new Set(l.map((x) => x.getAttribute("href")))]);
let blocks = 0;
for (const href of lessons) {
  await tp.evaluate((h) => void (location.hash = h), href);
  await tp.waitForFunction((h) => document.querySelector(`a.cf-lesson-link[aria-current][href="${h}"]`), href);
  // Down the whole lesson, so blocks that load when they come into view do.
  await tp.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } });
  blocks += await tp.locator("[data-cf-block]").count();
}
check(lessons.length >= 3 && blocks >= 20, `the showcase course opens, ${lessons.length} lessons and ${blocks} blocks`);
check(stopped.length === 0, `the policy stops nothing it does${stopped.length ? `: ${stopped.join("; ")}` : ""}`);
check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join("; ")}` : ""}`);
const ran = await tp.evaluate(async () => {
  window.__ran = [];
  const div = document.createElement("div");
  div.innerHTML = '<img src="/none.png" onerror="__ran.push(1)"><iframe srcdoc="<script>parent.__ran.push(2)</' + 'script>"></iframe>';
  document.body.append(div);
  await new Promise((r) => setTimeout(r, 1000));
  return window.__ran;
});
check(ran.length === 0 && stopped.length >= 1, `script that got into the page doesn't run (${ran.length} ran, ${stopped.length} stopped)`);

const { page, stopped: inStudio } = await watched({ viewport: { width: 1400, height: 950 } });
await page.goto(base + "/login"); await page.fill("#email", email); await page.fill("#password", password); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections");
await page.fill("#t-name", `Demo policy ${stamp}`); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "demo-policy-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  return { r, json: () => JSON.parse(text.slice(text.search(/[[{]/))) };
};
const TITLE = `Demo policy e2e ${stamp}`;
const js = 'document.body.style.cssText = "margin:0;height:100vh;background:rgb(255,0,255)"; document.getElementById("out").textContent = "ran " + origin;';
const course = (await call("create_course", { title: TITLE, lessons: [{ title: "One", blocks: [{ type: "code-block", content: { title: "Try it", height: 300, html: '<p id="out">waiting</p>', css: "", js } }] }] })).json();
try {
  await page.goto(`${base}/courses/${course.id}`);
  await page.getByRole("button", { name: "Preview", exact: true }).first().click();
  const out = page.frameLocator('iframe[src^="/demo/"]').frameLocator(".cf-codeblock iframe").locator("#out");
  await out.filter({ hasText: "ran" }).waitFor({ timeout: 20_000 }).catch(() => {});
  const said = await out.textContent({ timeout: 5000 }).catch(() => "nothing");
  check(said === "ran null", `a code block runs in the studio's preview, kept apart (${said})`);
  check(inStudio.length === 0, `nothing is stopped there either${inStudio.length ? `: ${inStudio.join("; ")}` : ""}`);

  const lesson = (await call("get_course", { course_id: course.id })).json().lessons[0].id;
  const image = (await call("render_preview", { course_id: course.id, lesson_id: lesson })).r.content.find((c) => c.type === "image");
  const { data, info } = await sharp(Buffer.from(image.data, "base64")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let drawn = 0;
  for (let i = 0; i < data.length; i += info.channels) if (data[i] > 230 && data[i + 1] < 40 && data[i + 2] > 230) drawn++;
  check(drawn > 20_000, `the renderer runs it too (${drawn} pixels of what its code draws)`);
} finally {
  await call("delete_course", { course_id: course.id, confirm_title: TITLE }).catch((e) => console.log("cleanup:", e.message));
  await page.goto(`${base}/settings/connections`);
  await page.getByRole("button", { name: `Revoke Demo policy ${stamp}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click()).catch((e) => console.log("cleanup:", e.message));
  await page.waitForTimeout(500);
  await browser.close();
}
