/**
 * The built extension (dist/), loaded in headless Chromium, capturing fixture pages into a stand-in
 * for Carmia's capture API. Covers the fidelity techniques end to end: page patches (fonts from
 * script, revoked blob: images, WebGL, the service-worker block), closed shadow roots (also inside a
 * frame), CSS-in-JS and constructed sheets, cross-origin frames stitched in (and a click inside one),
 * hover state, the top layer, following a tab the app opens, and the verbose-logging debug bundle.
 *
 * Run `node build.mjs` first (the `test` script does).
 */
import AxeBuilder from "@axe-core/playwright";
import { chromium, expect, test, type BrowserContext, type Page, type Worker } from "@playwright/test";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { PNG } from "pngjs";
import { renderCapture } from "@carmia/capture";

const DIST = new URL("../dist/", import.meta.url).pathname;
/** The built extension with the all-sites access a person grants on its site-access page (optional by default). */
const EXT = (() => {
  const dir = mkdtempSync(join(tmpdir(), "cf-ext-dist-"));
  cpSync(DIST, dir, { recursive: true });
  const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  m.host_permissions = ["<all_urls>"];
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(m));
  return dir;
})();
const FIX = new URL("./fixture/", import.meta.url).pathname;
const OUT = new URL("../test-results/extension/", import.meta.url).pathname;
const MIME: Record<string, string> = { ".html": "text/html", ".css": "text/css", ".png": "image/png", ".ttf": "font/ttf", ".js": "text/javascript" };

interface Upload {
  html: string;
  url: string;
  click: { cf: string; x: number; y: number } | null;
  scroll: { cf: string; x: number; y: number }[];
  assets: { sha256: string; mime: string }[];
}

const assets = new Map<string, { buf: Buffer; mime: string }>();
const uploads: Upload[] = [];
/** Recaptures received: which screen, and the new page. */
const recaptures: { id: string; upload: Upload }[] = [];
const RECAPTURE = (app: string) => [1, 2, 3].map((i) => ({ id: `cap${i}`, position: i + 2, name: `Screen ${i}`, url: app, viewport: { width: 1280, height: 800 }, kind: "web" }));
const servers: Server[] = [];
let A = 0, B = 0, C = 0;
/** The extension version the stand-in Carmia offers (older than ours unless a test says otherwise). */
let offered = "0.0.1";
let zipHits = 0;
/** Carmia is down (a proxy answers for it). */
let refuse = false;
/** The collection was deleted in Carmia: what was made instead, and what was saved where. */
let gone = false;
const made: string[] = [];
const moved: { to: string; upload: Upload }[] = [];
/** How each request to Carmia said who it was from. */
const auths: string[] = [];
let ctx: BrowserContext;
let sw: Worker;
let profile = "";

function listen(handler: (req: IncomingMessage, body: Buffer) => [number, Record<string, string>, Buffer | string], host: string): Promise<number> {
  return new Promise((res) => {
    const s = createServer((req, rsp) => {
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const [code, headers, body] = handler(req, Buffer.concat(chunks));
        rsp.writeHead(code, headers).end(body);
      });
    });
    servers.push(s);
    s.listen(0, host, () => res((s.address() as { port: number }).port));
  });
}

const file = (dir: string, path: string, swap = true): [number, Record<string, string>, Buffer | string] => {
  try {
    let body: Buffer | string = readFileSync(join(dir, path));
    if (path.endsWith(".html") && swap) body = body.toString().replaceAll("__XO__", String(B));
    return [200, { "content-type": MIME[extname(path)] ?? "application/octet-stream", "access-control-allow-origin": "*" }, body];
  } catch {
    return [404, {}, ""];
  }
};

