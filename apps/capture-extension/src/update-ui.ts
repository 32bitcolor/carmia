/** "Carmia Capture X is available", in the popup and under Settings → About. Copies from the store never see it: Chrome updates those. */
import { askStore, checkForUpdate, compareVersions, currentVersion, storeInstall, type UpdateInfo } from "./update";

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

/** "Check for updates", in the popup's menu and under Settings → About: what it found, in words, in `result`. */
export async function lookForUpdate(result: HTMLElement) {
  const say = (text: string, ...more: Node[]) => result.replaceChildren(text, ...more);
  const mine = currentVersion();
  say("Checking for updates…");
  if (!storeInstall()) {
    const { newer, reached } = await showUpdate(true);
    return say(newer ? `Version ${newer.latest} is available.` : reached ? `You have the latest version, ${mine}.` : "Couldn't reach your Carmia to check. Try again in a moment.");
  }
  const r = await askStore();
  if (r.status === "none") return say(`You have the latest version, ${mine}.`);
  if (r.status === "throttled") return say("Chrome has just checked and won't again for a while. It also updates Carmia Capture by itself, usually within a few hours.");
  if (r.status === "failed") return say("Couldn't ask the Chrome Web Store. Try again in a moment.");
  if (r.status === "coming") return say(`Version ${r.version} is on its way. Chrome installs it by itself.`);
  if ((await chrome.storage.local.get("session")).session) return say(`Version ${r.version} is ready. Finish capturing first: updating ends the session.`);
  const now = document.createElement("button");
  now.type = "button";
  now.className = "secondary";
  now.textContent = "Update now";
  now.addEventListener("click", () => chrome.runtime.reload());
  say(`Version ${r.version} is ready. `, now);
}
