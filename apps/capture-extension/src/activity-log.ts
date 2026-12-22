/**
 * The activity log: what Carmia Capture did in the last week and what went wrong, for people to send with a problem
 * report (popup → Get help). It's kept in chrome.storage.local, on this computer, and never sent anywhere by itself.
 *
 * What's private never gets in: `tidy` cuts addresses down to their site and file type, and takes out tokens, email
 * addresses and quoted names before anything is written. Sites' names are left out of the text people copy, too,
 * unless they choose to include them. Never pass captured content, page titles or collection names to `note`.
 *
 * Only the service worker writes (one writer, so nothing is lost); the popup and page scripts send it a message.
 */
export type Level = "info" | "warn" | "error";
export interface Entry {
  t: number;
  l: Level;
  /** What happened, in plain words. */
  e: string;
  /** The details, as text ("site: https://…, status: 503"). Text, because Chrome's storage puts an object's keys in alphabetical order. */
  d?: string;
}
type Detail = Record<string, string | number | boolean | null | undefined>;
export type LogMessage = { type: "log"; level: Level; event: string; detail?: Detail } | { type: "open-help" };

export const LOG_KEY = "log";
const MAX_ENTRIES = 600;
export const LOG_DAYS = 7;

const EXT = /\.(?:js|mjs|cjs|ts|tsx|jsx|css|html?|json|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|mp4|webm|pdf|zip|php|aspx?)$/i;

/** A web address as its site and, for a file, its type: "https://app.example.com/….woff2". */
function shortUrl(raw: string): string {
  try {
    const u = new URL(raw);
    const file = EXT.exec(u.pathname)?.[0].toLowerCase() ?? "";
    return `${u.protocol}//${u.host}${u.pathname === "/" && !u.search && !u.hash ? "" : `/…${file}`}`;
  } catch {
    return "(address)";
  }
}