test.beforeAll(async () => {
  B = await listen((req) => file(join(FIX, "xo"), decodeURIComponent(new URL(req.url!, "http://x").pathname)), "localhost");
  A = await listen((req) => {
    const p = new URL(req.url!, "http://x").pathname;
    return file(FIX, p === "/" ? "fidelity/index.html" : p.slice(1));
  }, "127.0.0.1");
  // A stand-in for Carmia's capture API.
  C = await listen((req, body) => {
    const u = new URL(req.url!, "http://x");
    const json = (o: unknown): [number, Record<string, string>, string] => [200, { "content-type": "application/json" }, JSON.stringify(o)];
    // As Carmia does: a token, or the sign-in this browser has.
    const signedIn = /cf_session=ada/.test(req.headers.cookie ?? "");
    if (u.pathname.startsWith("/api/captures/")) auths.push(req.headers.authorization ? "token" : signedIn ? "sign-in" : "nobody");
    if (u.pathname === "/login") return [200, { "content-type": "text/html", "set-cookie": "cf_session=ada; HttpOnly; SameSite=Lax; Path=/" }, "<!doctype html><title>Signed in</title>"];
    if (u.pathname === "/home") return [200, { "content-type": "text/html" }, '<!doctype html><title>Carmia</title><meta name="application-name" content="Carmia">'];
    if (u.pathname.startsWith("/api/captures/") && !req.headers.authorization && !signedIn) return [401, { "content-type": "application/json" }, JSON.stringify({ error: "Sign in first." })];
    if (u.pathname === "/api/captures/session") return json({ name: "Test", email: "t@example.com", org: "Org" });
    if (u.pathname === "/downloads/carmia-capture.json") return json({ version: offered });
    if (u.pathname === "/downloads/carmia-capture.zip") return (zipHits++, [200, { "content-type": "application/zip", "content-disposition": 'attachment; filename="carmia-capture.zip"' }, Buffer.from("PK\x05\x06" + "\0".repeat(18), "binary")]);
    // Deleted in Carmia (tests set `gone`): nothing can be saved to it.
    if (gone && u.pathname.startsWith("/api/captures/collections/col1")) return [404, { "content-type": "application/json" }, JSON.stringify({ error: "That collection doesn't exist any more." })];
    if (u.pathname === "/api/captures/collections" && req.method === "POST") return made.push((JSON.parse(body.toString()) as { name: string }).name), json({ id: "col2" });
    if (u.pathname === "/api/captures/collections/col2") return json({ id: "col2", name: "Fixture", count: moved.length, viewport: { width: 1280, height: 800 } });
    if (u.pathname === "/api/captures/collections/col3") return json({ id: "col3", name: "Other screens", count: 4, viewport: { width: 1280, height: 800 } });
    const to = /^\/api\/captures\/collections\/(col[23])\/captures$/.exec(u.pathname);
    if (to) {
      const plain = body[0] === 0x1f ? gunzipSync(body) : body;
      moved.push({ to: to[1]!, upload: JSON.parse(plain.toString()) as Upload });
      return json({ id: `moved${moved.length}`, position: moved.length, count: moved.length });
    }
    if (u.pathname === "/api/captures/collections/col1") {
      const want = u.searchParams.get("recapture");
      const items = RECAPTURE(`http://127.0.0.1:${A}/fidelity/slow.html`).filter((x) => want === "all" || want?.split(",").includes(x.id));
      return json({ id: "col1", name: "Fixture", count: uploads.length, viewport: { width: 1280, height: 800 }, ...(want ? { recapture: items } : {}) });
    }
    const re = /^\/api\/captures\/(cap\d)\/recapture$/.exec(u.pathname);
    if (re && req.method === "POST") {
      recaptures.push({ id: re[1]!, upload: JSON.parse(gunzipSync(body).toString()) as Upload });
      return json({ id: re[1], position: Number(re[1]!.slice(3)) + 2, waiting: true, edits: { total: 2, carried: 1, lost: [{ edit: 2 }] } });
    }
    if (u.pathname === "/api/captures/collections") return json({ collections: gone ? [{ id: "col3", name: "Other screens", count: 4 }] : [{ id: "col1", name: "Fixture", count: uploads.length }] });
    if (refuse && u.pathname.startsWith("/api/captures/")) return [503, { "content-type": "text/html" }, "<h1>Service unavailable</h1>"];
    if (u.pathname === "/api/captures/assets/check") return json({ missing: (JSON.parse(body.toString()) as { sha256: string[] }).sha256.filter((s) => !assets.has(s)) });
    if (u.pathname.startsWith("/api/captures/assets/")) {
      assets.set(u.pathname.split("/").pop()!, { buf: body, mime: String(req.headers["content-type"]) });
      return json({ ok: true });
    }
    if (u.pathname === "/api/captures/collections/col1/captures") {
      uploads.push(JSON.parse(gunzipSync(body).toString()) as Upload);
      return json({ id: `cap${uploads.length}`, position: uploads.length, count: uploads.length });
    }
    if (u.pathname.startsWith("/__asset/")) {
      const a = assets.get(u.pathname.slice(9));
      return a ? [200, { "content-type": a.mime }, a.buf] : [404, {}, ""];
    }
    if (/^\/captures\/col1(\/[\w]+)?\/recapture$/.test(u.pathname)) return [200, { "content-type": "text/html" }, "<!doctype html><title>Compare</title>"];
    if (/^\/captures\/col1\/cap\d+$/.test(u.pathname)) return [200, { "content-type": "text/html" }, "<!doctype html><title>A capture</title>"];
    if (u.pathname === "/captures/col1") return [200, { "content-type": "text/html" }, "<!doctype html><title>The collection</title>"];
    if (u.pathname === "/captures/col1/capture") {
      const again = u.searchParams.get("recapture");
      return [200, { "content-type": "text/html" }, `<!doctype html><title>Start</title><form>${again ? `<input type="hidden" data-cf-recapture value="${again}">` : ""}<input data-cf-capture-url><button type="button" data-cf-capture-start>Start capturing</button></form>`];
    }
    if (u.pathname === "/__viewer") return [200, { "content-type": "text/html" }, `<!doctype html><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%;display:block}</style><iframe sandbox="allow-same-origin" title="capture"></iframe>`];
    return [404, {}, ""];
  }, "127.0.0.1");
  mkdirSync(OUT, { recursive: true });
  profile = mkdtempSync(join(tmpdir(), "cf-ext-"));
  ctx = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: true,
    viewport: { width: 1280, height: 800 },
    acceptDownloads: true,
    args: ["--host-resolver-rules=MAP web.carmia.io 127.0.0.1:9", `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
  await sw.evaluate((server) => chrome.storage.local.set({ connection: { server, token: "cf_test", user: { name: "Test", email: "t@example.com", org: "Org" } } }), `http://127.0.0.1:${C}`);
});

test.afterAll(async () => {
  await ctx?.close();
  for (const s of servers) s.close();
  rmSync(profile, { recursive: true, force: true });
});

/** One of the extension's own pages. */
async function own(path: string, width = 340, height = 700) {
  const p = await ctx.newPage();
  await p.setViewportSize({ width, height });
  await p.goto(sw.url().replace("background.js", path));
  return p;
}
const axe = async (p: Page) => (await new AxeBuilder({ page: p }).options({ rules: { "label-content-name-mismatch": { enabled: true } } }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);

const settings = (s: Record<string, unknown>) => sw.evaluate((s) => chrome.storage.local.set({ settings: s }), s);

/** Start a session in the page's tab from Carmia's start page (the bridge), then open the app there. */
async function startSession(page: Page, url: string) {
  await page.goto(`http://127.0.0.1:${C}/captures/col1/capture`);
  await page.locator("html[data-cf-capture-extension]").waitFor({ state: "attached" });
  await page.fill("[data-cf-capture-url]", url);
  await page.click("[data-cf-capture-start]");
  await page.waitForURL(url);
  await page.locator("carmia-capture-bar").waitFor({ state: "attached" });
}

async function finish() {
  await sw.evaluate(() => chrome.storage.local.remove("session"));
}

async function waitUpload(n: number) {
  await expect.poll(() => uploads.length, { timeout: 20_000 }).toBeGreaterThanOrEqual(n);
  return uploads[n - 1]!;
}

/** Render an upload the way Carmia shows captures, in a fresh page. */
async function view(u: Upload, prep?: string): Promise<Page> {
  const viewer = await ctx.newPage();
  await viewer.goto(`http://127.0.0.1:${C}/__viewer`);
  const html = renderCapture(u.html, { assetUrl: (h) => `http://127.0.0.1:${C}/__asset/${h}`, assetOrigin: `http://127.0.0.1:${C}` });
  await viewer.evaluate(async ({ html, prep }) => {
    const f = document.querySelector("iframe")!;
    await new Promise<void>((res) => {
      f.onload = () => res();
      f.srcdoc = html;
    });
    const d = f.contentDocument!;
    if (prep) d.querySelector(prep)?.setAttribute("data-cf-hover", "");
    await d.fonts.ready;
    await Promise.all(Array.from(d.images, (i) => (i.complete ? null : new Promise((r) => (i.onload = i.onerror = r)))));
  }, { html, prep });
  await viewer.waitForTimeout(300);
  return viewer;
}

/** A screenshot of the page without the capture bar (never part of a capture). */
async function shot(page: Page) {
  await page.evaluate(() => document.querySelector("carmia-capture-bar")?.setAttribute("style", "display:none"));
  const png = await page.screenshot();
  await page.evaluate(() => document.querySelector("carmia-capture-bar")?.removeAttribute("style"));
  return png;
}

const inFrame = (v: Page, js: string) => v.evaluate((js) => new Function("d", js)(document.querySelector("iframe")!.contentDocument), js);

function diffRatio(a: Buffer, b: Buffer, name: string): number {
  const pa = PNG.sync.read(a), pb = PNG.sync.read(b);
  const out = new PNG({ width: pa.width, height: pa.height });
  let bad = 0;
  for (let i = 0; i < pa.data.length; i += 4) {
    const d = Math.max(Math.abs(pa.data[i]! - pb.data[i]!), Math.abs(pa.data[i + 1]! - pb.data[i + 1]!), Math.abs(pa.data[i + 2]! - pb.data[i + 2]!));
    const off = d > 48;
    if (off) bad++;
    out.data[i] = off ? 255 : pa.data[i]! / 3; out.data[i + 1] = off ? 0 : pa.data[i + 1]! / 3; out.data[i + 2] = off ? 0 : pa.data[i + 2]! / 3; out.data[i + 3] = 255;
  }
  writeFileSync(OUT + name + "-original.png", a);
  writeFileSync(OUT + name + "-capture.png", b);
  writeFileSync(OUT + name + "-diff.png", PNG.sync.write(out));
  return bad / (pa.width * pa.height);
}

test.describe.configure({ mode: "serial" });

test("the background worker starts without errors, and knows the session's tab from the start", async () => {
  await expect.poll(() => sw.evaluate(async () => JSON.stringify((await chrome.storage.local.get("log")).log ?? []))).toContain("Installed");
  expect(await sw.evaluate(async () => JSON.stringify((await chrome.storage.local.get("log")).log))).not.toContain("Unexpected error");
});

test("page patches, frames and states: the capture renders like the page", async () => {
  await settings({});
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/`);
  // The session's scripts apply from the next page load on: reload, as after navigating in the app.
  await page.reload();
  await page.locator("body[data-ready]").waitFor({ state: "attached" });
  await page.locator("carmia-capture-bar").waitFor({ state: "attached" });
  await expect(page.locator("#sw")).toHaveText("service worker: blocked");
  // Session-only header rules and page scripts are in place.
  const rules = (await sw.evaluate(() => chrome.declarativeNetRequest.getSessionRules())) as { id: number }[];
  expect(rules.map((r) => r.id).sort()).toEqual([7101, 7102]);
  const scripts = (await sw.evaluate(() => chrome.scripting.getRegisteredContentScripts())) as { id: string; matches?: string[] }[];
  expect(scripts.map((s) => s.id).sort()).toEqual(["carmia-bridge", "carmia-frames", "carmia-patches"]);
  expect(scripts.find((s) => s.id === "carmia-patches")!.matches!.sort()).toEqual(["http://127.0.0.1/*", "http://localhost/*"]);
  await page.evaluate(() => document.fonts.ready);
  await page.hover("#hov");
  await page.waitForTimeout(300);
  const original = await shot(page);
  const n = uploads.length;
  await page.keyboard.press("Alt+Shift+C");
  const u = await waitUpload(n + 1);
  writeFileSync(OUT + "fidelity.html", u.html);

  // What's in the capture.
  expect(u.html).not.toMatch(/blob:/); // revoked blob: image copied
  expect(u.html).toMatch(/@font-face\{font-family:"ScriptFont";src:url\("cf-asset:[0-9a-f]{64}"\)/);
  expect(u.html).toContain("Closed shadow content");
  expect(u.html).toContain("Closed root in a frame");
  expect(u.html).toMatch(/\.cssinjs[^{]*\{[^}]*color: rgb\(184, 69, 43\)/);
  expect(u.html).toMatch(/\.adopted \{[^}]*rgb\(237, 231, 255\)/);
  expect(u.html).toMatch(/\.hov:hover, :is\(\.hov\[data-cf-hover\]\)/);
  expect(u.html).toMatch(/<div data-cf="\d+" class="hov" id="hov" data-cf-hover>/);
  expect(u.html).toMatch(/id="anim" style="opacity:\s*0\.4;?"/);
  expect(u.html).toContain("Inside a cross-origin frame"); // stitched in (escaped inside srcdoc)
  expect(u.html).not.toContain("data-cf-crossorigin");
  // Ids stay unique across stitched frames.
  const ids = [...u.html.matchAll(/data-cf=(?:"|(?:&amp;)*&quot;)(\d+)/g)].map((m) => m[1]);
  expect(new Set(ids).size).toBe(ids.length);

  // How it renders.
  const v = await view(u, "#hov2");
  const r = await inFrame(v, `
    const img = d.getElementById("blobimg"), font = d.getElementById("sf");
    const frame = d.getElementById("xo").contentDocument;
    const gl = d.querySelector("img[data-cf-canvas]");
    const c = document.createElement("canvas"); c.width = 4; c.height = 4; const x = c.getContext("2d"); x.drawImage(gl, 0, 0, 4, 4);
    return {
      blob: img.naturalWidth,
      font: d.fonts.check("28px ScriptFont"),
      frame: frame && frame.getElementById("xotext") ? frame.getElementById("xotext").textContent : null,
      hov: getComputedStyle(d.getElementById("hov")).backgroundColor,
      hov2: getComputedStyle(d.getElementById("hov2")).backgroundColor,
      gl: Array.from(x.getImageData(1, 1, 1, 1).data),
    };`) as { blob: number; font: boolean; frame: string | null; hov: string; hov2: string; gl: number[] };
  expect(r.blob).toBeGreaterThan(0); // the revoked blob: image loads
  expect(r.font).toBe(true);
  expect(r.frame).toBe("Inside a cross-origin frame");
  expect(r.hov).toBe("rgb(0, 128, 0)");
  expect(r.hov2).toBe("rgb(0, 0, 200)"); // the editor's Force hover
  expect(r.gl[0]).toBeGreaterThan(200); // WebGL pixels kept
  expect(r.gl[1]).toBeLessThan(60);
  // Pixels: the force-hovered #hov2 is the only intended difference; mask it.
  await inFrame(v, `d.getElementById("hov2").removeAttribute("data-cf-hover")`);
  await v.waitForTimeout(100);
  const ratio = diffRatio(original, await v.screenshot(), "fidelity");
  console.log(`fidelity pixels off: ${(ratio * 100).toFixed(3)}%`);
  expect(ratio).toBeLessThan(0.01);
  await v.close();

  // A click inside the cross-origin frame: captured before the click, anchored inside the frame.
  await page.frameLocator("#xo").locator("#xobtn").click();
  const c = await waitUpload(n + 2);
  expect(c.click).not.toBeNull();
  const anchor = new RegExp(`data-cf=(?:&amp;)*&quot;${c.click!.cf}&quot; id=(?:&amp;)*&quot;xobtn`);
  expect(c.html).toMatch(anchor);
  const box = await page.locator("#xo").boundingBox();
  expect(c.click!.x).toBeGreaterThan(box!.x);
  expect(c.click!.y).toBeGreaterThan(box!.y);

  // A click inside the same-origin frame anchors there too (after the bar's double-click guard).
  await page.waitForTimeout(400);
  await page.frameLocator("#so").locator("b").click();
  const d = await waitUpload(n + 3);
  expect(d.click).not.toBeNull();
  expect(d.html).toMatch(new RegExp(`data-cf=(?:&amp;)*&quot;${d.click!.cf}&quot;>Same-origin frame`));
  await finish();
  // Ending the session removes the rules and the page scripts.
  await expect.poll(async () => ((await sw.evaluate(() => chrome.declarativeNetRequest.getSessionRules())) as unknown[]).length).toBe(0);
  await expect.poll(async () => ((await sw.evaluate(() => chrome.scripting.getRegisteredContentScripts())) as { id: string }[]).map((s) => s.id)).toEqual(["carmia-bridge"]);
  await page.close();
});

test("two quick clicks in different places are two captures; a double click is one", async () => {
  await settings({});
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/index.html`);
  await page.waitForTimeout(800);
  const center = async (sel: string) => {
    const b = (await page.locator(sel).boundingBox())!;
    return [b.x + b.width / 2, b.y + b.height / 2] as const;
  };
  const one = await center("#agree"), two = await center("h1");
  let n = uploads.length;
  await page.mouse.click(...one);
  await page.mouse.click(...two);
  await waitUpload(n + 2);
  await page.waitForTimeout(800);
  expect(uploads.length).toBe(n + 2);
  n = uploads.length;
  await page.mouse.dblclick(...two);
  await waitUpload(n + 1);
  await page.waitForTimeout(800);
  expect(uploads.length).toBe(n + 1);
  await finish();
  await page.close();
});

test("a click on a page that's still loading waits for it, captures the loaded screen, then clicks", async () => {
  await settings({});
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/fidelity/slow.html`);
  await page.waitForTimeout(800); // let the freshly opened page settle
  const n = uploads.length;
  await page.click("#go"); // a settled page: captured at once, before the click
  const a = await waitUpload(n + 1);
  expect(a.html).not.toMatch(/<div[^>]*class="spinner"/);
  await expect(page.locator(".spinner")).toBeVisible();
  const t0 = Date.now();
  await page.click("#other"); // the spinner is up: this click is held
  expect(await page.locator("#count").textContent()).toBe("0"); // not handed on yet
  const b = await waitUpload(n + 2);
  expect(Date.now() - t0).toBeGreaterThan(700);
  expect(b.html).toContain("Quarterly report"); // the loaded screen
  expect(b.html).not.toMatch(/<div[^>]*class="spinner"/);
  await expect(page.locator("#count")).toHaveText("1"); // then the click went through, once
  expect(b.click).not.toBeNull();
  await finish();
  await page.close();
});

/** Run a function in the capture bar's closed shadow root (through the DevTools protocol, which can reach it). */
async function inBar<T>(page: Page, fn: string): Promise<T> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { root } = (await cdp.send("DOM.getDocument", { depth: -1, pierce: true })) as { root: { nodeName: string; children?: unknown[]; shadowRoots?: unknown[]; backendNodeId: number } };
    type N = typeof root;
    const find = (n: N): N | null => {
      if (n.nodeName === "CARMIA-CAPTURE-BAR") return (n.shadowRoots?.[0] as N) ?? null;
      for (const k of [...((n.children ?? []) as N[]), ...((n.shadowRoots ?? []) as N[])]) {
        const f = find(k);
        if (f) return f;
      }
      return null;
    };
    const sr = find(root);
    if (!sr) throw new Error("no capture bar");
    const { object } = (await cdp.send("DOM.resolveNode", { backendNodeId: sr.backendNodeId })) as { object: { objectId: string } };
    const r = (await cdp.send("Runtime.callFunctionOn", { objectId: object.objectId, functionDeclaration: `function(){ return (${fn})(this); }`, returnByValue: true })) as { result: { value: T } };
    return r.result.value;
  } finally {
    await cdp.detach().catch(() => {});
  }
}
const barText = (page: Page) => inBar<string>(page, `(r) => [...r.querySelectorAll(".wrap, .scrim")].map((e) => e.textContent).join(" ").replace(/\\s+/g, " ")`);
const readRun = () => sw.evaluate(async () => ((await chrome.storage.local.get("session")).session as { recapture?: { index: number; done: { id: string }[]; skipped: string[] } } | undefined)?.recapture);

test("recapture: each screen is taken again in order (or skipped), then Finish opens the comparison", async () => {
  await settings({});
  const page = await ctx.newPage();
  const app = `http://127.0.0.1:${A}/fidelity/slow.html`;
  await page.goto(`http://127.0.0.1:${C}/captures/col1/capture?recapture=cap1,cap2,cap3`);
  await page.locator("html[data-cf-capture-extension]").waitFor({ state: "attached" });
  await page.fill("[data-cf-capture-url]", app);
  await page.click("[data-cf-capture-start]");
  await page.waitForURL(app);
  await page.locator("carmia-capture-bar").waitFor({ state: "attached" });
  expect(await readRun()).toMatchObject({ index: 0, done: [], skipped: [] });
  await expect.poll(() => barText(page)).toMatch(/Recapturing screen 3 \(1 of 3\)/);
  expect(await inBar<string>(page, `(r) => r.querySelector(".snap").textContent`)).toBe("Recapture");
  const n = uploads.length;
  await page.waitForTimeout(700);
  await page.keyboard.press("Alt+Shift+C");
  await expect.poll(() => recaptures.length).toBe(1);
  expect(recaptures[0]!.id).toBe("cap1");
  expect(recaptures[0]!.upload.html).toContain("Load the report");
  expect(uploads.length).toBe(n); // not a new screen
  await expect.poll(() => barText(page)).toMatch(/Screen 3 recaptured.*1 of 2 edits carried over; 1 couldn't be/);
  await expect.poll(() => barText(page)).toMatch(/Recapturing screen 4 \(2 of 3\)/);
  // Skip screen 4: on to screen 5 (its page opens).
  await inBar(page, `(r) => [...r.querySelectorAll("button")].find((b) => b.textContent === "Skip").click()`);
  await expect.poll(async () => (await readRun())?.index).toBe(2);
  await page.locator("carmia-capture-bar").waitFor({ state: "attached" });
  await expect.poll(() => barText(page).catch(() => "")).toMatch(/Recapturing screen 5 \(3 of 3\)/);
  await page.waitForTimeout(700);
  await page.keyboard.press("Alt+Shift+C");
  await expect.poll(() => recaptures.map((r) => r.id).join()).toBe("cap1,cap3");
  expect(await readRun()).toMatchObject({ index: 3, skipped: ["cap2"], done: [{ id: "cap1" }, { id: "cap3" }] });
  await expect.poll(() => barText(page)).toMatch(/2 screens recaptured.*Select Finish to compare them/);
  // Nothing left: another capture is refused, not added.
  await page.waitForTimeout(700);
  await page.keyboard.press("Alt+Shift+C");
  await expect.poll(() => barText(page)).toMatch(/Every screen is done/);
  expect(recaptures).toHaveLength(2);
  // Finish: back to Carmia, on the collection's recapture review.
  await inBar(page, `(r) => r.querySelector('[data-k="finish"]').click()`);
  await page.waitForURL(`http://127.0.0.1:${C}/captures/col1/recapture`);
  await page.close();
});

test("the top layer: a modal dialog and an open popover", async () => {
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/fidelity/layers.html`);
  await page.mouse.move(5, 795);
  const original = await shot(page);
  const n = uploads.length;
  await page.keyboard.press("Alt+Shift+C");
  const u = await waitUpload(n + 1);
  expect(u.html).toMatch(/<dialog[^>]* open[^>]* data-cf-modal/);
  expect(u.html).toMatch(/data-cf-backdrop/);
  expect(u.html).toMatch(/data-cf-popover-open/);
  const v = await view(u);
  const ratio = diffRatio(original, await v.screenshot(), "layers");
  console.log(`top layer pixels off: ${(ratio * 100).toFixed(3)}%`);
  expect(ratio).toBeLessThan(0.01);
  await v.close();
  await finish();
  await page.close();
});

test("a tab the app opens is followed, and closing it comes back", async () => {
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/`);
  const [tab] = await Promise.all([ctx.waitForEvent("page"), page.click("#popup")]);
  await tab.waitForLoadState();
  await tab.locator("carmia-capture-bar").waitFor({ state: "attached", timeout: 10_000 });
  await expect(page.locator("carmia-capture-bar")).toHaveCount(0);
  const n = uploads.length;
  await tab.keyboard.press("Alt+Shift+C");
  const u = await waitUpload(n + 1);
  expect(u.url).toContain("/fidelity/popup.html");
  expect(u.html).toContain("A tab the app opened");
  await tab.close();
  await page.locator("carmia-capture-bar").waitFor({ state: "attached", timeout: 10_000 });
  const s = (await sw.evaluate(() => chrome.storage.local.get("session"))) as { session?: { tabId: number } };
  expect(s.session).toBeTruthy();
  await finish();
  await page.close();
});

test("capturing moves to another tab and back, and Finish leaves that tab alone", async () => {
  const one = await ctx.newPage();
  await startSession(one, `http://127.0.0.1:${A}/fidelity/popup.html`);
  const two = await ctx.newPage();
  await two.goto(`http://localhost:${B}/second.html`);
  const n = uploads.length;
  const bar = (p: Page) => p.locator("carmia-capture-bar");
  const press = (p: Page, sel: string) => inBar(p, `(r) => r.querySelector(${JSON.stringify(sel)})?.click()`);
  const pickTab = async (p: Page, title: string) => {
    await press(p, '[data-k="tabs"]');
    await expect.poll(() => inBar<string[]>(p, `(r) => [...r.querySelectorAll(".item.tab:not(:disabled) .t")].map((e) => e.textContent)`)).toContain(title);
    await inBar(p, `(r) => [...r.querySelectorAll(".item.tab")].find((e) => e.querySelector(".t").textContent === ${JSON.stringify(title)}).click()`);
  };
  await one.bringToFront();
  await press(one, '[data-k="tabs"]');
  await expect.poll(() => barText(one)).toContain("Second site");
  await one.screenshot({ path: OUT + "bar-tabs.png" });
  await press(one, '[data-k="tabs"]');
  await pickTab(one, "Second site");
  await bar(two).waitFor({ state: "attached", timeout: 10_000 });
  await expect(bar(one)).toHaveCount(0);
  expect(await two.evaluate(() => document.visibilityState)).toBe("visible");
  await two.keyboard.press("Alt+Shift+C");
  const u = await waitUpload(n + 1);
  expect(u.html).toContain("Another website");
  // The tab it left does nothing any more, even clicked.
  await one.bringToFront();
  await one.locator("body").click();
  await one.waitForTimeout(600);
  expect(uploads.length).toBe(n + 1);

  // Back again: one bar, and each capture is taken once.
  await two.bringToFront();
  const first = await one.title();
  await pickTab(two, first);
  await bar(one).waitFor({ state: "attached", timeout: 10_000 });
  await expect(bar(two)).toHaveCount(0);
  await one.keyboard.press("Alt+Shift+C");
  await waitUpload(n + 2);
  await one.waitForTimeout(1200);
  expect(uploads.length).toBe(n + 2);

  // From the popup, on a tab that isn't the captured one.
  const p = await ctx.newPage();
  await p.goto(sw.url().replace("background.js", "popup.html"));
  await expect(p.locator("#running-where")).toContainText("You're capturing another tab");
  await expect(p.locator("#use-this-tab")).toBeHidden(); // the popup's own page can't be captured
  await expect(p.locator("#show-captured")).toBeVisible();
  await p.screenshot({ path: OUT + "popup-other-tab.png" });
  const twoId = await sw.evaluate(async () => (await chrome.tabs.query({})).find((t) => t.title === "Second site")!.id!);
  expect(await p.evaluate((id) => chrome.runtime.sendMessage({ type: "use-tab", tabId: id }), twoId)).toEqual({ ok: true });
  await bar(two).waitFor({ state: "attached", timeout: 10_000 });
  // One of the browser's own pages is refused, and capturing stays where it is.
  const mine = await p.evaluate(async () => (await chrome.tabs.getCurrent())!.id!);
  expect(await p.evaluate((id) => chrome.runtime.sendMessage({ type: "use-tab", tabId: id }), mine)).toMatchObject({ ok: false, error: expect.stringMatching(/browser's own pages/) });
  await p.close();

  // Closing the tab it moved to comes back to the one before; Finish brings the tab it began in back to Carmia.
  await press(two, '[data-k="finish"]');
  await one.waitForURL(new RegExp(`:${C}/captures/col1`), { timeout: 10_000 });
  expect(two.url()).toContain(`localhost:${B}`);
  await expect(bar(two)).toHaveCount(0);
  await one.close();
  await two.close();
});

test("captures can be looked at closely from the bar, and opened in a new tab", async () => {
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/`);
  await page.bringToFront();
  const n = uploads.length;
  await page.keyboard.press("Alt+Shift+C");
  await waitUpload(n + 1);
  await expect.poll(() => barText(page), { timeout: 10_000 }).toContain("Captured");
  await inBar(page, `(r) => r.querySelector('[data-k="list"]').click()`);
  const size = (sel: string) => inBar<number[] | null>(page, `(r) => { const c = r.querySelector(${JSON.stringify(sel)}); return c ? [c.width, Math.round(c.getBoundingClientRect().width)] : null; }`);
  // At least two picture pixels for each one shown.
  await expect.poll(() => size(".items canvas.thumb"), { timeout: 10_000 }).toEqual([480, 160]);
  await page.screenshot({ path: OUT + "bar-captures.png" });
  await inBar(page, `(r) => r.querySelector(".item").click()`);
  await expect.poll(async () => (await size(".detail canvas.big"))?.[0], { timeout: 10_000 }).toBeGreaterThanOrEqual(1280);
  const [pixels, shown] = (await size(".detail canvas.big")) as [number, number];
  expect(shown).toBeGreaterThan(800);
  expect(pixels).toBeGreaterThanOrEqual(shown);
  const box = await inBar<{ left: number; right: number; top: number }>(page, `(r) => { const b = r.querySelector(".detail-panel").getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top }; }`);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(1280);
  await page.screenshot({ path: OUT + "bar-capture-detail.png" });
  const [tab] = await Promise.all([ctx.waitForEvent("page"), inBar(page, `(r) => r.querySelector(".detail .btn.open").click()`)]);
  await expect.poll(() => tab.url()).toContain(`:${C}/captures/col1/cap${uploads.length}`);
  // Looking at one doesn't move or end the session.
  await expect(tab.locator("carmia-capture-bar")).toHaveCount(0);
  await expect(page.locator("carmia-capture-bar")).toHaveCount(1);
  await tab.close();
  await finish();
  await page.close();
});

test("a preview that's slow to arrive shows in a list that's already open", async () => {
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/`);
  await page.bringToFront();
  await sw.evaluate(() => {
    const g = globalThis as unknown as { __grab: typeof chrome.tabs.captureVisibleTab };
    g.__grab = chrome.tabs.captureVisibleTab.bind(chrome.tabs);
    chrome.tabs.captureVisibleTab = (async (...a: Parameters<typeof g.__grab>) => (await new Promise((r) => setTimeout(r, 2500)), g.__grab(...a))) as unknown as typeof chrome.tabs.captureVisibleTab;
  });
  const n = uploads.length;
  await page.keyboard.press("Alt+Shift+C");
  await waitUpload(n + 1);
  await inBar(page, `(r) => r.querySelector('[data-k="list"]').click()`);
  const has = (sel: string) => inBar<boolean>(page, `(r) => !!r.querySelector(${JSON.stringify(sel)})`);
  await expect.poll(() => has(".items .thumb.ph")).toBe(true);
  await expect.poll(() => has(".items canvas.thumb"), { timeout: 10_000 }).toBe(true);
  await sw.evaluate(() => void (chrome.tabs.captureVisibleTab = (globalThis as unknown as { __grab: typeof chrome.tabs.captureVisibleTab }).__grab));
  await finish();
  await page.close();
});

test("a refused thumbnail costs only that one; without access they stop, until it's given", async () => {
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/`);
  await page.bringToFront();
  type G = { __grab: typeof chrome.tabs.captureVisibleTab; __has: typeof chrome.permissions.contains; __tries: number };
  /** Chrome's answer to the next pictures: refused with this message, or allowed. */
  const answer = (refusal: string | null) =>
    sw.evaluate((refusal) => {
      const g = globalThis as unknown as G;
      g.__grab ??= chrome.tabs.captureVisibleTab.bind(chrome.tabs);
      g.__tries = 0;
      chrome.tabs.captureVisibleTab = (async (...a: Parameters<typeof g.__grab>) => {
        g.__tries++;
        if (refusal) throw new Error(refusal);
        return g.__grab(...a);
      }) as unknown as typeof chrome.tabs.captureVisibleTab;
    }, refusal);
  const tries = () => sw.evaluate(() => (globalThis as unknown as G).__tries);
  const kept = () => sw.evaluate(async () => Object.keys(await chrome.storage.session.get(null)).filter((k) => k.startsWith("thumbs:")).length);
  const thumbs = () => sw.evaluate(async () => ((await chrome.storage.local.get("session")).session as { thumbs?: boolean }).thumbs);
  const capture = async () => {
    const n = uploads.length;
    await page.keyboard.press("Alt+Shift+C");
    await waitUpload(n + 1);
    await page.waitForTimeout(1300);
  };
  try {
    const before = await kept();
    await answer("Failed to capture tab: image readback failed");
    await capture();
    expect(await tries()).toBe(1);
    expect(await kept()).toBe(before);
    await answer(null);
    await capture();
    expect(await kept()).toBe(before + 1);

    // Only the site itself is allowed: Chrome wants all sites for a picture. One refusal is enough.
    await sw.evaluate(() => {
      const g = globalThis as unknown as G;
      g.__has = chrome.permissions.contains.bind(chrome.permissions);
      chrome.permissions.contains = (async (p: chrome.permissions.Permissions) => !p.origins?.includes("<all_urls>") && g.__has(p)) as typeof chrome.permissions.contains;
    });
    await answer("Either the '<all_urls>' or 'activeTab' permission is required.");
    await capture();
    await capture();
    expect(await tries()).toBe(1);
    expect(await thumbs()).toBe(false);

    // Access given: they're back, without a new session.
    await sw.evaluate(() => {
      chrome.permissions.contains = (globalThis as unknown as G).__has;
      (chrome.permissions.onAdded as unknown as { dispatch(p: object): void }).dispatch({ origins: ["<all_urls>"] });
    });
    await expect.poll(thumbs).toBeUndefined();
    await answer(null);
    await capture();
    expect(await kept()).toBe(before + 2);
  } finally {
    await sw.evaluate(() => {
      const g = globalThis as unknown as G;
      chrome.tabs.captureVisibleTab = g.__grab;
      if (g.__has) chrome.permissions.contains = g.__has;
    });
    await finish();
    await page.close();
  }
});

test("the previews make room when Chrome's storage for them is full", async () => {
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/`);
  await page.bringToFront();
  await sw.evaluate(async () => {
    const filler = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`preview:old${i}`, "x".repeat(1024 * 1024)]));
    await chrome.storage.session.set({ ...filler, previewOrder: Object.keys(filler).map((k) => k.slice(8)) });
    await chrome.storage.session.set({ pad: "x".repeat(700 * 1024) });
  });
  const n = uploads.length;
  for (let i = 1; i <= 3; i++) {
    await page.keyboard.press("Alt+Shift+C");
    await waitUpload(n + i);
    await page.waitForTimeout(1300);
  }
  const kept = await sw.evaluate(async () => Object.keys(await chrome.storage.session.get(null)));
  expect(kept.filter((k) => k.startsWith("thumbs:")).length).toBeGreaterThanOrEqual(3);
  const order = (await sw.evaluate(async () => (await chrome.storage.session.get("previewOrder")).previewOrder)) as string[];
  expect(order.slice(-3).every((r) => kept.includes(`preview:${r}`))).toBe(true);
  // Finishing clears them all.
  await sw.evaluate(() => chrome.storage.session.remove("pad"));
  await inBar(page, `(r) => r.querySelector('[data-k="finish"]').click()`);
  await expect.poll(() => sw.evaluate(async () => Object.keys(await chrome.storage.session.get(null)).filter((k) => /^(thumbs|preview)/.test(k)).length)).toBe(0);
  // Finish opens the collection in this tab: closing it halfway there can hang the browser.
  await page.waitForURL(/\/captures\/col1$/);
  await page.close();
});

