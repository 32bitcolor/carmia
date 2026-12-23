// Inline preview (MCP Apps, Phase 5 step 6). This script is a minimal MCP Apps
// host, following the 2026-01-26 spec: it reads the ui:// resource over MCP,
// renders it in a sandboxed iframe (allow-scripts only, opaque origin) under a
// CSP built solely from the resource's declared domains, answers
// ui/initialize, pushes tool-input / tool-result from a real preview_course
// call, and proxies the app's tools/call to the server (honoring visibility).
// Checks: the real player plays the course (pictures and fonts load under the
// CSP), deep link to a lesson, size, full screen, open-in-editor, and the
// text-only fallback. Needs studio :3100 + collab :3200.
// Usage: node tests/mcp-app.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };

const browser = await browserType.launch();
const page = await (await browser.newContext({ viewport: { width: 1200, height: 1000 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", String(e)));
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); // Unique names: the test server is shared.
const run = Date.now(); const tokenName = `MCP Apps e2e ${run}`; const title = `MCP Apps e2e ${run}`;
await page.fill("#t-name", tokenName); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
// The client says it supports MCP Apps (the extension capability from the spec).
const mcp = new Client({ name: "mcp-apps-e2e-host", version: "1.0.0" }, { capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } } });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

/* ------------------------------------------------------------ discovery */
const { tools } = await mcp.listTools();
const preview = tools.find((t) => t.name === "preview_course");
const data = tools.find((t) => t.name === "get_course_preview");
const uri = preview?._meta?.ui?.resourceUri;
check(uri === "ui://courseforge/course-preview.html" && preview._meta["ui/resourceUri"] === uri, `preview_course declares its UI resource (${uri})`);
check(JSON.stringify(data?._meta?.ui?.visibility) === '["app"]', "get_course_preview is app-only");
const { resources } = await mcp.listResources();
check(resources.some((r) => r.uri === uri && r.mimeType === "text/html;profile=mcp-app"), "the resource is listed with the MCP Apps mime type");
const read = await mcp.readResource({ uri });
const res = read.contents[0];
const csp = res._meta?.ui?.csp;
check(res.mimeType === "text/html;profile=mcp-app" && res.text.includes("ui/initialize") && csp?.resourceDomains?.includes(new URL(base).origin), `resource: app HTML with declared domains (${csp?.resourceDomains?.join(" ")})`);

/* ------------------------------------------------------------ a course to show */
const course = await call("create_course", {
  title,
  lessons: [
    { title: "Welcome", blocks: [
      { type: "text", variant: "heading-paragraph", content: { heading: "Hello from the preview", body: "<p>This course plays inside the chat.</p>" } },
      { type: "image", variant: "centered", content: { image: { src: "/golden/desk.jpg", alt: "A tidy desk" } } },
    ] },
    { title: "Second lesson", blocks: [{ type: "text", variant: "paragraph", content: { body: "<p>Deep-linked lesson body.</p>" } }] },
  ],
});
const outline = await call("get_course", { course_id: course.id, detail: "outline" });
const lesson2 = outline.lessons[1].id;

// Text fallback (hosts without MCP Apps) and argument checks.
const plain = await mcp.callTool({ name: "preview_course", arguments: { course_id: course.id } });
check(plain.content[0].text.includes(`Showing "${title}" (2 lessons)`) && plain.content[0].text.includes(`/courses/${course.id}`) && plain.structuredContent?.course_id === course.id, "text result: summary + editor link; structuredContent carries the ids only");
check(JSON.stringify(plain.structuredContent).length < 400, "the full course stays out of the model-visible result");
const bad = await mcp.callTool({ name: "preview_course", arguments: { course_id: course.id, lesson_id: "nope" } });
check(bad.isError && /No lesson nope/.test(bad.content[0].text), "an unknown lesson id is refused");

/* ------------------------------------------------------------ the host */
// The host is a public page (http://host.test) and the studio stands in as http://cf.test: Chrome won't let a
// sandboxed frame call localhost (Local Network Access). In production the studio is a public https origin.
const STAND_IN = "http://cf.test";
const swap = (v) => JSON.parse(JSON.stringify(v).split(base).join(STAND_IN));
for (const k of ["resourceDomains", "connectDomains"]) csp[k] = csp[k].map((d) => (d === new URL(base).origin ? STAND_IN : d));
await page.route(`${STAND_IN}/**`, async (route) => {
  const u = new URL(route.request().url());
  try {
    const r = await route.fetch({ url: base + u.pathname + u.search });
    const type = r.headers()["content-type"] ?? "";
    const body = /json|css|javascript/.test(type) ? Buffer.from((await r.text()).split(base).join(STAND_IN)) : await r.body();
    return await route.fulfill({ status: r.status(), headers: r.headers(), body });
  } catch {
    return;
  }
});
const policy = [
  "default-src 'none'",
  `script-src 'self' 'unsafe-inline' ${csp.resourceDomains.join(" ")}`,
  `style-src 'self' 'unsafe-inline' ${csp.resourceDomains.join(" ")}`,
  `img-src 'self' data: blob: ${csp.resourceDomains.join(" ")}`,
  `font-src 'self' data: ${csp.resourceDomains.join(" ")}`,
  `media-src 'self' data: ${csp.resourceDomains.join(" ")}`,
  `connect-src ${csp.connectDomains.join(" ") || "'none'"}`,
  `frame-src ${(csp.frameDomains ?? []).join(" ") || "'none'"}`,
].join("; ");
const html = res.text.replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="${policy}">`);
const toolResult = await mcp.callTool({ name: "preview_course", arguments: { course_id: course.id, lesson_id: lesson2 } });
const appVisible = new Set(tools.filter((t) => (t._meta?.ui?.visibility ?? ["model", "app"]).includes("app")).map((t) => t.name));

await page.exposeFunction("hostToolCall", async (name, args) => {
  if (!appVisible.has(name)) return { error: `Tool ${name} isn't available to apps` };
  return { result: swap(await mcp.callTool({ name, arguments: args })) };
});
const violations = [];
page.on("console", (m) => { if (/Content Security Policy|Refused to/.test(m.text())) violations.push(m.text()); });
await page.route("http://host.test/host.html", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html><body style="margin:0;background:#eee">
<iframe id="app" sandbox="allow-scripts" style="border:0;width:760px;height:200px;display:block;background:#fff"></iframe>
<script>
  window.log = [];
  const frame = document.getElementById("app");
  const post = (m) => frame.contentWindow.postMessage(m, "*");
  addEventListener("message", async (e) => {
    if (e.source !== frame.contentWindow) return;
    const m = e.data; window.log.push(m);
    if (m.method === "ui/initialize") post({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2026-01-26", hostInfo: { name: "e2e-host", version: "1" }, hostCapabilities: { openLinks: {}, serverTools: {} }, hostContext: { theme: "light", displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"], containerDimensions: { width: 760, maxHeight: 900 }, locale: "en-US" } } });
    else if (m.method === "ui/notifications/initialized") { post({ jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: window.toolArgs } }); post({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: window.toolResult }); }
    else if (m.method === "ui/notifications/size-changed") frame.style.height = m.params.height + "px";
    else if (m.method === "tools/call") { const r = await window.hostToolCall(m.params.name, m.params.arguments); post(r.error ? { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: r.error } } : { jsonrpc: "2.0", id: m.id, result: r.result }); }
    else if (m.method === "ui/open-link") post({ jsonrpc: "2.0", id: m.id, result: {} });
    else if (m.method === "ui/request-display-mode") { frame.style.width = "1200px"; frame.style.height = "1000px"; post({ jsonrpc: "2.0", id: m.id, result: { mode: m.params.mode } }); }
  });
  window.start = (html, args, result) => { window.toolArgs = args; window.toolResult = result; frame.srcdoc = html; };
