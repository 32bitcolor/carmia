/** "Carmia Capture X is available", in the popup and under Settings → About. Copies from the store never see it: Chrome updates those. */
import { checkForUpdate, compareVersions, currentVersion, type UpdateInfo } from "./update";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Look for a newer version and show it if there is one. Returns it, or what was found out (null: Carmia didn't answer). */
export async function showUpdate(force = false): Promise<{ newer: UpdateInfo | null; reached: boolean }> {
  const busy = !!(await chrome.storage.local.get("session")).session;
  const info = await checkForUpdate(force);
  const newer = info && compareVersions(info.latest, currentVersion()) > 0 ? info : null;
  $("update").hidden = !newer;
  if (newer) {
    $("update-latest").textContent = newer.latest;
    $("update-current").textContent = currentVersion();
    $("update-download").onclick = () => void chrome.tabs.create({ url: newer.download, active: false });
    $("update-reload").onclick = () => chrome.runtime.reload();
    $<HTMLButtonElement>("update-reload").disabled = busy;
    $("update-busy").hidden = !busy;
  }
  return { newer, reached: !!info };
}