test("a page where Chrome allows no extensions is refused before anything starts", async () => {
  const p = await ctx.newPage();
  await p.goto(sw.url().replace("background.js", "popup.html"));
  await p.bringToFront(); // the popup reads the tab in front
  await expect(p.locator("#ready")).toBeVisible();
  await p.click("#go");
  await expect(p.locator("#start-err")).toContainText("one of the browser's own pages");
  await expect(p.locator("#start-err")).toContainText("Open the web app you want to capture");
  expect((await sw.evaluate(() => chrome.storage.local.get("session"))).session).toBeUndefined();
  // The worker says no as well, whoever asks.
  const id = await p.evaluate(async () => (await chrome.tabs.getCurrent())!.id!);
  expect(await p.evaluate((id) => chrome.runtime.sendMessage({ type: "start", tabId: id, collectionId: "col1", mode: "click" }), id)).toMatchObject({ ok: false });
  await p.close();
});

test("settings: service workers allowed, page patches off", async () => {
  await settings({ allowServiceWorkers: true, disablePatches: false, patchesOff: ["webgl"] });
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/`);
  await page.reload();
  await expect(page.locator("#sw")).toHaveText("service worker: registered");
  await finish();
  await settings({ disablePatches: true });
  await startSession(page, `http://127.0.0.1:${A}/`);
  await page.reload();
  await page.locator("body[data-ready]").waitFor({ state: "attached" });
  // With patches off nothing in the page's world answers the extension.
  const answered = await page.evaluate(() => {
    let n = 0;
    document.addEventListener("__cf_capture_res", () => n++);
    document.dispatchEvent(new CustomEvent("__cf_capture_req", { detail: JSON.stringify({ id: 1, kind: "stats" }) }));
    return n;
  });
  expect(answered).toBe(0);
  await finish();
  await settings({});
  await page.close();
});