</script></body></html>` }));
await page.goto("http://host.test/host.html");
await page.evaluate(([h, a, r]) => window.start(h, a, r), [html, { course_id: course.id, lesson_id: lesson2 }, toolResult]);

const app = page.frameLocator("#app");
await app.getByText("Deep-linked lesson body.").waitFor({ timeout: 30_000 });
check(true, "the real player plays the course in the sandbox, opened at the requested lesson");
const log = await page.evaluate(() => window.log);
check(log[0]?.method === "ui/initialize" && log[0].params.protocolVersion === "2026-01-26" && log.some((m) => m.method === "ui/notifications/initialized"), "handshake: ui/initialize then initialized");
check(log.some((m) => m.method === "tools/call" && m.params.name === "get_course_preview"), "the app loads the course through the app-only tool");
check(log.some((m) => m.method === "ui/notifications/size-changed" && m.params.height === 680), "inline size requested (680 px)");
const h = await page.locator("#app").evaluate((f) => f.getBoundingClientRect().height);
check(h === 680, `host sized the frame (${h}px)`);

// The cover / first lesson, with its picture, under the CSP.
const appFrame = page.frames().find((f) => f !== page.mainFrame());
await appFrame.evaluate((id) => (location.hash = `#/lesson/${id}`), outline.lessons[0].id);
await app.getByText("Hello from the preview").waitFor({ timeout: 10_000 });
const img = app.locator('img[alt="A tidy desk"]');
await img.scrollIntoViewIfNeeded(); // pictures load lazily
const loaded = await img.evaluate((el) => new Promise((ok) => (el.complete && el.naturalWidth ? ok(true) : ((el.onload = () => ok(el.naturalWidth > 0)), (el.onerror = () => ok(false)), setTimeout(() => ok(false), 8000))))).catch(() => false);
check(loaded, "pictures load from the declared domain");
const font = await app.locator("body").evaluate(() => document.fonts.check("16px Inter") || [...document.fonts].some((f) => f.status === "loaded")).catch(() => false);
check(font, "the player's fonts load");
check(violations.length === 0, `no CSP violations${violations.length ? `: ${violations.slice(0, 2).join(" | ")}` : ""}`);

// Toolbar: open in editor, full screen.
await app.getByRole("button", { name: "Open in editor" }).click();
await page.waitForFunction(() => window.log.some((m) => m.method === "ui/open-link"));
const link = (await page.evaluate(() => window.log)).find((m) => m.method === "ui/open-link");
check(link.params.url.replace(STAND_IN, base).endsWith(`/courses/${course.id}`), `Open in editor asks the host to open ${link.params.url}`);
await app.getByRole("button", { name: "Full screen" }).click();
await app.getByRole("button", { name: "Exit full screen" }).waitFor();
check((await page.evaluate(() => window.log)).some((m) => m.method === "ui/request-display-mode" && m.params.mode === "fullscreen"), "Full screen asks the host for fullscreen");

// An error result shows a message instead of a blank frame.
await page.evaluate(([h]) => window.start(h, { course_id: "x" }, { isError: true, content: [{ type: "text", text: "No course with id x." }] }), [html]);
await app.getByRole("alert").filter({ hasText: "No course with id x." }).waitFor();
check(true, "an error result is shown in the frame");

await call("delete_course", { course_id: course.id, confirm_title: title });
await mcp.close();
await page.goto(base + "/settings/connections"); await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
await browser.close();
