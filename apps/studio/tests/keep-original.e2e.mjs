// Keep original images (gap plan A4): an upload with keep=1 is stored byte for byte (PNG, JPEG, GIF, WebP,
// AVIF) and served with its own type; without it the image is optimized to WebP. A file that only claims to
// be an image, and SVG (never kept: it can carry scripts), are refused.
// Needs studio :3100. Usage: node tests/keep-original.e2e.mjs
import { browserType } from "./browser.mjs";
import sharp from "sharp";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const browser = await browserType.launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
const post = (name, type, data, keep) => ctx.request.post(`${base}/api/assets?name=${name}${keep ? "&keep=1" : ""}`, { headers: { "content-type": type }, data });

try {
  // A PNG with exact pixels and metadata (a screenshot-like image).
  const png = await sharp({ create: { width: 321, height: 123, channels: 4, background: { r: 10, g: 120, b: 200, alpha: 1 } } }).png().withMetadata({ exif: { IFD0: { Copyright: "keep me" } } }).toBuffer();
  const kept = await post("shot.png", "image/png", png, true);
  const k = await kept.json();
  check(kept.ok && /\.png$/.test(k.src) && k.width === 321 && k.height === 123, `keep original stores a PNG as PNG with its size (${JSON.stringify(k)})`);
  const served = await ctx.request.get(base + k.src);
  const bytes = Buffer.from(await served.body());
  check(served.headers()["content-type"] === "image/png" && bytes.equals(png), `it's served byte for byte as image/png (${served.headers()["content-type"]}, ${bytes.length} of ${png.length} bytes)`);

  const opt = await (await post("shot.png", "image/png", png, false)).json();
  check(/\.webp$/.test(opt.src), `without keep, the same file is optimized to WebP (${opt.src})`);

  const jpg = await sharp({ create: { width: 40, height: 20, channels: 3, background: "#c33" } }).jpeg().toBuffer();
  const kj = await (await post("p.jpg", "image/jpeg", jpg, true)).json();
  check(/\.jpg$/.test(kj.src) && Buffer.from(await (await ctx.request.get(base + kj.src)).body()).equals(jpg), `a JPEG is kept as .jpg (${kj.src})`);

  const fake = await post("fake.png", "image/png", Buffer.from("not really an image, just text"), true);
  check(fake.status() === 422, `a file that only claims to be an image is refused (${fake.status()})`);
  const svg = await post("x.svg", "image/svg+xml", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>'), true);
  const sj = await svg.json();
  check(svg.status() === 422 && /Keep original works for/.test(sj.error), `SVG is never kept as it is (${svg.status()}: ${sj.error})`);
} finally {
  await browser.close();
}
