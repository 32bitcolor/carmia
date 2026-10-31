import "server-only";
import { randomBytes } from "node:crypto";
import { processImage, saveAsset } from "./assets";
import { prisma } from "./db";

/**
 * Royalty-free image search across open libraries, filtered to licences that
 * allow commercial use and modification (CC0, public domain, CC BY, CC BY-SA;
 * never NC or ND), so results are safe for training content.
 *
 * - Openverse (WordPress Foundation, open source, ~800M openly licensed images)
 * - Wikimedia Commons (~100M freely licensed media)
 *
 * "auto" uses Openverse and falls back to Commons if Openverse is slow or down.
 * Picked images are imported into this server's assets (never hotlinked), with
 * credit and licence filled in.
 */
export type StockSource = "openverse" | "commons";
const UA = "CourseForge/0.1 (https://github.com/32bitcolor/courseforge; self-hosted course authoring)";

export interface StockImage {
  id: string; // "ov:<uuid>" | "wm:<pageid>"
  title: string;
  thumb: string;
  width: number | null;
  height: number | null;
  creator: string | null;
  license: string;
  provider: string;
}

export interface StockMedia {
  src: string;
  width: number;
  height: number;
  alt: string;
  credit: string;
}

const get = (url: string | URL, ms = 8000) => fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(ms), redirect: "follow" });
const cleanTitle = (t?: string) => (t ?? "").replace(/^File:/, "").replace(/\.(jpe?g|png|webp|gif|tiff?)$/i, "").replace(/[_]+/g, " ").trim();
const stripHtml = (h?: string) => (h ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

/* ---------------------------------------------------- recent-result cache */

/**
 * Metadata of results this server recently returned, so importing doesn't
 * depend on a second upstream call (Openverse's detail endpoint is sometimes
 * down while search still works). Keyed by provider id; the client only ever
 * sends ids, never URLs.
 */
interface Cached {
  urls: string[];
  title: string;
  credit: string;
  at: number;
}
// On globalThis: route handlers can get separate module instances, and this must be shared.
const g = globalThis as unknown as { __cfStockRecent?: Map<string, Cached> };
const recent = (g.__cfStockRecent ??= new Map<string, Cached>());
const TTL = 60 * 60 * 1000;
function remember(id: string, c: Omit<Cached, "at">) {
  recent.delete(id);
  recent.set(id, { ...c, at: Date.now() });
  while (recent.size > 3000) recent.delete(recent.keys().next().value!);
}

/* -------------------------------------------------------------- Openverse */

const OV = "https://api.openverse.org/v1/images/";
const OV_LICENSE: Record<string, string> = { by: "CC BY", "by-sa": "CC BY-SA", cc0: "CC0", pdm: "Public domain" };
interface OvResult {
  id: string;
  title?: string;
  url: string;
  thumbnail: string;
  width?: number;
  height?: number;
  creator?: string;
  license: string;
  license_version?: string;
  provider?: string;
  source?: string;
}
const ovLabel = (r: OvResult) => `${OV_LICENSE[r.license] ?? r.license.toUpperCase()}${r.license_version && r.license !== "pdm" && r.license !== "cc0" ? ` ${r.license_version}` : ""}`;

async function searchOpenverse(q: string, page: number) {
  const url = new URL(OV);
  // 20 is the maximum page size for anonymous requests.
  url.search = new URLSearchParams({ q, page: String(page), page_size: "20", license_type: "commercial,modification", mature: "false" }).toString();
  const r = await get(url, 6000);
  if (!r.ok) throw new Error(`Openverse ${r.status}`);
  const d = (await r.json()) as { results: OvResult[]; page_count: number };
  for (const x of d.results)
    if (OV_LICENSE[x.license])
      remember(`ov:${x.id}`, { urls: [x.url, `${OV}${x.id}/thumb/?full_size=true`], title: cleanTitle(x.title), credit: `Photo: ${x.creator ? `${x.creator} / ` : ""}${x.source ?? x.provider ?? "Openverse"} (${ovLabel(x)})` });
  return {
    hasMore: page < d.page_count,
    results: d.results.filter((x) => OV_LICENSE[x.license]).map<StockImage>((x) => ({
      id: `ov:${x.id}`,
      title: cleanTitle(x.title) || "Untitled",
      thumb: x.thumbnail,
      width: x.width ?? null,
      height: x.height ?? null,
      creator: x.creator ?? null,
      license: ovLabel(x),
      provider: x.source ?? x.provider ?? "Openverse",
    })),
  };
}

/* ------------------------------------------------------ Wikimedia Commons */

const WM = "https://commons.wikimedia.org/w/api.php";
// Allowed: CC0, public domain, CC BY, CC BY-SA. Anything with NC or ND is excluded.
const WM_OK = /^(cc0|public domain|pd\b|cc[ -]by(-sa)?[ -]\d)/i;
interface WmPage {
  pageid: number;
  title: string;
  index?: number;
  imageinfo?: { url: string; thumburl?: string; width: number; height: number; mime: string; extmetadata?: Record<string, { value: string }> }[];
}
function wmParams(extra: Record<string, string>) {
  return new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiextmetadatafilter: "LicenseShortName|Artist|ObjectName",
    ...extra,
  });
}
function wmToImage(p: WmPage): StockImage | null {
  const ii = p.imageinfo?.[0];
  const license = ii?.extmetadata?.LicenseShortName?.value ?? "";
  if (!ii || !WM_OK.test(license) || /\b(nc|nd)\b/i.test(license) || !/^image\/(jpeg|png|webp)/.test(ii.mime)) return null;
  return {
    id: `wm:${p.pageid}`,
    title: cleanTitle(stripHtml(ii.extmetadata?.ObjectName?.value) || p.title) || "Untitled",
    thumb: ii.thumburl ?? ii.url,
    width: ii.width,
    height: ii.height,
    creator: stripHtml(ii.extmetadata?.Artist?.value) || null,
    license,
    provider: "Wikimedia Commons",
  };
}