test("page patches turned off and on again during a session come back", async () => {
  await settings({});
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/fidelity/popup.html`);
  const registered = () => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id).filter((id) => id !== "carmia-bridge").sort());
  await expect.poll(registered).toEqual(["carmia-frames", "carmia-patches"]);
  await settings({ disablePatches: true });
  await expect.poll(registered).toEqual(["carmia-frames"]);
  await settings({});
  await expect.poll(registered).toEqual(["carmia-frames", "carmia-patches"]);
  await finish();
  await expect.poll(registered).toEqual([]);
  await page.close();
});

test("patched built-ins look native", async () => {
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/fidelity/popup.html`);
  await page.reload();
  const r = await page.evaluate(() => ({
    insertRule: CSSStyleSheet.prototype.insertRule.toString(),
    toString: Function.prototype.toString.toString(),
    fontFace: FontFace.toString(),
    name: URL.createObjectURL.name,
    length: CSSStyleSheet.prototype.insertRule.length,
    keys: Object.keys(CSSStyleSheet.prototype).includes("insertRule"),
    enumerable: Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, "insertRule")!.enumerable,
    proto: "prototype" in CSSStyleSheet.prototype.insertRule,
    instance: new FontFace("x", "url(x)") instanceof FontFace,
    ctor: new FontFace("x", "url(x)").constructor === FontFace,
    windowKeys: Object.keys(window).filter((k) => /carmia|__cf/i.test(k)),
  }));
  expect(r.insertRule).toBe("function insertRule() { [native code] }");
  expect(r.toString).toBe("function toString() { [native code] }");
  expect(r.fontFace).toBe("function FontFace() { [native code] }");
  expect(r.name).toBe("createObjectURL");
  expect(r.length).toBe(1);
  expect(r.keys).toBe(true);
  expect(r.enumerable).toBe(true);
  expect(r.proto).toBe(false);
  expect(r.instance).toBe(true);
  expect(r.ctor).toBe(true);
  expect(r.windowKeys).toEqual([]);
  await finish();
  await page.close();
});

