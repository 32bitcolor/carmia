/**
 * Update check. Carmia Capture is installed unpacked (Load unpacked), and Chrome never lets an extension
 * replace its own files, so updating takes three steps: download the new zip from your Carmia, unzip it over
 * the extension's folder, then Reload (chrome.runtime.reload(), which loads the files now on disk).
 *
 * Your Carmia serves the version it offers at /downloads/carmia-capture.json ({ version }), next to the zip.
 * The answer is kept for six hours; "Check for updates" (Settings → About) asks again.
 */
import type { Connection } from "./protocol";

export const DEFAULT_SERVER = "https://web.carmia.io";
const KEY = "update";
const EVERY = 6 * 60 * 60 * 1000;

export interface UpdateInfo {
  /** The version your Carmia offers. */
  latest: string;
  /** Where to download it. */
  download: string;
  checked: number;
}

export const currentVersion = () => chrome.runtime.getManifest().version;

/**
 * Installed from the Chrome Web Store: Chrome updates it on its own, so none of the download-and-reload steps
 * apply. Chrome adds update_url to the manifest of every store install (an unpacked copy has none).
 */
export const storeInstall = () => "update_url" in chrome.runtime.getManifest();

/** -1, 0 or 1: dotted versions compared number by number ("0.10.0" is newer than "0.9.3"). */
export function compareVersions(a: string, b: string) {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

async function server() {
  const conn = (await chrome.storage.local.get("connection")).connection as Connection | undefined;
  return conn?.server ?? DEFAULT_SERVER;
}

/** What your Carmia offers (from the six-hour cache unless `force`), or null when it can't be reached. */
export async function checkForUpdate(force = false): Promise<UpdateInfo | null> {
  if (storeInstall()) return null;
  const base = await server();
  const cached = (await chrome.storage.local.get(KEY))[KEY] as (UpdateInfo & { server?: string }) | undefined;
  if (!force && cached && cached.server === base && Date.now() - cached.checked < EVERY) return cached;
  try {
    const r = await fetch(`${base}/downloads/carmia-capture.json`, { cache: "no-store", credentials: "omit" });
    if (!r.ok) return null;
    const { version } = (await r.json()) as { version?: unknown };
    if (typeof version !== "string" || !/^\d+(\.\d+){0,3}$/.test(version)) return null;
    const info = { latest: version, download: `${base}/downloads/carmia-capture.zip`, checked: Date.now(), server: base };
    await chrome.storage.local.set({ [KEY]: info });
    return info;
  } catch {
    return null;
  }
}

/** The newer version your Carmia offers, if there is one (cached answer only: no network). */
export async function pendingUpdate(): Promise<UpdateInfo | null> {
  if (storeInstall()) return null;
  const cached = (await chrome.storage.local.get(KEY))[KEY] as UpdateInfo | undefined;
  return cached && compareVersions(cached.latest, currentVersion()) > 0 ? cached : null;
}
