/**
 * Service-worker side of capture fidelity, hooked into background.ts:
 *
 * - frames: learns which frame id introduced which key (frames.ts), asks cross-origin frames for their
 *   own captures and stitches them into their parents as srcdoc (ids renumbered so they stay unique),
 *   with a timeout that leaves the empty placeholder; clicks inside frames become the capture's anchor;
 * - prepares a capture for upload: blob: files, files the page loaded that the html mentions, the
 *   :hover rewrite in fetched stylesheets.
 */
import type { FrameClick, FrameSnapshot, RawCapture, ToBar, ToFidelity } from "./protocol";

const FRAME_TIMEOUT = 4000;
const CLICK_FRESH = 8000;

/** key → frame id, per tab (kept in session storage: the worker may restart during a session). */
const tokens = new Map<number, Map<string, number>>();
async function tokensOf(tabId: number): Promise<Map<string, number>> {
  let m = tokens.get(tabId);
  if (!m) {
    const stored = (await chrome.storage.session.get(`ft:${tabId}`))[`ft:${tabId}`] as Record<string, number> | undefined;
    tokens.set(tabId, (m = new Map(Object.entries(stored ?? {}))));
  }
  return m;
}
async function remember(tabId: number, token: string, frameId: number) {
  const m = await tokensOf(tabId);
  m.set(token, frameId);
  if (m.size > 500) m.delete(m.keys().next().value!);
  await chrome.storage.session.set({ [`ft:${tabId}`]: Object.fromEntries(m) }).catch(() => {});
}
export async function forgetTab(tabId: number) {
  tokens.delete(tabId);
  await chrome.storage.session.remove(`ft:${tabId}`).catch(() => {});
}

let pending: { tabId: number; frameId: number; at: number; click: FrameClick } | null = null;

/**
 * Messages for fidelity, from frames.ts. Returns undefined when the message isn't one of ours (the
 * caller handles it), otherwise whether a reply will follow.
 */
export function onFidelityMessage(m: { type?: string }, sender: chrome.runtime.MessageSender, sessionTab: () => Promise<number | undefined>): boolean | undefined {
  const tabId = sender.tab?.id;
  const frameId = sender.frameId ?? 0;
  if (m.type === "frame-hello") {
    if (tabId !== undefined) void remember(tabId, (m as Extract<ToFidelity, { type: "frame-hello" }>).token, frameId);
    return false;
  }
  if (m.type === "frame-click") {
    void (async () => {
      if (tabId === undefined || (await sessionTab()) !== tabId) return;
      const { click } = m as Extract<ToFidelity, { type: "frame-click" }>;
      await remember(tabId, click.token, frameId);
      pending = { tabId, frameId, at: Date.now(), click };
      const msg: ToBar = { type: "capture-now", frame: { token: click.token, path: click.path, x: click.x, y: click.y } };
      await chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }).catch(() => {});
    })();
    return false;
  }
  return undefined;
}

const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const ID_ANY = /data-cf=(?:"|(?:&amp;)*&quot;)(\d+)/g;
const PLACEHOLDER = /<iframe data-cf="(\d+)" data-cf-crossorigin data-cf-frame="([^"]*)"([^>]*)><\/iframe>/g;

function maxId(html: string): number {
  let max = 0;
  for (const m of html.matchAll(ID_ANY)) max = Math.max(max, Number(m[1]));
  return max;
}

async function askFrame(tabId: number, frameId: number): Promise<FrameSnapshot | null> {
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), FRAME_TIMEOUT));
  const answer = chrome.tabs
    .sendMessage(tabId, { type: "cf-frame-serialize" }, { frameId })
    .then((r: FrameSnapshot | { error: string } | undefined) => (r && "html" in r ? r : null))
    .catch(() => null);
  return Promise.race([answer, timeout]);
}

export interface StitchLog {
  stitched: number;
  timedOut: string[];
  unknown: string[];
}

/** Put cross-origin frames' own captures into their placeholders. Mutates and returns raw. */
export async function stitchFrames(tabId: number, raw: RawCapture, log: StitchLog = { stitched: 0, timedOut: [], unknown: [] }): Promise<RawCapture> {
  if (!raw.html.includes("data-cf-frame=")) return raw;
  const map = await tokensOf(tabId);
  let next = maxId(raw.html) + 1;
  const click = pending && pending.tabId === tabId && Date.now() - pending.at < CLICK_FRESH ? pending : null;
  const blobs = { ...(raw.blobs ?? {}) };
  const sheets = new Set(raw.sheets);

  async function fill(html: string, boxes: Record<string, { x: number; y: number }>, origin: { x: number; y: number }, depth: number): Promise<string> {
    const parts: string[] = [];
    let last = 0;
    for (const m of [...html.matchAll(PLACEHOLDER)]) {
      const [whole, id, key, rest] = m as unknown as [string, string, string, string];
      parts.push(html.slice(last, m.index));
      last = m.index! + whole.length;
      const frameId = map.get(key);
      if (frameId === undefined || depth > 6) {
        log.unknown.push(key);
        parts.push(whole);
        continue;
      }
      const useClick = click && click.frameId === frameId ? click : null;
      const snap = useClick ? useClick.click.snapshot : await askFrame(tabId, frameId);
      if (!snap) {
        log.timedOut.push(key);
        parts.push(whole);
        continue;
      }
      // Renumber the frame's ids after everything so far.
      const offset = next - 1;
      const shift = (cf: string) => String(Number(cf) + offset);
      let inner = snap.html.replace(/data-cf="(\d+)"/g, (_x, n: string) => `data-cf="${shift(n)}"`);
      next = Math.max(next, maxId(inner) + 1);
      for (const s of snap.scroll) raw.scroll.push({ ...s, cf: shift(s.cf) });
      for (const s of snap.sheets) sheets.add(s);
      Object.assign(blobs, snap.blobs);
      const box = boxes[key] ?? { x: 0, y: 0 };
      const at = { x: origin.x + box.x, y: origin.y + box.y };
      if (useClick && useClick.click.cf && !raw.click) raw.click = { cf: shift(useClick.click.cf), x: at.x + useClick.click.x, y: at.y + useClick.click.y };
      inner = await fill(inner, snap.frames, at, depth + 1);
      log.stitched++;
      parts.push(`<iframe data-cf="${id}"${rest} srcdoc="${escAttr(inner)}"></iframe>`);
    }
    parts.push(html.slice(last));
    return parts.join("");
  }

  raw.html = await fill(raw.html, raw.frames ?? {}, { x: 0, y: 0 }, 0);
  raw.sheets = [...sheets];
  raw.blobs = blobs;
  if (click) pending = null;
  return raw;
}

/** data: URL → bytes. */
export function dataUrlBytes(url: string): { buf: ArrayBuffer; mime: string } | null {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url);
  if (!m) return null;
  const mime = m[1] || "application/octet-stream";
  if (m[2]) {
    const bin = atob(m[3]!);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return { buf: u.buffer, mime };
  }
  return { buf: new TextEncoder().encode(decodeURIComponent(m[3]!)).buffer as ArrayBuffer, mime };
}
