/** Advanced settings (popup → Advanced). Stored in chrome.storage.local under "settings". */
import type { PatchId } from "./patches";

export interface Settings {
  /** Let pages register service workers during a session (they're blocked by default). */
  allowServiceWorkers: boolean;
  /** Turn every page patch off (including the service-worker block and popup compatibility). */
  disablePatches: boolean;
  /** Individual page patches turned off. */
  patchesOff: PatchId[];
  /** Retry files that fail after a cross-site redirect without cookies, and without an Origin header. */
  corsRedirectCompat: boolean;
  /** Open the app's popup windows as tabs (window.open with features). */
  popupCompat: boolean;
  /** Download a debug bundle after the next capture, then turn itself off. */
  verbose: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  allowServiceWorkers: false,
  disablePatches: false,
  patchesOff: [],
  corsRedirectCompat: false,
  popupCompat: false,
  verbose: false,
};

export async function getSettings(): Promise<Settings> {
  const s = (await chrome.storage.local.get("settings")).settings as Partial<Settings> | undefined;
  return { ...DEFAULT_SETTINGS, ...(s ?? {}) };
}

export async function setSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}

/** The page-patch files to install, in order, for these settings. */
export function patchFiles(s: Settings, all: readonly { id: string }[]): string[] {
  if (s.disablePatches) return [];
  const files = all.filter((p) => !s.patchesOff.includes(p.id as PatchId)).map((p) => `patches/${p.id}.js`);
  if (!s.allowServiceWorkers) files.push("patches/service-workers.js");
  if (s.popupCompat) files.push("patches/popups.js");
  return files;
}