test("verbose logging downloads a debug bundle after the next capture, then turns off", async () => {
  await settings({ verbose: true });
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/fidelity/popup.html`);
  const n = uploads.length;
  const names: string[] = [];
  let dp: Page | null = null;
  const onPage = (p: Page) => {
    dp = p;
    p.on("download", (d) => names.push(d.suggestedFilename()));
  };
  ctx.on("page", onPage);
  await page.keyboard.press("Alt+Shift+C");
  await waitUpload(n + 1);
  await expect.poll(() => names.length, { timeout: 10_000 }).toBe(1);
  ctx.off("page", onPage);
  expect(names[0]).toMatch(/^carmia-capture-debug-.*\.zip$/);
  expect(dp!.url()).toMatch(/\/debug\.html$/);
  await expect(dp!.locator("#status")).toContainText("capture.html");
  await expect(dp!.locator("#status")).toContainText("log.json");
  const s = (await sw.evaluate(() => chrome.storage.local.get("settings"))) as { settings: { verbose: boolean } };
  expect(s.settings.verbose).toBe(false);
  await dp!.close();
  await finish();
  await page.close();
});

test("connecting with the browser's Carmia sign-in: no token, and signing out ends it", async () => {
  const server = `http://127.0.0.1:${C}`;
  const token = await sw.evaluate(() => chrome.storage.local.get("connection"));
  const stored = () => sw.evaluate(() => chrome.storage.local.get(null)) as Promise<Record<string, unknown> & { connection?: { server: string; token?: string; user?: { email: string } } }>;
  await sw.evaluate(() => chrome.storage.local.remove(["connection", "session", "lastServer", "disconnected", "log"]));
  const popup = async () => {
    const p = await ctx.newPage();
    await p.setViewportSize({ width: 340, height: 700 });
    await p.goto(sw.url().replace("background.js", "popup.html"));
    return p;
  };
  // Signed out: it says so, and offers the sign-in page.
  let p = await popup();
  await expect(p.locator("#connect")).toBeVisible();
  await p.screenshot({ path: OUT + "popup-connect.png", fullPage: true });
  await p.fill("#server", server);
  await p.click('#connect button[type="submit"]');
  await expect(p.locator("#signed-out")).toBeVisible();
  await expect(p.locator("#out-host")).toHaveText(`127.0.0.1:${C}`);
  await p.screenshot({ path: OUT + "popup-signed-out.png", fullPage: true });
  const [login] = await Promise.all([ctx.waitForEvent("page"), p.click("#sign-in")]);
  await login.waitForURL(`${server}/login`);
  await login.close();
  await p.close();
  // Signed in: opening the popup is enough.
  p = await popup();
  await expect(p.locator("#ready")).toBeVisible();
  await expect(p.locator("#who")).toContainText("Test · Org");
  expect((await stored()).connection).toEqual({ server, user: { name: "Test", email: "t@example.com", org: "Org" } });
  expect(JSON.stringify(await stored())).not.toContain("cf_session");
  await p.close();

  // Capturing sends no token either.
  auths.length = 0;
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/fidelity/popup.html`);
  const n = uploads.length;
  await page.keyboard.press("Alt+Shift+C");
  await waitUpload(n + 1);
  expect(auths.length).toBeGreaterThanOrEqual(3);
  expect(new Set(auths)).toEqual(new Set(["sign-in"]));
  // Signed out halfway: nothing is saved, and it says what to do. Signed in again, capturing goes on.
  await expect.poll(() => barText(page), { timeout: 10_000 }).toContain("Captured");
  await page.waitForTimeout(1000);
  await ctx.clearCookies();
  await page.keyboard.press("Alt+Shift+C");
  await expect.poll(() => barText(page), { timeout: 10_000 }).toContain("You're signed out of Carmia");
  expect(uploads.length).toBe(n + 1);
  const again = await ctx.newPage();
  await again.goto(`${server}/login`);
  await again.close();
  await page.waitForTimeout(1000);
  await page.keyboard.press("Alt+Shift+C");
  await waitUpload(n + 2);
  await finish();
  await page.close();

  // Disconnecting sticks, though they're still signed in.
  p = await popup();
  await p.click("#menu-button");
  await expect(p.locator("#menu-org")).toHaveText(`Org · 127.0.0.1:${C}`);
  await p.click("#disconnect");
  await expect(p.locator("#connect")).toBeVisible();
  await p.reload();
  await expect(p.locator("#connect")).toBeVisible();
  expect((await stored()).connection).toBeUndefined();
  // A token still works, and only the token is sent; then it can be dropped for the sign-in.
  auths.length = 0;
  await p.fill("#server", server);
  await p.click("#with-token summary");
  await p.fill("#token", "cf_test");
  await p.click('#connect button[type="submit"]');
  await expect(p.locator("#ready")).toBeVisible();
  expect(new Set(auths)).toEqual(new Set(["token"]));
  await p.reload();
  await expect(p.locator("#drop-token")).toBeVisible();
  await p.click("#use-sign-in");
  await expect(p.locator("#drop-token")).toBeHidden();
  await expect.poll(async () => (await stored()).connection?.token).toBeUndefined();

  // A page that says it's a Carmia isn't connected to by itself, even with access to every site.
  await sw.evaluate(() => chrome.storage.local.remove(["connection", "lastServer", "disconnected"]));
  await p.reload();
  await expect(p.locator("#connect")).toBeVisible();
  expect((await stored()).connection).toBeUndefined();
  await p.close();
  await ctx.clearCookies();
  await sw.evaluate((c) => chrome.storage.local.set(c), token);
});

test("the activity log: what happened and what failed, from the popup or an error, with nothing private in it", async () => {
  await sw.evaluate(() => chrome.storage.local.remove("log"));
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/fidelity/popup.html`);
  // A file that isn't there, with a secret in its address.
  await page.evaluate(() => {
    document.title = "Payroll of Ada Lovelace";
    document.body.insertAdjacentHTML("beforeend", '<img src="/gone/secret-report.png?token=hush"><p>Account 4242</p>');
  });
  const n = uploads.length;
  await page.keyboard.press("Alt+Shift+C");
  await waitUpload(n + 1);
  await expect.poll(() => barText(page), { timeout: 10_000 }).toContain("Captured");
  await page.waitForTimeout(1000); // the shortcut ignores a second press right after the first
  // Then Carmia stops answering for this capture.
  refuse = true;
  await page.keyboard.press("Alt+Shift+C");
  await expect.poll(() => barText(page), { timeout: 10_000 }).toContain("Get help");
  refuse = false;
  await finish();

  const p = await ctx.newPage();
  const bad: string[] = [];
  p.on("pageerror", (e) => bad.push(e.message));
  await p.setViewportSize({ width: 1100, height: 900 });
  await p.goto(sw.url().replace("background.js", "settings.html#help"));
  await expect(p.locator("#help")).toBeVisible();
  await p.click("#log-details summary");
  await expect(p.locator("#log-text")).toContainText("Capture session started");
  const text = (await p.locator("#log-text").textContent())!;
  expect(text).toContain(`Carmia Capture ${await sw.evaluate(() => chrome.runtime.getManifest().version)} (installed from a zip)`);
  expect(text).toMatch(/Capture session started · mode: click, from: Carmia, site: http:\/\/site-\d/);
  expect(text).toMatch(/WARN +A file couldn't be copied · file: http:\/\/site-\d\/….png \(answered 404\)/);
  expect(text).toMatch(/Screen captured · site: http:\/\/site-\d/);
  expect(text).toMatch(/ERROR Carmia refused a request · request: \w+ \/api\/captures[^,]*, status: 503/);
  expect(text).toMatch(/ERROR A capture didn't save/);
  for (const secret of ["cf_test", "t@example.com", "Payroll", "Lovelace", "4242", "hush", "secret-report", "popup.html", "127.0.0.1", "Fixture"]) expect(text, secret).not.toContain(secret);
  await p.screenshot({ path: OUT + "settings-help.png", fullPage: true });
  // Named only when asked.
  await p.check("#log-sites");
  await expect(p.locator("#log-text")).toContainText(`http://127.0.0.1:${A}`);
  await p.uncheck("#log-sites");
  await expect(p.locator("#log-text")).not.toContainText("127.0.0.1");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#log-download")]);
  expect(dl.suggestedFilename()).toMatch(/^carmia-capture-log-\d{4}-\d\d-\d\d\.txt$/);
  expect(readFileSync((await dl.path())!, "utf8")).toContain("Capture session started");
  const report = new URL((await p.locator("#report").getAttribute("href"))!);
  expect(report.origin + report.pathname).toBe("https://github.com/32bitcolor/carmia/issues/new");
  expect(report.href).not.toMatch(/127\.0|site-|cf_/);
  await p.click("#log-clear");
  await expect(p.locator("#log-text")).toContainText("Nothing has happened");
  expect(bad).toEqual([]);
  await p.close();
  await page.close();
});

test("Settings → Compatibility", async () => {
  await settings({});
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 1100, height: 900 });
  await p.goto(sw.url().replace("background.js", "settings.html#compatibility"));
  await expect(p.locator("#reset")).toBeDisabled();
  await p.click("#each-patch summary");
  await p.check('[data-setting="allowServiceWorkers"]');
  await p.uncheck('[data-patch="webgl"]');
  await p.check('[data-setting="disablePatches"]');
  await expect(p.locator('[data-patch="fonts"]')).toBeDisabled();
  await p.screenshot({ path: OUT + "settings-compatibility.png", fullPage: true });
  const s = (await sw.evaluate(() => chrome.storage.local.get("settings"))) as { settings: Record<string, unknown> };
  expect(s.settings).toMatchObject({ allowServiceWorkers: true, disablePatches: true, patchesOff: ["webgl"], verbose: false });
  // The menu says how many are changed; one button puts them back, and leaves other settings alone.
  await expect(p.locator("#compat-count")).toHaveText("3");
  await sw.evaluate(async () => chrome.storage.local.set({ settings: { ...((await chrome.storage.local.get("settings")).settings as object), hideInfoHints: true } }));
  await p.click("#reset");
  await expect(p.locator("#compat-count")).toBeHidden();
  await expect(p.locator('[data-patch="webgl"]')).toBeChecked();
  const after = (await sw.evaluate(() => chrome.storage.local.get("settings"))) as { settings: Record<string, unknown> };
  expect(after.settings).toMatchObject({ allowServiceWorkers: false, disablePatches: false, patchesOff: [], hideInfoHints: true });
  await p.close();
  await settings({});
});

