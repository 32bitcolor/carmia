/**
 * Network resources of the captured tab (service worker).
 *
 * webRequest records every file the tab loads while a session runs. Images, fonts and stylesheets are
 * copied right away (with the page's cookies, usually straight from the HTTP cache), so a file behind
 * a short-lived or one-time link is still there when the capture is saved. At save time:
 * - a recorded file the capture's html mentions anywhere (an SVG <image href>, <use> sprites, …) is
 *   kept even when it's not in a src or url();
 * - each file comes from that copy, or is fetched now, or (if the worker's fetch fails) through an
 *   offscreen document; "CORS redirect compatibility" also retries without cookies.
 */
const PREFETCH_MAX = 5 * 1024 * 1024;
const CACHE_BUDGET = 150 * 1024 * 1024;
const LOG_MAX = 3000;
export const MAX_FILE = 20 * 1024 * 1024;

export interface Resource {
  url: string;
  type: string;
  status: number;
  mime: string;
  size: number;
  frameId: number;
  at: number;
}

export interface Fetched {
  buf: ArrayBuffer;
  mime: string;
}

let tabId: number | undefined;
const log: Resource[] = [];
const cache = new Map<string, Fetched>();
let cached = 0;
const queue: string[] = [];
let running = 0;

const header = (h: chrome.webRequest.HttpHeader[] | undefined, name: string) => h?.find((x) => x.name.toLowerCase() === name)?.value ?? "";

/** Start watching (call once at worker start). `current` gives the session's tab. */
export function watchResources(current: () => Promise<number | undefined>) {
  const sync = async () => {
    const t = await current();
    if (t !== tabId) {
      tabId = t;
      if (t === undefined) clearResources();
    }
  };
  void sync();
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === "local" && "session" in c) void sync();
  });
  chrome.webRequest.onCompleted.addListener(
    (d) => {
      if (tabId === undefined || d.tabId !== tabId || d.method !== "GET" || d.type === "main_frame" || d.type === "sub_frame") return;
      const r: Resource = {
        url: d.url,
        type: d.type,
        status: d.statusCode,
        mime: header(d.responseHeaders, "content-type").split(";")[0]!.trim(),
        size: Number(header(d.responseHeaders, "content-length") || 0),
        frameId: d.frameId,
        at: Date.now(),
      };
      log.push(r);
      if (log.length > LOG_MAX) log.shift();
      if (r.status === 200 && /^(image|font|stylesheet)$/.test(r.type) && r.size <= PREFETCH_MAX && !cache.has(r.url) && !queue.includes(r.url)) {
        queue.push(r.url);
        pump();
      }
    },
    { urls: ["http://*/*", "https://*/*"] },
    ["responseHeaders"],
  );
}

export function clearResources() {
  log.length = 0;
  queue.length = 0;
  cache.clear();
  cached = 0;
}

export const resourceLog = (): readonly Resource[] => log;

function keep(url: string, f: Fetched) {
  if (f.buf.byteLength > PREFETCH_MAX) return;
  cache.delete(url);
  cache.set(url, f);
  cached += f.buf.byteLength;
  for (const [u, v] of cache) {
    if (cached <= CACHE_BUDGET) break;
    cache.delete(u);
    cached -= v.buf.byteLength;
  }
}

function pump() {
  while (running < 2 && queue.length) {
    const url = queue.shift()!;
    running++;
    void workerFetch(url, "include")
      .then((f) => f && keep(url, f))
      .finally(() => {
        running--;
        pump();
      });
  }
}

async function workerFetch(url: string, credentials: RequestCredentials, failed?: (why: string) => void): Promise<Fetched | null> {
  try {
    const r = await fetch(url, { credentials, cache: "force-cache" });
    if (!r.ok) return (failed?.(`answered ${r.status}`), null);
    if (Number(r.headers.get("content-length") ?? 0) > MAX_FILE) return (failed?.("too big"), null);
    const buf = await r.arrayBuffer();
    if (buf.byteLength > MAX_FILE) return (failed?.("too big"), null);
    return { buf, mime: (r.headers.get("content-type") ?? "application/octet-stream").split(";")[0]!.trim() };
  } catch {
    failed?.("no answer, or blocked");
    return null;
  }
}

// The offscreen document: a page context, for files a service worker's fetch can't get.
let offscreenTimer: ReturnType<typeof setTimeout> | undefined;
async function ensureOffscreen() {
  const url = chrome.runtime.getURL("offscreen.html");
  const have = await chrome.runtime.getContexts?.({ contextTypes: ["OFFSCREEN_DOCUMENT" as chrome.runtime.ContextType], documentUrls: [url] }).catch(() => []);
  if (!have?.length) {
    await chrome.offscreen
      .createDocument({ url: "offscreen.html", reasons: ["BLOBS" as chrome.offscreen.Reason], justification: "Copy page files the service worker couldn't fetch, for a capture." })
      .catch(() => {}); // already open (a race)
  }
  clearTimeout(offscreenTimer);
  offscreenTimer = setTimeout(() => void chrome.offscreen.closeDocument().catch(() => {}), 30_000);
}

async function offscreenFetch(url: string): Promise<Fetched | null> {
  try {
    await ensureOffscreen();
    const r = (await chrome.runtime.sendMessage({ target: "carmia-offscreen", type: "fetch", url })) as { b64: string; mime: string } | null;
    if (!r) return null;
    const bin = atob(r.b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return { buf: u.buffer, mime: r.mime };
  } catch {
    return null;
  }
}

export interface FileResult {
  file: Fetched | null;
  via: "cache" | "worker" | "no-cookies" | "offscreen" | "failed";
  /** Failed: what the first try ran into. */
  why?: string;
}

/** A file for the capture, by the best way available. */
export async function getFile(url: string, opts: { corsCompat: boolean }): Promise<FileResult> {
  const hit = cache.get(url);
  if (hit) return { file: hit, via: "cache" };
  let why: string | undefined;
  let f = await workerFetch(url, "include", (w) => (why = w));
  if (f) return { file: f, via: "worker" };
  if (opts.corsCompat && (f = await workerFetch(url, "omit"))) return { file: f, via: "no-cookies" };
  if ((f = await offscreenFetch(url))) return { file: f, via: "offscreen" };
  return { file: null, via: "failed", why };
}

/** Files the tab loaded that the capture's html mentions but not as a src or url() (so they'd be missed). */
export function mentionedResources(html: string, known: Set<string>): string[] {
  const out: string[] = [];
  const amp = (s: string) => s.replace(/&/g, "&amp;");
  for (const r of log) {
    if (known.has(r.url) || r.status !== 200 || !/^(image|font|media|other|xmlhttprequest)$/.test(r.type)) continue;
    if (!/^(image|font|video|audio)\//.test(r.mime) && r.type !== "image" && r.type !== "font") continue;
    if (html.includes(r.url) || html.includes(amp(r.url))) out.push(r.url), known.add(r.url);
  }
  return out;
}
