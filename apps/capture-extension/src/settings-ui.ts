/** The popup's Advanced settings (see settings.ts). */
import { PATCHES, type PatchId } from "./patches";
import { getSettings, setSettings, type Settings } from "./settings";

type Flag = "allowServiceWorkers" | "disablePatches" | "corsRedirectCompat" | "popupCompat" | "verbose";

export async function mountAdvanced() {
  const s = await getSettings();
  const box = document.getElementById("patches")!;
  for (const p of PATCHES) {
    const label = document.createElement("label");
    label.className = "opt";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.dataset.patch = p.id;
    const b = document.createElement("span");
    b.textContent = p.label;
    b.style.gridColumn = "2";
    label.append(input, b);
    box.append(label);
  }
  const render = (s: Settings) => {
    for (const el of document.querySelectorAll<HTMLInputElement>("[data-setting]")) el.checked = s[el.dataset.setting as Flag];
    for (const el of document.querySelectorAll<HTMLInputElement>("[data-patch]")) {
      el.checked = !s.patchesOff.includes(el.dataset.patch as PatchId);
      el.disabled = s.disablePatches;
    }
  };
  render(s);
  if (s.verbose || s.disablePatches || s.allowServiceWorkers || s.corsRedirectCompat || s.popupCompat || s.patchesOff.length) (document.getElementById("advanced") as HTMLDetailsElement).open = true;

  for (const el of document.querySelectorAll<HTMLInputElement>("[data-setting]"))
    el.addEventListener("change", async () => {
      const key = el.dataset.setting as Flag;
      // The debug bundle includes an MHTML copy of the page when Chrome allows it (asked once, here).
      if (key === "verbose" && el.checked) await chrome.permissions.request({ permissions: ["pageCapture"] }).catch(() => false);
      render(await setSettings({ [key]: el.checked }));
    });
  box.addEventListener("change", async (e) => {
    const el = e.target as HTMLInputElement;
    const id = el.dataset.patch as PatchId;
    const cur = await getSettings();
    const off = new Set(cur.patchesOff);
    if (el.checked) off.delete(id);
    else off.add(id);
    render(await setSettings({ patchesOff: [...off] }));
  });
}