test("updates: the popup offers a newer version from your Carmia, and the bar mentions it", async () => {
  offered = "9.9.9";
  await sw.evaluate(() => chrome.storage.local.remove("update"));
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 340, height: 700 });
  await p.goto(sw.url().replace("background.js", "popup.html"));
  await expect(p.locator("#update")).toBeVisible();
  await expect(p.locator("#update-latest")).toHaveText("9.9.9");
  const mine = await sw.evaluate(() => chrome.runtime.getManifest().version);
  await expect(p.locator("#update-current")).toHaveText(mine);
  await expect(p.locator("#update-reload")).toBeEnabled();
  await p.screenshot({ path: OUT + "popup-update.png", fullPage: true });
  // Download opens your Carmia's zip (in a background tab Chrome turns into a download).
  const hits = zipHits;
  await p.click("#update-download");
  await expect.poll(() => zipHits, { timeout: 10_000 }).toBe(hits + 1);
  // While capturing, the bar says so once, and Reload waits (it would end the session).
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/`);
  await expect.poll(() => barText(page), { timeout: 10_000 }).toContain("Carmia Capture 9.9.9 is available");
  await p.reload();
  await expect(p.locator("#update-reload")).toBeDisabled();
  await expect(p.locator("#update-busy")).toBeVisible();
  await finish();
  await page.close();
  // Up to date: Check for updates says so, and the banner goes.
  offered = mine;
  await p.setViewportSize({ width: 1100, height: 800 });
  await p.goto(sw.url().replace("background.js", "settings.html#about"));
  await expect(p.locator("#version")).toHaveText(mine);
  await expect(p.locator("#update")).toBeVisible(); // still what it heard last
  await p.click("#check-update");
  await expect(p.locator("#check-result")).toHaveText(`You have the latest version, ${mine}.`);
  await expect(p.locator("#update")).toBeHidden();
  await p.close();
  offered = "0.0.1";
});

test("the popup's menu, by mouse and by keyboard, opens the settings page where it says", async () => {
  await settings({ defaultMode: "manual" });
  const p = await own("popup.html");
  await expect(p.locator("#ready")).toBeVisible();
  // It starts with the way to capture chosen in Settings.
  await expect(p.getByRole("radio", { name: "Manual capture" })).toBeChecked();
  await expect(p.locator("#mode-help")).toContainText("Capture button");
  await p.screenshot({ path: OUT + "popup.png" });
  expect(await axe(p)).toEqual([]);
  const button = p.getByRole("button", { name: "Menu" });
  await button.focus();
  await p.keyboard.press("Enter");
  const items = p.getByRole("menuitem");
  await expect(items).toHaveCount(6);
  await expect(items.first()).toBeFocused();
  await p.keyboard.press("ArrowUp"); // around the end
  await expect(p.getByRole("menuitem", { name: "Disconnect" })).toBeFocused();
  await p.keyboard.press("ArrowDown");
  await expect(items.first()).toBeFocused();
  expect(await axe(p)).toEqual([]);
  await p.screenshot({ path: OUT + "popup-menu.png" });
  await p.keyboard.press("Escape");
  await expect(p.getByRole("menu")).toBeHidden();
  await expect(button).toBeFocused();
  await button.click();
  await p.mouse.click(20, 400);
  await expect(p.getByRole("menu")).toBeHidden();
  // Settings open in a tab at the right section; asking again uses the same tab.
  await button.click();
  const [s] = await Promise.all([ctx.waitForEvent("page"), p.getByRole("menuitem", { name: "Shortcuts" }).click()]);
  await expect(s.getByRole("heading", { level: 1 })).toHaveText("Shortcuts");
  await expect(s.locator("#key")).toHaveText(/Alt\+Shift\+C|⌥⇧C|Not set/);
  const q = p.isClosed() ? await own("popup.html") : p;
  await q.reload();
  await q.getByRole("button", { name: "Menu" }).click();
  const before = ctx.pages().length;
  await q.getByRole("menuitem", { name: "Get help" }).click();
  await expect(s.getByRole("heading", { level: 1 })).toHaveText("Help");
  expect(ctx.pages().length).toBeLessThanOrEqual(before);
  await s.close();
  if (!q.isClosed()) await q.close();
  await settings({});
});

test("the settings page: each section has its own address, saves by itself, and is accessible in both themes and when narrow", async () => {
  await settings({});
  const p = await own("settings.html", 1100, 800);
  const nav = p.getByRole("navigation", { name: "Settings" });
  const h1 = p.getByRole("heading", { level: 1 });
  await expect(h1).toHaveText("Capturing");
  for (const name of ["Capturing", "Shortcuts", "Connection", "Site access", "Compatibility", "Help", "About"]) {
    await nav.getByRole("link", { name }).click();
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveText(name);
    await expect(nav.locator('[aria-current="page"]')).toHaveText(name);
    for (const [colorScheme, width] of [["light", 1100], ["dark", 1100], ["light", 360]] as const) {
      await p.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await p.setViewportSize({ width, height: 800 });
      expect(await axe(p), `${name}, ${colorScheme}, ${width}`).toEqual([]);
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} fits ${width}`).toBe(true);
      await p.screenshot({ path: `${OUT}settings-${name.toLowerCase().replace(" ", "-")}-${colorScheme}-${width}.png` });
    }
    await p.setViewportSize({ width: 1100, height: 800 });
  }
  await p.goBack();
  await expect(h1).toHaveText("Help");

  // What's off here is what the bar hides.
  await nav.getByRole("link", { name: "Capturing" }).click();
  await p.getByRole("switch", { name: "Shortcut reminder" }).uncheck();
  await p.getByRole("combobox", { name: "Start with" }).selectOption({ label: "Screenshot" });
  await expect(p.locator("#said")).toHaveText("Saved");
  const s = (await sw.evaluate(() => chrome.storage.local.get("settings"))) as { settings: Record<string, unknown> };
  expect(s.settings).toMatchObject({ hideHotkeyHints: true, defaultMode: "screenshot" });
  expect(s.settings.hideInfoHints ?? false).toBe(false);

  // Connection: whose it is; it can't be cut while capturing.
  await nav.getByRole("link", { name: "Connection" }).click();
  await expect(p.locator("#conn-who")).toHaveText("Test (t@example.com), Org");
  await expect(p.locator("#conn-how")).toHaveText("A personal token");
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/`);
  await expect(p.locator("#disconnect")).toBeDisabled();
  await finish();
  await expect(p.locator("#disconnect")).toBeEnabled();
  await page.close();
  await p.close();
  await settings({});
});

test("site access lists the sites Chrome was asked for, and gives them back", async () => {
  // Chrome's own prompt can't be answered here: a stand-in for its list of sites.
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    let origins = ["https://web.carmia.io/*", "https://admin.acme.test/*", "https://cdn.acme.test/*"];
    chrome.permissions.getAll = (async () => ({ origins, permissions: [] })) as typeof chrome.permissions.getAll;
    chrome.permissions.remove = (async (w: { origins: string[] }) => ((origins = origins.filter((o) => !w.origins.includes(o))), queueMicrotask(() => dispatchEvent(new Event("sites"))), true)) as typeof chrome.permissions.remove;
    chrome.permissions.onRemoved.addListener = ((f: () => void) => addEventListener("sites", f)) as typeof chrome.permissions.onRemoved.addListener;
    chrome.runtime.getManifest = ((m) => () => ({ ...m, host_permissions: ["https://web.carmia.io/*"] }))(chrome.runtime.getManifest()) as typeof chrome.runtime.getManifest;
  });
  await p.setViewportSize({ width: 1100, height: 800 });
  await p.goto(sw.url().replace("background.js", "settings.html#sites"));
  const rows = p.locator("#site-list .row");
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: "web.carmia.io" }).getByRole("button")).toHaveCount(0); // built in
  await p.screenshot({ path: OUT + "settings-sites.png" });
  await p.getByRole("button", { name: "Remove cdn.acme.test" }).click();
  await expect(rows).toHaveCount(2);
  await expect(p.locator("#said")).toHaveText("Removed cdn.acme.test");
  await expect(p.getByRole("switch", { name: "Every site" })).not.toBeChecked();
  await p.close();
});

test("the bar's menu: screen size, settings, help and cancel", async () => {
  await settings({});
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/`);
  const press = (sel: string) => inBar(page, `(r) => r.querySelector(${JSON.stringify(sel)}).click()`);
  const focused = () => inBar<string>(page, `(r) => r.activeElement?.getAttribute("data-k") ?? r.activeElement?.id ?? ""`);
  const n = uploads.length;
  await press('[data-k="menu"]');
  expect(await inBar(page, `(r) => [...r.querySelectorAll('[role="menuitem"]')].map((e) => e.textContent)`)).toEqual(["Screen size1280 × 800", "Move bar to the top", "Settings", "Get help", "Cancel session…"]);
  expect(await focused()).toBe("viewport");
  expect(await inBar(page, `(r) => { const m = r.querySelector(".menu"); return m.scrollWidth <= m.clientWidth; }`)).toBe(true);
  await page.screenshot({ path: OUT + "bar-menu.png" });
  await page.keyboard.press("ArrowUp");
  expect(await focused()).toBe("cancel");
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  expect(await focused()).toBe("cf-vw");
  await page.keyboard.press("Escape");
  expect(await focused()).toBe("menu");
  // Pressing Settings opens them beside the app; the session goes on.
  await press('[data-k="menu"]');
  const [s] = await Promise.all([ctx.waitForEvent("page"), press('[data-k="settings"]')]);
  await expect(s.getByRole("heading", { level: 1 })).toHaveText("Capturing");
  await s.close();
  await press('[data-k="menu"]');
  await press('[data-k="cancel"]');
  expect(await barText(page)).toContain("Cancel session?");
  await press(".keep");
  expect(await focused()).toBe("menu");
  expect(uploads.length).toBe(n); // nothing in the menu captured anything
  await finish();
  await page.close();
});