/** Text without anything private in it. */
export function tidy(text: string, max = 400): string {
  return text
    .slice(0, 4000)
    .replace(/\bblob:(?=https?:)/gi, "")
    .replace(/\bdata:[\w.+/-]*[;,][^\s"')]*/gi, "data:…")
    .replace(/\b(?:https?|wss?):\/\/[^\s"'<>()[\]{}“”‘’]+/gi, (u) => shortUrl(u))
    .replace(/\bBearer\s+\S+/gi, "Bearer …")
    .replace(/\bcf_[A-Za-z0-9_-]{4,}/g, "cf_…")
    .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu, "(email)")
    .replace(/“[^”]*”/g, "“…”")
    .replace(/\b[A-Za-z0-9+_-]{40,}={0,2}/g, "…")
    .slice(0, max);
}

/** An error as text: its message, and where in Carmia Capture it came from. */
export function errorText(e: unknown): string {
  if (!(e instanceof Error)) return tidy(String(e));
  const at = [...(e.stack ?? "").matchAll(/chrome-extension:\/\/[a-p]+\/([\w./-]+:\d+:\d+)/g)].slice(0, 4).map((m) => m[1]);
  return tidy(`${e.name}: ${e.message}`) + (at.length ? ` (at ${at.join(" < ")})` : "");
}

const details = (d: Detail | undefined): string | undefined =>
  Object.entries(d ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}: ${typeof v === "string" ? tidy(v) : v}`)
    .join(", ") || undefined;

/** Newest entries only: a week, and never so many that storage fills up. */
export const prune = (all: Entry[], now = Date.now()) => all.filter((x) => now - x.t < LOG_DAYS * 86_400_000).slice(-MAX_ENTRIES);

let waiting: Entry[] = [];
let writing: Promise<void> = Promise.resolve();
/** Service worker only. */
export function note(e: string, d?: Detail, l: Level = "info") {
  waiting.push({ t: Date.now(), l, e: tidy(e), d: details(d) });
  // Written straight away, one write at a time: Chrome may stop the worker at any moment.
  writing = writing.then(async () => {
    if (!waiting.length) return;
    const add = waiting;
    waiting = [];
    const have = ((await chrome.storage.local.get(LOG_KEY))[LOG_KEY] as Entry[] | undefined) ?? [];
    await chrome.storage.local.set({ [LOG_KEY]: prune([...have, ...add]) });
  }).catch(() => {});
}

/** The popup and page scripts: pass it to the worker. */
export const tellLog = (event: string, detail?: Detail, level: Level = "info") => void chrome.runtime.sendMessage({ type: "log", level, event, detail } satisfies LogMessage).catch(() => {});

export async function clearLog() {
  await chrome.storage.local.remove(LOG_KEY);
}

/** What the log's reader needs to know about this browser and its set-up. */
export interface About {
  version: string;
  store: boolean;
  browser: string;
  system: string;
  server: string | null;
  /** Connected with a pasted token rather than the browser's sign-in. */
  token?: boolean;
  allSites: boolean;
  shortcut: string;
  settings: string[];
  session: string | null;
}

/** The log as text. Sites are numbered instead of named, unless asked for. */
export function logText(entries: Entry[], about: About, opts: { sites: boolean }): string {
  const hide = opts.sites ? (s: string) => s : hideSites(entries, about.server);
  const own = about.server ? (about.server === "https://web.carmia.io" ? "web.carmia.io" : `another server, over ${about.server.split(":")[0]}${opts.sites ? ` (${new URL(about.server).host})` : ""}`) : "not connected";
  const head = [
    `Carmia Capture ${about.version} (${about.store ? "from the Chrome Web Store" : "installed from a zip"})`,
    `Browser: ${about.browser} on ${about.system}`,
    `Carmia: ${own}${about.server ? (about.token ? ", with a personal token" : ", with the browser's sign-in") : ""}`,
    `Access to all sites: ${about.allSites ? "yes" : "no"}`,
    `Capture shortcut: ${about.shortcut || "none"}`,
    `Settings changed: ${about.settings.join(", ") || "none"}`,
    `Capturing now: ${about.session ?? "no"}`,
    `Log made: ${new Date().toISOString().slice(0, 19).replace("T", " ")} (times are UTC)`,
  ];
  const lines = entries.map((x) => {
    const d = x.d ? ` · ${x.d}` : "";
    return `${new Date(x.t).toISOString().slice(0, 19).replace("T", " ")} ${x.l === "info" ? "     " : x.l === "warn" ? "WARN " : "ERROR"} ${hide(x.e + d)}`;
  });
  return `${head.join("\n")}\n\n${lines.length ? lines.join("\n") : `Nothing has happened in the last ${LOG_DAYS} days.`}\n`;
}

/** The same site gets the same number throughout, so a reader can still follow what happened. */
function hideSites(entries: Entry[], server: string | null): (s: string) => string {
  const names = new Map<string, string>();
  if (server) names.set(new URL(server).host, "your-carmia");
  // web.carmia.io is Carmia's own address: nothing to hide.
  const name = (host: string) => {
    const h = host.toLowerCase();
    if (h === "web.carmia.io") return h;
    if (!names.has(h)) names.set(h, `site-${[...names.values()].filter((v) => v.startsWith("site-")).length + 1}`);
    return names.get(h)!;
  };
  const urls = (s: string) => s.replace(/\b(https?|wss?):\/\/([^\s/,)]+)/gi, (_, p: string, h: string) => `${p}://${name(h)}`);
  for (const x of entries) urls(`${x.e} ${x.d ?? ""}`); // number them in order
  return (s) =>
    urls(s)
      // A site named without https:// (in a message, say), or an address on the network. File names aren't sites.
      .replace(/(?<![\w./…-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?![\w-])/gi, (h) => (EXT.test(h.replace(/:\d+$/, "")) ? h : name(h)))
      .replace(/(?<![\w.-])\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?!\w|\.\d)/g, (h) => name(h));
}

/** Collect it all (from the popup). */
export async function readLog(opts: { sites: boolean }): Promise<string> {
  const got = await chrome.storage.local.get([LOG_KEY, "connection", "settings", "session"]);
  const nav = navigator as Navigator & { userAgentData?: { brands: { brand: string; version: string }[]; platform: string } };
  const brand = nav.userAgentData?.brands.filter((b) => !/not.?a.?brand/i.test(b.brand)).sort((a, b) => Number(a.brand === "Chromium") - Number(b.brand === "Chromium"))[0];
  const session = got.session as { mode?: string; captures?: unknown[]; recapture?: unknown } | undefined;
  const manifest = chrome.runtime.getManifest();
  return logText(prune((got[LOG_KEY] as Entry[] | undefined) ?? []), {
    version: manifest.version,
    store: "update_url" in manifest,
    browser: brand ? `${brand.brand} ${/Chrome\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? brand.version}` : (/Chrome\/[\d.]+/.exec(navigator.userAgent)?.[0] ?? "unknown"),
    system: nav.userAgentData?.platform || navigator.platform,
    server: (got.connection as { server?: string } | undefined)?.server ?? null,
    token: !!(got.connection as { token?: string } | undefined)?.token,
    allSites: await chrome.permissions.contains({ origins: ["<all_urls>"] }).catch(() => false),
    shortcut: (await chrome.commands.getAll().catch(() => [])).find((c) => c.name === "capture")?.shortcut ?? "",
    settings: Object.entries((got.settings as Record<string, unknown> | undefined) ?? {}).filter(([, v]) => (Array.isArray(v) ? v.length : v)).map(([k, v]) => (Array.isArray(v) ? `${k} (${v.join(" ")})` : k)),
    session: session ? `yes (${session.recapture ? "recapture, " : ""}${session.mode ?? "click"}, ${session.captures?.length ?? 0} taken)` : null,
  }, opts);
}
