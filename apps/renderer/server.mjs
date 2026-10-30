// CourseForge renderer: screenshots a lesson in the real player (headless Chromium),
// so AI agents can check what they built (MCP render_preview). Internal service.
//   POST /render  { course, lessonId, device: desktop|tablet|mobile, section }  → image/jpeg
//   POST /scrape  { url }  → SiteFacts JSON (brand import; see scrape.mjs)
import { createServer } from "node:http";
import { chromium } from "playwright-core";
import { scrape } from "./scrape.mjs";

const PORT = Number(process.env.PORT ?? 3300);
const PLAYER_URL = process.env.PLAYER_URL ?? "http://localhost:3100/demo/index.html";
const SECRET = process.env.INTERNAL_SECRET ?? "";
const DEVICES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, section: 1800 },
  tablet: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1, section: 2200 },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, section: 2400 },
};

let browser;
const getBrowser = async () => (browser?.isConnected() ? browser : (browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] })));

async function render({ course, lessonId, device = "desktop", section = 1 }) {
  const d = DEVICES[device] ?? DEVICES.desktop;
  const ctx = await (await getBrowser()).newContext({ viewport: d.viewport, deviceScaleFactor: d.deviceScaleFactor, reducedMotion: "reduce" });
  try {
    const page = await ctx.newPage();
    await page.goto(`${PLAYER_URL}?embed=1#/lesson/${encodeURIComponent(lessonId)}`, { waitUntil: "domcontentloaded", timeout: 20_000 });
    // Post the course until the player has rendered it (it listens once its chunks load).
    for (let i = 0; i < 50; i++) {
      await page.evaluate((c) => window.postMessage({ type: "cf:course", course: c }, location.origin), course);
      if (await page.locator(".cf-lesson, .cf-cover").count()) break;
      await page.waitForTimeout(200);
    }
    await page.waitForSelector(".cf-lesson", { timeout: 10_000 });
    // Open every Continue gate that can be opened, so the whole lesson is visible.
    for (let i = 0; i < 12; i++) {
      const btn = page.locator(".cf-btn--continue:not([disabled])");
      if (!(await btn.count())) break;
      await btn.first().click();
      await page.waitForTimeout(150);
    }
    // Reveal everything (scrolled-past blocks enter immediately), then wait for images.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(500);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => [...document.images].every((img) => img.complete), null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    const sections = Math.min(10, Math.max(1, Math.ceil(height / d.section)));
    const s = Math.min(Math.max(1, section), sections);
    const y = (s - 1) * d.section;
    // Grow the viewport to the requested section so sticky/fixed chrome (the sidebar) spans it.
    await page.setViewportSize({ width: d.viewport.width, height: Math.min(height, y + d.section) });
    await page.waitForTimeout(150);
    const image = await page.screenshot({ type: "jpeg", quality: 72, fullPage: true, clip: { x: 0, y, width: d.viewport.width, height: Math.min(d.section, height - y) } });
    return { image, sections };
  } finally {
    await ctx.close();
  }
}

createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") return res.end("ok");
  if (req.method !== "POST" || (req.url !== "/render" && req.url !== "/scrape")) return (res.statusCode = 404), res.end();
  if (!SECRET || req.headers["x-internal-secret"] !== SECRET) return (res.statusCode = 403), res.end("forbidden");
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 5_000_000) return (res.statusCode = 413), res.end("too large");
  }
  if (req.url === "/scrape") {
    try {
      const facts = await scrape(getBrowser, JSON.parse(body));
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(facts));
    } catch (e) {
      res.statusCode = 422;
      return res.end(String(e?.message ?? e).slice(0, 300));
    }
  }
  try {
    const { image, sections } = await render(JSON.parse(body));
    res.writeHead(200, { "content-type": "image/jpeg", "x-sections": String(sections) });
    res.end(image);
  } catch (e) {
    res.statusCode = 500;
    res.end(String(e?.message ?? e).slice(0, 300));
  }
}).listen(PORT, () => console.log(`renderer listening on :${PORT}`));

for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, async () => (await browser?.close(), process.exit(0)));