test("the collection is deleted while capturing: captures are kept, and go to a new collection or another one", async () => {
  await settings({});
  const page = await ctx.newPage();
  const url = `http://127.0.0.1:${A}/fidelity/popup.html`;
  await startSession(page, url);
  const press = (label: string) => inBar(page, `(r) => [...r.querySelectorAll(".act")].find((b) => b.textContent === ${JSON.stringify(label)}).click()`);
  const count = uploads.length;
  try {
    gone = true;
    await page.keyboard.press("Alt+Shift+C");
    await expect.poll(() => barText(page), { timeout: 10_000 }).toContain("“Fixture” was deleted in Carmia");
    expect(await barText(page)).toContain("Your capture is kept here for now");
    await page.waitForTimeout(800); // the bar hides for a moment while the thumbnail is taken
    await page.screenshot({ path: OUT + "bar-collection-gone.png" });
    // The question is still there on the app's next page, and another capture waits too.
    await page.reload();
    await page.locator("carmia-capture-bar").waitFor({ state: "attached" });
    await expect.poll(() => barText(page), { timeout: 10_000 }).toContain("was deleted in Carmia");
    await page.waitForTimeout(600);
    await page.keyboard.press("Alt+Shift+C");
    await expect.poll(() => barText(page), { timeout: 10_000 }).toContain("Your 2 captures are kept");
    // Finish would lose them, so it asks.
    await inBar(page, `(r) => [...r.querySelectorAll(".bar button")].find((b) => /Finish/.test(b.textContent)).click()`);
    await expect.poll(() => barText(page)).toContain("Finish without saving");
    expect(moved.length).toBe(0);

    await press("New collection");
    await expect.poll(() => moved.length, { timeout: 10_000 }).toBe(2);
    await expect.poll(() => barText(page)).toContain("2 captures saved. Now capturing to “Fixture”");
    expect(made).toEqual(["Fixture"]);
    expect(moved.map((m) => m.to)).toEqual(["col2", "col2"]);
    expect(moved.every((m) => m.upload.html.includes("<html") && m.upload.url === url)).toBe(true);
    // Capturing goes on there.
    await page.waitForTimeout(600);
    await page.keyboard.press("Alt+Shift+C");
    await expect.poll(() => moved.length, { timeout: 10_000 }).toBe(3);
    expect(moved[2]!.to).toBe("col2");
    await expect.poll(() => barText(page)).toContain("Captured"); // recorded, too: only then is it over
    await finish();

    // Or in a collection there is already.
    gone = false;
    await startSession(page, url);
    gone = true;
    await page.waitForTimeout(600);
    await page.keyboard.press("Alt+Shift+C");
    await expect.poll(() => barText(page), { timeout: 10_000 }).toContain("was deleted in Carmia");
    await press("Choose another");
    await expect.poll(() => barText(page)).toContain("Other screens");
    await press("Other screens");
    await expect.poll(() => moved.length, { timeout: 10_000 }).toBe(4);
    expect(moved[3]!.to).toBe("col3");
    await expect.poll(() => barText(page)).toContain("Now capturing to “Other screens”");
    expect(uploads.length).toBe(count);
    expect(made).toHaveLength(1);
  } finally {
    gone = false;
    await finish();
    await page.close();
  }
});