async function searchCommons(q: string, page: number) {
  const per = 30; // over-fetch: some results are filtered out by licence or format
  const url = `${WM}?${wmParams({ generator: "search", gsrnamespace: "6", gsrsearch: `${q} filetype:bitmap`, gsrlimit: String(per), gsroffset: String((page - 1) * per), iiurlwidth: "480" })}`;
  const r = await get(url);
  if (!r.ok) throw new Error(`Commons ${r.status}`);
  const d = (await r.json()) as { query?: { pages: Record<string, WmPage> }; continue?: unknown };
  const pages = Object.values(d.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const results = pages.map(wmToImage).filter((x): x is StockImage => !!x);
  for (const p of pages) {
    const img = results.find((x) => x.id === `wm:${p.pageid}`);
    const ii = p.imageinfo?.[0];
    // Original file (capped to 2400px by our own processing); the 480px thumb as a fallback.
    if (img && ii) remember(img.id, { urls: [ii.url, ii.thumburl ?? ii.url], title: img.title, credit: `Photo: ${img.creator ? `${img.creator} / ` : ""}Wikimedia Commons (${img.license})` });
  }
  return { hasMore: !!d.continue, results };
}

/* ----------------------------------------------------------------- search */

export async function searchStock(q: string, page: number, source: StockSource | "auto" = "auto"): Promise<{ results: StockImage[]; hasMore: boolean; source: StockSource; fellBack: boolean }> {
  if (source === "commons") return { ...(await searchCommons(q, page)), source: "commons", fellBack: false };
  // After Openverse fails, "auto" skips it for a while instead of waiting for it to time out on every search.
  if (source === "auto" && Date.now() < breaker.openverseDownUntil) return { ...(await searchCommons(q, page)), source: "commons", fellBack: true };
  try {
    const r = await searchOpenverse(q, page);
    breaker.openverseDownUntil = 0;
    return { ...r, source: "openverse", fellBack: false };
  } catch (e) {
    breaker.openverseDownUntil = Date.now() + 10 * 60_000;
    if (source === "openverse") throw new Error("Openverse is unavailable right now. Try Wikimedia Commons.", { cause: e });
    return { ...(await searchCommons(q, page)), source: "commons", fellBack: true };
  }
}
// On globalThis: Next route handlers can get separate module instances.
const breaker: { openverseDownUntil: number } = ((globalThis as typeof globalThis & { __cfStockBreaker?: { openverseDownUntil: number } }).__cfStockBreaker ??= { openverseDownUntil: 0 });

/* ----------------------------------------------------------------- import */

/** Only fetch https URLs on public hostnames (no IP literals / localhost). */
function safeRemote(u: string): URL {
  const url = new URL(u);
  if (url.protocol !== "https:" || /^(localhost|\d+\.\d+\.\d+\.\d+|\[.*\])$/i.test(url.hostname) || !url.hostname.includes(".")) throw new Error("Unsupported image location.");
  return url;
}

async function download(urls: string[]): Promise<Buffer> {
  for (const u of urls) {
    const res = await get(safeRemote(u), 20_000).catch(() => null);
    if (res?.ok && res.headers.get("content-type")?.startsWith("image/")) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 30 * 1024 * 1024) throw new Error("That image is too large.");
      return buf;
    }
  }
  throw new Error("Couldn't download that image. Try another.");
}

