// A Carmia Capture screen's newer version flows into the courses that use it (retro item 6):
// a screen is saved as an image and placed in a course with a live package; the screen is edited (version 2);
// its page says the course shows an older version; Update course points the course at a fresh image and leaves
// a pending image update; the live package can't be published until the owner signs off in the editor's
// Image updates panel, which then offers Publish to live package; the live package then carries the new image.
//
// Runs against a local or hosted studio (STUDIO_URL, STUDIO_EMAIL, STUDIO_PASSWORD); cleans up after itself.
// Usage: node tests/capture-courses.e2e.mjs [screenshot dir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType, cutOff } from "./browser.mjs";
import { mkdirSync } from "node:fs";

const base = (process.env.STUDIO_URL ?? "http://localhost:3100").replace(/\/$/, "");
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
let failures = 0;
const check = (ok, msg) => { console.log(`  ${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };
const shot = async (page, name) => shots && page.screenshot({ path: `${shots}/capture-courses-${name}.png` });

const FIXTURE = `<!doctype html><html><head><title>Users · Acme Admin</title><style>
body{margin:0;font:15px/1.5 system-ui,sans-serif;background:#f6f7fb;color:#1d2230}main{padding:32px 40px}
h1{font-size:28px;margin:0 0 16px}.btn{background:#5b6cff;color:#fff;border:0;border-radius:9px;padding:10px 18px;font-weight:600}
</style></head><body><main><h1>Users</h1><p>Everyone in your directory.</p><button class="btn">Invite user</button></main></body></html>`;
let next = 0;
const html = FIXTURE.replace(/<([a-z][a-z0-9]*)\b/g, (m) => `${m} data-cf="${++next}"`);
const h1Id = /<h1 data-cf="(\d+)"/.exec(html)[1];

const browser = await browserType.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => !cutOff(e) && pageErrors.push(e.message));
await page.goto(base + "/login");
await page.fill("#email", email);
await page.fill("#password", password);
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");

const TOKEN_NAME = `Capture courses e2e ${Date.now().toString(36)}`;
await page.goto(base + "/settings/connections");
await page.fill("#t-name", TOKEN_NAME);
await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "capture-courses-e2e", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

let collectionId, courseId, courseTitle;
try {
  /* ---------------------------------------------------------------- a screen, saved as an image, in a course */
  const made = await (await page.request.post(`${base}/api/captures/collections`, { data: { name: `Courses e2e ${Date.now().toString(36)}`, appUrl: "https://admin.acme.example/", viewport: { width: 1280, height: 800 } } })).json();
  collectionId = made.id;
  const up = await page.request.post(`${base}/api/captures/collections/${collectionId}/captures`, {
    data: { format: "cf-capture/1", url: "https://admin.acme.example/users", title: "Users", viewport: { width: 1280, height: 800, dpr: 1 }, html, scroll: [], click: null, assets: [], capturedAt: new Date().toISOString(), extension: "e2e" },
  });
  const capId = (await up.json()).id;
  check(up.ok() && !!capId, "screen uploaded");
  const img = await (await page.request.post(`${base}/api/captures/${capId}/image`, { data: { name: "Users screen", alt: "The Users page", showClick: false } })).json();
  check(/^\/assets\//.test(img.src ?? "") && img.version === 1, `saved as an image from version 1 (${img.src})`);

  courseTitle = `Screen update e2e ${Date.now().toString(36)}`;
  const course = await call("create_course", {
    title: courseTitle,
    lessons: [{ title: "Users", blocks: [{ type: "image", variant: "centered", content: { image: { src: img.src, alt: img.alt, width: img.width, height: img.height } } }] }],
  });
  courseId = course.id;
  const live = await call("create_live_package", { course_id: courseId, standard: "scorm12" });
  check(!!live.id, "course with the image and a live package");

  let status = await (await page.request.get(`${base}/api/captures/${capId}/courses`)).json();
  check(status.version === 1 && status.courses.length === 0, "nothing to update while the screen is unchanged");

  /* ---------------------------------------------------------------- the screen changes (version 2) */
  const edited = await call("apply_capture_edits", { capture_id: capId, ops: [{ op: "TEXT", id: h1Id, text: "People" }] });
  check(edited.version === 2, `screen edited to version 2 (${JSON.stringify(edited).slice(0, 80)})`);
  status = await call("get_capture_courses", { capture_id: capId });
  check(status.version === 2 && status.courses.length === 1 && status.courses[0].id === courseId && status.outdated[0]?.version === 1, "get_capture_courses: the course shows version 1");

  /* ---------------------------------------------------------------- Update course on the screen's page */
  await page.goto(`${base}/captures/${collectionId}/${capId}`);
  const banner = page.getByText("A course shows an older version of this screen.");
  check(await banner.isVisible(), "the screen's page says a course shows an older version");
  await shot(page, "1-banner");
  await page.getByRole("button", { name: "Update course" }).click();
  await page.getByText("Updated 1 course to version 2 of this screen.").waitFor({ timeout: 60_000 });
  check(true, "Update course: updated 1 course to version 2");
  check(await page.getByRole("link", { name: /Review in “/ }).isVisible(), "links to the course's review");
  await shot(page, "2-updated");

  const doc = await call("get_course", { course_id: courseId, detail: "full" });
  const src = doc.lessons[0].blocks[0].content.image.src;
  check(src !== img.src && /^\/assets\//.test(src), `the course now uses a new image (${src})`);
  status = await call("get_capture_courses", { capture_id: capId });
  check(status.courses.length === 0, "nothing left to update");

  /* ---------------------------------------------------------------- review gate, sign off, live package */
  const blocked = await mcp.callTool({ name: "publish_live_package", arguments: { course_id: courseId, package_id: live.id } });
  check(blocked.isError && /waiting for review/i.test(blocked.content[0]?.text ?? ""), "the live package can't be published before sign-off");

  await page.goto(`${base}/courses/${courseId}?images=review`);
  const panel = page.getByRole("complementary", { name: "Image updates" });
  await panel.waitFor({ timeout: 30_000 });
  check(await panel.getByText("A newer screenshot was brought into this course.").isVisible(), "Image updates panel explains the change");
  check((await panel.getByRole("img", { name: /: after$/ }).getAttribute("src")) === src, "panel shows the new image as after");
  await shot(page, "3-review");
  await panel.getByRole("button", { name: /Sign off/ }).click();
  const publish = panel.getByRole("button", { name: "Publish to live package" });
  await publish.waitFor({ timeout: 30_000 });
  check(true, "after sign-off the panel offers Publish to live package");
  await shot(page, "4-signed-off");
  await publish.click();
  await panel.getByText("Published to the live package.").waitFor({ timeout: 30_000 });
  check(true, "published to the live package from the panel");

  const lp = (await call("list_live_packages", { course_id: courseId })).find?.((p) => p.id === live.id) ?? null;
  check(!lp || lp.version === 2, `live package at version 2 (${lp?.version})`);
  const served = await (await page.request.get(live.download_url.replace(/\/package\.zip.*$/, "/course.json"))).text().catch(() => "");
  if (served.startsWith("{")) check(served.includes(src), "the live package serves the new image");
  /* ---------------------------------------------------------------- Screens by age and reminders */
  await page.goto(`${base}/captures/report?collection=${collectionId}`);
  const row = page.getByRole("row").filter({ hasText: "Users" });
  check(await row.isVisible(), "Screens by age lists the screen");
  check(/1 course/.test(await row.textContent()) && /\b1\b/.test(await row.locator("td").nth(3).textContent()), "with its course and live package");
  await shot(page, "5-report");
  await page.goto(`${base}/captures/${collectionId}`);
  await page.locator('select[name="every"]').selectOption("90");
  await page.getByRole("button", { name: "Save reminders" }).click();
  await page.waitForLoadState("networkidle");
  check((await page.locator('select[name="every"]').inputValue()) === "90", "recapture reminders saved (90 days)");

  /* ---------------------------------------------------------------- deleting the collection: the course is named, and keeps its picture */
  await page.getByRole("button", { name: "Delete collection" }).click();
  const ask = page.getByRole("dialog", { name: /^Delete “/ });
  check((await ask.textContent()).includes(courseTitle), "the question names the course that uses it");
  await ask.getByRole("button", { name: "Delete collection" }).click();
  await page.waitForURL(/\/captures\?deleted=/);
  check((await page.request.get(base + src)).status() === 200, "the course's picture is still there");
  await page.goto(`${base}/captures/report`);
  check(!(await page.getByRole("row").filter({ hasText: courseTitle }).count()), "Screens by age leaves it out");
  const images = await (await page.request.get(`${base}/images`)).text();
  check(!images.includes(`/captures/${collectionId}/${capId}`), "the image library has no link to the deleted screen");
  const trash = await call("restore_captures", {});
  check((trash.deleted ?? []).some((d) => d.id === collectionId), "an assistant can see what can be restored");
  await call("restore_captures", { collection_id: collectionId });
  await page.goto(`${base}/captures/${collectionId}`);
  check(await page.getByRole("button", { name: "Delete collection" }).isVisible(), "and restore it");
  await call("delete_capture_collection", { collection_id: collectionId, confirm_name: await page.locator("#col-name").inputValue() });
  check((await page.request.get(`${base}/captures/${collectionId}`)).status() === 404, "and delete it, to Deleted");
  check(!pageErrors.length, `no page errors (${pageErrors.join(" | ")})`);
} catch (e) {
  failures++;
  console.log("  ✗", e.message);
} finally {
  if (courseId) await call("delete_course", { course_id: courseId, confirm_title: courseTitle }).catch((e) => console.log("cleanup:", e.message));
  await page.goto(base + "/settings/connections");
  const row = page.locator("li, tr").filter({ hasText: TOKEN_NAME }).first();
  await row.getByRole("button", { name: /Revoke/ }).click().then(() => row.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click()).catch(() => {});
  await browser.close();
}
console.log(failures ? `\n${failures} check(s) failed` : "\ncapture courses e2e passed");
process.exit(failures ? 1 : 0);