test("Finish right after a capture: the session stays over, and a new one gets only its own captures", async () => {
  await settings({});
  const page = await ctx.newPage();
  const url = `http://127.0.0.1:${A}/fidelity/popup.html`;
  const session = () => sw.evaluate(async () => (await chrome.storage.local.get("session")).session as { startedAt: string; captures: unknown[] } | undefined);
  await startSession(page, url);
  await page.waitForTimeout(800);
  // Chrome takes its time writing the session down, so Finish comes while the capture is being recorded.
  await sw.evaluate(() => {
    const g = globalThis as unknown as { __set?: typeof chrome.storage.local.set };
    const set = (g.__set = chrome.storage.local.set);
    chrome.storage.local.set = (async (o: Record<string, unknown>) => {
      if ("session" in o) await new Promise((r) => setTimeout(r, 1000));
      await (set.bind(chrome.storage.local) as (o: object) => Promise<void>)(o);
    }) as typeof chrome.storage.local.set;
  });
  try {
    const n = uploads.length;
    await page.keyboard.press("Alt+Shift+C");
    await expect.poll(() => uploads.length, { intervals: [20] }).toBe(n + 1);
    await inBar(page, `(r) => r.querySelector('[data-k="finish"]').click()`);
    await page.waitForURL(/\/captures\/col1$/);
    await page.waitForTimeout(1500);
    expect(await session()).toBeUndefined();
    await page.reload();
    await page.waitForTimeout(500);
    await expect(page.locator("carmia-capture-bar")).toHaveCount(0);

    await startSession(page, url);
    expect((await session())!.captures).toEqual([]);
  } finally {
    await sw.evaluate(() => void (chrome.storage.local.set = (globalThis as unknown as { __set: typeof chrome.storage.local.set }).__set));
    await finish();
    await page.close();
  }
});

test("the bar moves by dragging, by keyboard and from its menu, stays on the screen, and is remembered", async () => {
  await settings({});
  const page = await ctx.newPage();
  await startSession(page, `http://127.0.0.1:${A}/`);
  await page.waitForTimeout(800);
  const box = () => inBar<{ x: number; y: number; w: number; h: number }>(page, `(r) => { const b = r.querySelector(".bar").getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; }`);
  const mid = (sel: string) => inBar<{ x: number; y: number }>(page, `(r) => { const b = r.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }`);
  const drag = async (sel: string, dx: number, dy: number) => {
    const m = await mid(sel);
    await page.mouse.move(m.x, m.y);
    await page.mouse.down();
    await page.mouse.move(m.x + dx / 2, m.y + dy / 2, { steps: 4 });
    await page.mouse.move(m.x + dx, m.y + dy, { steps: 4 });
    await page.mouse.up();
  };
  const n = uploads.length;
  const start = await box();
  expect(Math.abs(start.x + start.w / 2 - 640)).toBeLessThan(12); // bottom center

  // By its name, and by a button: letting go doesn't press it, and the drag isn't a click to capture.
  await drag(".brand", -120, -300);
  let b = await box();
  expect(Math.abs(b.x - (start.x - 120))).toBeLessThanOrEqual(2);
  expect(Math.abs(b.y - (start.y - 300))).toBeLessThanOrEqual(2);
  await drag('[data-k="menu"]', 60, -40);
  expect((await box()).x).toBeGreaterThan(b.x + 50);
  expect(await inBar(page, `(r) => !!r.querySelector(".menu")`)).toBe(false);
  // A plain click on it still opens the menu.
  const m = await mid('[data-k="menu"]');
  await page.mouse.click(m.x, m.y);
  expect(await inBar(page, `(r) => !!r.querySelector(".menu")`)).toBe(true);
  await page.keyboard.press("Escape");

  // Far past a corner: it stops at the edge, and what opens has room below it.
  await drag(".grip", -3000, -3000);
  b = await box();
  expect([Math.round(b.x), Math.round(b.y)]).toEqual([8, 8]);
  await inBar(page, `(r) => r.querySelector('[data-k="list"]').click()`);
  const panel = await inBar<{ top: number; bottom: number; left: number }>(page, `(r) => { const p = r.querySelector(".panel").getBoundingClientRect(); return { top: p.top, bottom: p.bottom, left: p.left }; }`);
  expect(panel.top).toBeGreaterThan(b.y + b.h);
  expect(panel.bottom).toBeLessThanOrEqual(800);
  expect(panel.left).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: OUT + "bar-moved.png" });
  await inBar(page, `(r) => r.querySelector('[data-k="list"]').click()`);

  // The app's next page, and a smaller window: still there, still whole.
  await page.reload();
  await page.locator("carmia-capture-bar").waitFor({ state: "attached" });
  await expect.poll(async () => { const x = await box(); return [Math.round(x.x), Math.round(x.y)]; }).toEqual([8, 8]);
  await drag(".brand", 3000, 3000);
  await page.setViewportSize({ width: 700, height: 500 });
  await expect.poll(async () => { const x = await box(); return x.x >= 0 && x.x + x.w <= 700 && x.y + x.h <= 500; }).toBe(true);
  const narrow = await box();
  await page.setViewportSize({ width: 1280, height: 800 });
  // The page hears of its new size a moment later: the bar goes back to the far corner of it.
  await expect.poll(async () => { const x = await box(); return [Math.round(x.x + x.w), Math.round(x.y + x.h)]; }).toEqual([1272, 792]);
  expect(narrow.x + narrow.w).toBeLessThanOrEqual(700);

  // Without dragging: the arrow keys, the menu, and back to its usual place.
  await inBar(page, `(r) => r.querySelector('[data-k="move"]').focus()`);
  b = await box();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowUp");
  let c = await box();
  expect([Math.round(b.x - c.x), Math.round(b.y - c.y)]).toEqual([24, 24]);
  await page.keyboard.press("Home");
  c = await box();
  expect([Math.round(c.x), Math.round(c.y)]).toEqual([Math.round(start.x), Math.round(start.y)]);
  await inBar(page, `(r) => r.querySelector('[data-k="menu"]').click()`);
  await inBar(page, `(r) => r.querySelector('[data-k="move-bar"]').click()`);
  expect(Math.round((await box()).y)).toBe(8);
  await inBar(page, `(r) => r.querySelector('[data-k="menu"]').click()`);
  await inBar(page, `(r) => r.querySelector('[data-k="move-bar"]').click()`);
  expect(Math.round((await box()).y)).toBe(Math.round(start.y));
  expect(uploads.length).toBe(n); // moving the bar never captured anything
  await sw.evaluate(() => chrome.storage.local.remove("barPlace"));
  await finish();
  await page.close();
});

test("Check for updates, in the popup's menu: from your Carmia, or from the Chrome Web Store", async () => {
  const mine = await sw.evaluate(() => chrome.runtime.getManifest().version);
  const popup = sw.url().replace("background.js", "popup.html");
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 340, height: 700 });
  const check = async () => {
    await p.click("#menu-button");
    await p.getByRole("menuitem", { name: "Check for updates" }).click();
    await expect(p.locator("#menu")).toBeHidden();
  };
  const said = p.locator("#updated");
  offered = mine;
  await p.goto(popup);
  await check();
  await expect(said).toHaveText(`You have the latest version, ${mine}.`);
  offered = "9.9.9";
  await check();
  await expect(said).toHaveText("Version 9.9.9 is available.");
  await expect(p.locator("#update-download")).toBeVisible();
  offered = "0.0.1";
  await sw.evaluate(() => chrome.storage.local.remove("update"));

  // A copy from the store (stood in for here: its manifest has an update_url, and Chrome does the asking).
  await p.addInitScript(() => {
    const w = window as unknown as { answer: { status: string; version?: string }; arrives?: string };
    const manifest = chrome.runtime.getManifest();
    chrome.runtime.getManifest = () => ({ ...manifest, update_url: "https://clients2.google.com/service/update2/crx" });
    let hear: ((d: { version: string }) => void) | undefined;
    Object.defineProperty(chrome.runtime, "onUpdateAvailable", { value: { addListener: (f: typeof hear) => (hear = f), removeListener: () => {} } });
    chrome.runtime.requestUpdateCheck = (async () => (w.arrives && setTimeout(() => hear?.({ version: w.arrives! }), 50), w.answer)) as never;
  });
  await p.goto(popup);
  const answer = (a: { status: string; version?: string }, arrives?: string) => p.evaluate(([a, v]) => Object.assign(window, { answer: a, arrives: v }), [a, arrives] as const);
  await answer({ status: "no_update" });
  await check();
  await expect(said).toHaveText(`You have the latest version, ${mine}.`);
  await answer({ status: "throttled" });
  await check();
  await expect(said).toContainText("Chrome has just checked");
  await answer({ status: "update_available", version: "9.9.9" }, "9.9.9");
  await check();
  await expect(said).toContainText("Version 9.9.9 is ready.");
  await expect(said.getByRole("button", { name: "Update now" })).toBeVisible();
  await p.screenshot({ path: OUT + "popup-store-update.png" });
  await p.click("#menu-button");
  await p.screenshot({ path: OUT + "popup-menu-update.png" });
  await p.close();
});
