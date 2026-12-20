/**
 * Service worker: keeps the capture session, re-injects the bar after each page load, and saves
 * captures: fetches cross-origin stylesheets and every file the page uses (with the page's cookies,
 * through the extension's host permission), uploads the files Carmia doesn't have yet (by SHA-256),
 * then the capture itself.
 */
import { assetUrls, fillSheets, replaceUrls } from "@carmia/capture";
import type { CaptureResult, Connection, RawCapture, Session, ToBar, ToWorker } from "./protocol";
import { absoluteCssUrls } from "./serialize";

const MAX_FILE = 20 * 1024 * 1024;
const VERSION = chrome.runtime.getManifest().version;

const get = async <T>(key: string) => (await chrome.storage.local.get(key))[key] as T | undefined;
const set = (key: string, value: unknown) => chrome.storage.local.set({ [key]: value });

export async function api<T>(conn: Connection, path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(conn.server + path, { ...init, headers: { authorization: `Bearer ${conn.token}`, ...(init.headers ?? {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as { error?: string }).error ?? `Carmia answered ${r.status}.`);
  return body as T;
}

async function sha256(buf: ArrayBuffer) {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function fetchFile(url: string): Promise<{ buf: ArrayBuffer; mime: string } | null> {
  try {
    const r = await fetch(url, { credentials: "include", cache: "force-cache" });
    if (!r.ok) return null;
    const len = Number(r.headers.get("content-length") ?? 0);
    if (len > MAX_FILE) return null;
    const buf = await r.arrayBuffer();
    if (buf.byteLength > MAX_FILE) return null;
    return { buf, mime: (r.headers.get("content-type") ?? "application/octet-stream").split(";")[0]!.trim() };
  } catch {
    return null;
  }
}

/** Run fn over items, n at a time. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]!);
    }
  }));
  return out;
}

async function gzip(text: string): Promise<Blob> {
  const s = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(s).blob();
}

async function save(raw: RawCapture): Promise<CaptureResult> {
  const conn = await get<Connection>("connection");
  const session = await get<Session>("session");
  if (!conn || !session) return { ok: false, error: "Connect to Carmia and start a capture session first." };

  // 1. Cross-origin stylesheets, read here instead.
  let html = raw.html;
  if (raw.sheets.length) {
    const texts = new Map<string, string>();
    await pool(raw.sheets, 6, async (href) => {
      const f = await fetchFile(href);
      if (f) texts.set(href, absoluteCssUrls(new TextDecoder().decode(f.buf), href));
    });
    html = fillSheets(html, texts);
  }

  // 2. Files: hash, keep the ones Carmia hasn't got, refer to them as cf-asset:<sha>.
  const urls = [...assetUrls(html)];
  const files = new Map<string, { sha: string; mime: string; buf: ArrayBuffer }>();
  let missing = 0;
  await pool(urls, 6, async (url) => {
    let f: { buf: ArrayBuffer; mime: string } | null;
    if (url.startsWith("data:")) {
      if (url.length < 2048) return; // small inline icons stay inline
      f = await fetch(url).then(async (r) => ({ buf: await r.arrayBuffer(), mime: r.headers.get("content-type") ?? "application/octet-stream" })).catch(() => null);
    } else f = await fetchFile(url);
    if (!f) return void missing++;
    files.set(url, { sha: await sha256(f.buf), mime: f.mime, buf: f.buf });
  });
  const shas = [...new Set([...files.values()].map((f) => f.sha))];
  try {
    const { missing: need } = shas.length ? await api<{ missing: string[] }>(conn, "/api/captures/assets/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sha256: shas }) }) : { missing: [] };
    const want = new Set(need);
    const uploads = [...files.values()].filter((f) => want.has(f.sha) && (want.delete(f.sha), true));
    await pool(uploads, 4, (f) => api(conn, `/api/captures/assets/${f.sha}`, { method: "PUT", headers: { "content-type": f.mime }, body: f.buf }));
    html = replaceUrls(html, new Map([...files].map(([url, f]) => [url, `cf-asset:${f.sha}`])));

    // 3. The capture.
    const body = {
      format: "cf-capture/1",
      url: raw.url,
      title: raw.title,
      viewport: raw.viewport,
      html,
      scroll: raw.scroll,
      click: raw.click,
      assets: [...new Map([...files.values()].map((f) => [f.sha, { sha256: f.sha, mime: f.mime }])).values()],
      capturedAt: raw.capturedAt,
      extension: VERSION,
    };
    const r = await api<{ count: number }>(conn, `/api/captures/collections/${session.collectionId}/captures`, {
      method: "POST",
      headers: { "content-type": "application/json", "content-encoding-cf": "gzip" },
      body: await gzip(JSON.stringify(body)),
    });
    session.count = r.count;
    await set("session", session);
    return { ok: true, count: r.count, missingAssets: missing };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "That capture didn't save." };
  }
}

async function inject(tabId: number) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] }).catch(() => {});
}

export async function startSession(s: Session) {
  await set("session", s);
  await inject(s.tabId);
}

chrome.runtime.onMessage.addListener((m: ToWorker | { type: "start"; session: Session }, sender, reply) => {
  (async () => {
    const session = await get<Session>("session");
    if (m.type === "start") return startSession(m.session).then(() => ({ ok: true }));
    if (m.type === "session") return sender.tab?.id === session?.tabId ? session : null;
    if (m.type === "capture") return sender.tab?.id === session?.tabId ? save(m.capture) : { ok: false, error: "This tab isn't being captured." };
    if (m.type === "set-click-to-capture") {
      if (session) await set("session", { ...session, clickToCapture: m.on });
      return { ok: true };
    }
    if (m.type === "finish") {
      await chrome.storage.local.remove("session");
      const conn = await get<Connection>("connection");
      if (conn && session) await chrome.tabs.create({ url: `${conn.server}/captures/${session.collectionId}` });
      return { ok: true };
    }
    return null;
  })().then(reply, (e) => reply({ ok: false, error: String(e) }));
  return true; // reply asynchronously
});

// Keep the bar on the captured tab across page loads.
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.status !== "complete") return;
  const session = await get<Session>("session");
  if (session?.tabId === tabId) await inject(tabId);
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const session = await get<Session>("session");
  if (session?.tabId === tabId) await chrome.storage.local.remove("session");
});

chrome.commands.onCommand.addListener(async (command) => {
  const session = await get<Session>("session");
  if (command === "capture" && session) await chrome.tabs.sendMessage(session.tabId, { type: "capture-now" } satisfies ToBar).catch(() => {});
});
