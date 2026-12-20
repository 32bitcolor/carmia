/**
 * Capture fidelity: serialize the fixture app in Chromium, do what the service worker does
 * (cross-origin sheets, files to cf-asset:<sha>), render it the way Carmia shows captures (sandboxed
 * iframe, no scripts, CSP), and compare pixels with the original page.
 */
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join } from "node:path";
import { PNG } from "pngjs";
import { assetUrls, fillSheets, renderCapture, replaceUrls, restoreScroll } from "@carmia/capture";
import { absoluteCssUrls } from "../src/serialize";

const FIX = new URL("./fixture/", import.meta.url).pathname;
const OUT = new URL("../test-results/fidelity/", import.meta.url).pathname;
const MIME: Record<string, string> = { ".html": "text/html", ".css": "text/css", ".png": "image/png", ".ttf": "font/ttf" };
const files = new Map<string, { buf: Buffer; mime: string }>();
let app: Server, xo: Server, A = 0, B = 0;
let rendered = "";
let scroll: { cf: string; x: number; y: number }[] = [];

function listen(handler: Parameters<typeof createServer>[1], host: string): Promise<[Server, number]> {
  return new Promise((res) => {
    const s = createServer(handler);
    s.listen(0, host, () => res([s, (s.address() as { port: number }).port]));
  });
}