/** Resolve a provider id to download URLs + credit, re-checking the licence server-side. */
async function resolve(id: string): Promise<{ urls: string[]; title: string; credit: string }> {
  const hit = recent.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit;
  const [kind, raw = ""] = id.split(":");
  if (kind === "ov" && /^[0-9a-f-]{36}$/.test(raw)) {
    const r = await get(`${OV}${raw}/`, 8000);
    if (!r.ok) throw new Error("That image is no longer available.");
    const x = (await r.json()) as OvResult;
    if (!OV_LICENSE[x.license]) throw new Error("That image's licence doesn't allow commercial use.");
    return { urls: [x.url, `${OV}${raw}/thumb/?full_size=true`], title: cleanTitle(x.title), credit: `Photo: ${x.creator ? `${x.creator} / ` : ""}${x.source ?? x.provider ?? "Openverse"} (${ovLabel(x)})` };
  }
  if (kind === "wm" && /^\d+$/.test(raw)) {
    const r = await get(`${WM}?${wmParams({ pageids: raw, iiurlwidth: "2400" })}`);
    const page = Object.values(((await r.json()) as { query?: { pages: Record<string, WmPage> } }).query?.pages ?? {})[0];
    const img = page && wmToImage(page);
    const ii = page?.imageinfo?.[0];
    if (!img || !ii) throw new Error("That image's licence doesn't allow commercial use.");
    return { urls: [ii.thumburl ?? ii.url, ii.url], title: img.title, credit: `Photo: ${img.creator ? `${img.creator} / ` : ""}Wikimedia Commons (${img.license})` };
  }
  throw new Error("Unknown image.");
}

/**
 * Import a stock image into this server's assets. Looked up by provider id
 * (never an arbitrary URL from the client), downloaded, normalised like an
 * upload, and returned with credit + licence filled in.
 */
export async function importStock(id: string, uploaderId: string): Promise<StockMedia> {
  const { urls, title, credit } = await resolve(id);
  const img = await processImage(await download(urls));
  const key = `${randomBytes(12).toString("hex")}.webp`;
  await saveAsset(key, img.data);
  await prisma.asset.create({ data: { key, name: (title || "stock image").slice(0, 200), mime: "image/webp", width: img.width, height: img.height, bytes: img.data.length, uploaderId } });
  return { src: `/assets/${key}`, width: img.width, height: img.height, alt: title, credit };
}

/**
 * A numbered contact sheet of search results (JPEG, base64), so AI agents can
 * see the images before choosing one instead of picking by title.
 */
export async function contactSheet(results: StockImage[]): Promise<string | null> {
  const sharp = (await import("sharp")).default;
  const W = 300, H = 200, COLS = 4, GAP = 6;
  const items = results.slice(0, 12);
  const tiles = await Promise.all(
    items.map(async (r, i) => {
      try {
        const res = await get(r.thumb, 6000);
        if (!res.ok) return null;
        const img = await sharp(Buffer.from(await res.arrayBuffer())).resize(W, H, { fit: "cover" }).toBuffer();
        const label = Buffer.from(`<svg width="${W}" height="${H}"><rect x="6" y="6" width="38" height="28" rx="6" fill="rgba(0,0,0,0.75)"/><text x="25" y="26" font-family="sans-serif" font-size="18" font-weight="700" fill="#fff" text-anchor="middle">${i + 1}</text></svg>`);
        return { input: await sharp(img).composite([{ input: label }]).toBuffer(), i };
      } catch {
        return null;
      }
    }),
  );
  const ok = tiles.filter((t): t is NonNullable<typeof t> => !!t);
  if (ok.length === 0) return null;
  const rows = Math.ceil(items.length / COLS);
  const sheet = await sharp({ create: { width: COLS * W + (COLS + 1) * GAP, height: rows * H + (rows + 1) * GAP, channels: 3, background: "#1b1d22" } })
    .composite(ok.map(({ input, i }) => ({ input, left: GAP + (i % COLS) * (W + GAP), top: GAP + Math.floor(i / COLS) * (H + GAP) })))
    .jpeg({ quality: 70 })
    .toBuffer();
  return sheet.toString("base64");
}