test.beforeAll(async () => {
  [xo, B] = await listen((req, res) => {
    const p = join(FIX, "xo", decodeURIComponent(new URL(req.url!, "http://x").pathname));
    try {
      res.writeHead(200, { "content-type": MIME[extname(p)] ?? "application/octet-stream", "access-control-allow-origin": "*" }).end(readFileSync(p));
    } catch {
      res.writeHead(404).end();
    }
  }, "localhost");
  [app, A] = await listen((req, res) => {
    const path = new URL(req.url!, "http://x").pathname;
    if (path.startsWith("/__asset/")) {
      const f = files.get(path.slice(9));
      return void (f ? res.writeHead(200, { "content-type": f.mime }).end(f.buf) : res.writeHead(404).end());
    }
    if (path === "/__viewer") return void res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%;display:block}</style><iframe sandbox="allow-same-origin" title="capture"></iframe>`);
    const p = join(FIX, path === "/" ? "index.html" : path);
    try {
      let body: Buffer | string = readFileSync(p);
      if (p.endsWith(".html")) body = body.toString().replaceAll("__XO__", String(B));
      res.writeHead(200, { "content-type": MIME[extname(p)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  }, "127.0.0.1");
  mkdirSync(OUT, { recursive: true });
});
test.afterAll(() => {
  app?.close();
  xo?.close();
});

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

function diffRatio(a: Buffer, b: Buffer): { ratio: number; png: Buffer } {
  const pa = PNG.sync.read(a), pb = PNG.sync.read(b);
  expect([pb.width, pb.height]).toEqual([pa.width, pa.height]);
  const out = new PNG({ width: pa.width, height: pa.height });
  let bad = 0;
  for (let i = 0; i < pa.data.length; i += 4) {
    const d = Math.max(Math.abs(pa.data[i]! - pb.data[i]!), Math.abs(pa.data[i + 1]! - pb.data[i + 1]!), Math.abs(pa.data[i + 2]! - pb.data[i + 2]!));
    const off = d > 48;
    if (off) bad++;
    out.data[i] = off ? 255 : pa.data[i]! / 3; out.data[i + 1] = off ? 0 : pa.data[i + 1]! / 3; out.data[i + 2] = off ? 0 : pa.data[i + 2]! / 3; out.data[i + 3] = 255;
  }
  return { ratio: bad / (pa.width * pa.height), png: PNG.sync.write(out) };
}

test("a captured page renders like the original, with nothing executable", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`http://127.0.0.1:${A}/`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const mask = (p: typeof page) => [p.locator("#pw")];
  const original = await page.screenshot({ mask: mask(page) });

  const bundle = await build({ entryPoints: [new URL("../src/serialize.ts", import.meta.url).pathname], bundle: true, write: false, format: "iife", globalName: "__cf" });
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const s = await page.evaluate(() => {
    const r = (window as unknown as { __cf: typeof import("../src/serialize") }).__cf.serialize(document);
    return { html: r.html, scroll: r.scroll, sheets: r.sheets, elements: r.elements };
  });
  scroll = s.scroll;

  // What the service worker does.
  expect(s.sheets).toEqual([`http://localhost:${B}/app.css`]);
  const sheetTexts = new Map<string, string>();
  for (const href of s.sheets) sheetTexts.set(href, absoluteCssUrls(await (await fetch(href)).text(), href));
  let html = fillSheets(s.html, sheetTexts);
  const map = new Map<string, string>();
  for (const url of assetUrls(html)) {
    const r = await fetch(url);
    const buf = Buffer.from(await r.arrayBuffer());
    const h = sha(buf);
    files.set(h, { buf, mime: r.headers.get("content-type") ?? "application/octet-stream" });
    map.set(url, `cf-asset:${h}`);
  }
  html = replaceUrls(html, map);
  expect(html).not.toMatch(/http:\/\/localhost:\d+\/(banner|Lato)/); // every file copied
  rendered = renderCapture(html, { assetUrl: (h) => `http://127.0.0.1:${A}/__asset/${h}`, assetOrigin: `http://127.0.0.1:${A}` });
  writeFileSync(OUT + "capture.html", rendered);

  // Safety.
  expect(rendered).not.toMatch(/<script/i);
  expect(rendered).not.toMatch(/javascript:/i);
  expect(rendered).not.toMatch(/hunter2/);
  expect(rendered).toMatch(/Content-Security-Policy/);
  // State made static.
  expect(rendered).toContain('value="Ada Lovelace"');
  expect(rendered).toMatch(/<input data-cf="\d+" type="checkbox" id="agree" checked>/);
  expect(rendered).toMatch(/<option data-cf="\d+" selected>Owner<\/option>/);
  expect(rendered).toContain("Typed notes");
  expect(rendered).toMatch(/<template shadowrootmode="open">/);
  expect(rendered).toMatch(/data-cf-canvas[^>]*src="(data:image\/png|http:\/\/127\.0\.0\.1:\d+\/__asset\/)/);
  expect(rendered).toMatch(/<iframe[^>]*srcdoc="/);
  expect(s.elements).toBeGreaterThan(80);
  expect(s.scroll.some((x) => x.y === 150)).toBe(true);

  // Render it like Carmia does and compare.
  const viewer = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await viewer.goto(`http://127.0.0.1:${A}/__viewer`);
  const scripts: string[] = [];
  viewer.on("console", (m) => scripts.push(m.text()));
  await viewer.evaluate(async ({ html }) => {
    const f = document.querySelector("iframe")!;
    await new Promise<void>((res) => {
      f.onload = () => res();
      f.srcdoc = html;
    });
    await f.contentDocument!.fonts.ready;
  }, { html: rendered });
  await viewer.evaluate(({ scroll, src }) => {
    // restoreScroll, inlined (the test page has no bundler).
    const fn = new Function("doc", "scroll", src);
    fn(document.querySelector("iframe")!.contentDocument, scroll);
  }, { scroll, src: `(${restoreScrollSource()})(doc, scroll)` });
  await viewer.waitForTimeout(400);
  const copy = await viewer.screenshot({ mask: [viewer.frameLocator("iframe").locator("#pw")] });
  writeFileSync(OUT + "original.png", original);
  writeFileSync(OUT + "capture.png", copy);
  const { ratio, png } = diffRatio(original, copy);
  writeFileSync(OUT + "diff.png", png);
  console.log(`pixels off: ${(ratio * 100).toFixed(3)}%`);
  expect(ratio).toBeLessThan(0.005);
});

/** restoreScroll and findCf as one self-contained function source, for the browser. */
function restoreScrollSource() {
  return `function (doc, scroll) {
    const find = (root, cf) => { const hit = root.querySelector('[data-cf="' + cf + '"]'); if (hit) return hit;
      for (const el of root.querySelectorAll('*')) { if (el.shadowRoot) { const f = find(el.shadowRoot, cf); if (f) return f; }
        if (el.tagName === 'IFRAME') { try { const d = el.contentDocument; const f = d && find(d, cf); if (f) return f; } catch {} } } return null; };
    for (const s of scroll) { const el = find(doc, s.cf); if (!el) continue; (el === doc.documentElement ? (doc.scrollingElement || el) : el).scrollTo(s.x, s.y); }
  }`;
}
void restoreScroll;
