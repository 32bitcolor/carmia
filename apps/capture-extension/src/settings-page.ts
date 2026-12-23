/**
 * The settings page (static/settings.html): a menu of sections down the side, one shown at a time, each with its own
 * address (#capturing, #sites…). Everything saves as it's changed.
 */
import { clearLog, readLog } from "./activity-log";
import { PATCHES, type PatchId } from "./patches";
import type { CaptureMode, Connection } from "./protocol";
import { DEFAULT_SETTINGS, getSettings, setSettings, type Settings } from "./settings";
import { ALL } from "./siteAccess";
import { currentVersion, storeInstall } from "./update";
import { showUpdate } from "./update-ui";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const all = <T extends HTMLElement>(q: string) => [...document.querySelectorAll<T>(q)];
const get = async <T>(key: string) => (await chrome.storage.local.get(key))[key] as T | undefined;

/* ------------------------------------------------------------------ the menu */

const sections = all("main > section");
function go(focus: boolean) {
  const now = sections.find((s) => `#${s.id}` === location.hash) ?? sections[0]!;
  for (const s of sections) s.hidden = s !== now;
  for (const a of all<HTMLAnchorElement>("nav a")) a.hash === `#${now.id}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  const h1 = now.querySelector("h1")!;
  document.title = `${h1.textContent} · Carmia Capture`;
  scrollTo(0, 0);
  if (focus) h1.focus({ preventScroll: true });
  if (now.id === "help") void showLog();
}
addEventListener("hashchange", () => go(true));

let hush = 0;
function say(text: string) {
  $("said").textContent = text;
  $("said").classList.add("on");
  clearTimeout(hush);
  hush = window.setTimeout(() => ($("said").classList.remove("on"), ($("said").textContent = "")), 2500);
}

/* ------------------------------------------------------------------ settings */

type Flag = "allowServiceWorkers" | "disablePatches" | "corsRedirectCompat" | "popupCompat" | "verbose";
type Hint = "hideHotkeyHints" | "hideInfoHints";
const COMPAT = ["allowServiceWorkers", "disablePatches", "corsRedirectCompat", "popupCompat"] as const;

for (const p of PATCHES) {
  const label = Object.assign(document.createElement("label"), { className: "row" });
  const input = Object.assign(document.createElement("input"), { type: "checkbox" });
  input.setAttribute("role", "switch");
  input.dataset.patch = p.id;
  label.append(Object.assign(document.createElement("span"), { className: "grow", textContent: p.label }), input);
  $("each-patch").append(label);
}

function render(s: Settings) {
  $<HTMLSelectElement>("default-mode").value = s.defaultMode ?? "click";
  // Kept as "hide", shown as what's on.
  for (const el of all<HTMLInputElement>("[data-hint]")) el.checked = !s[el.dataset.hint as Hint];
  for (const el of all<HTMLInputElement>("[data-setting]")) el.checked = s[el.dataset.setting as Flag];
  for (const el of all<HTMLInputElement>("[data-patch]")) {
    el.checked = !s.patchesOff.includes(el.dataset.patch as PatchId);
    el.disabled = s.disablePatches;
  }
  const changed = COMPAT.filter((k) => s[k]).length + s.patchesOff.length;
  $("compat-count").hidden = !changed;
  $("compat-count").textContent = changed ? String(changed) : "";
  $("compat-count").setAttribute("aria-label", `${changed} changed`);
  $<HTMLButtonElement>("reset").disabled = !changed;
}
const save = async (patch: Partial<Settings>) => (render(await setSettings(patch)), say("Saved"));

$<HTMLSelectElement>("default-mode").addEventListener("change", (e) => void save({ defaultMode: (e.target as HTMLSelectElement).value as CaptureMode }));
for (const el of all<HTMLInputElement>("[data-hint]")) el.addEventListener("change", () => void save({ [el.dataset.hint!]: !el.checked }));
for (const el of all<HTMLInputElement>("[data-setting]"))
  el.addEventListener("change", async () => {
    // The debug bundle includes an MHTML copy of the page when Chrome allows it (asked once, here).
    if (el.dataset.setting === "verbose" && el.checked) await chrome.permissions.request({ permissions: ["pageCapture"] }).catch(() => false);
    await save({ [el.dataset.setting!]: el.checked });
  });
$("each-patch").addEventListener("change", async (e) => {
  const el = e.target as HTMLInputElement;
  const off = new Set((await getSettings()).patchesOff);
  if (el.checked) off.delete(el.dataset.patch as PatchId);
  else off.add(el.dataset.patch as PatchId);
  await save({ patchesOff: [...off] });
});
$("reset").addEventListener("click", async () => {
  await save({ ...Object.fromEntries(COMPAT.map((k) => [k, DEFAULT_SETTINGS[k]])), patchesOff: [] });
  $("compatibility").querySelector("h1")!.focus(); // the button is off now
});

/* ------------------------------------------------------------------ shortcuts */

async function shortcuts() {
  const key = (await chrome.commands.getAll()).find((c) => c.name === "capture")?.shortcut;
  $("key").textContent = key || "Not set";
  $("key-help").textContent = key ? "Captures it as it is, such as with a menu open. In another tab, it moves capturing there." : "Chrome hasn't given this any keys, maybe because another extension uses them. Choose some below.";
}
$("change-key").addEventListener("click", () => void chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));
addEventListener("focus", () => void shortcuts()); // back from changing it

/* ------------------------------------------------------------------ connection and site access */

async function connection() {
  const [conn, busy] = [await get<Connection>("connection"), !!(await get("session"))];
  $("connected").hidden = $("conn-acts").hidden = !conn;
  $("not-connected").hidden = !!conn;
  $<HTMLButtonElement>("disconnect").disabled = busy;
  $("conn-busy").hidden = !busy || !conn;
  if (!conn) return;
  $("conn-server").textContent = new URL(conn.server).host;
  $("conn-who-row").hidden = !conn.user;
  $("conn-who").textContent = conn.user ? `${conn.user.name} (${conn.user.email}), ${conn.user.org}` : "";
  $("conn-how").textContent = conn.token ? "A personal token" : "Your Carmia sign-in in this browser";
  $("conn-open").onclick = () => void chrome.tabs.create({ url: `${conn.server}/captures` });
}
$("disconnect").addEventListener("click", async () => {
  await chrome.storage.local.remove(["connection", "session"]);
  await chrome.storage.local.set({ disconnected: true }); // or the popup would connect again by itself
  $("connection").querySelector("h1")!.focus();
  say("Disconnected");
});

const everySite = (o: string) => o === ALL || o === "*://*/*";
async function sites() {
  const { origins = [] } = await chrome.permissions.getAll();
  const [conn, busy] = [await get<Connection>("connection"), !!(await get("session"))];
  const builtIn = new Set(chrome.runtime.getManifest().host_permissions ?? []);
  const rows = origins.filter((o) => !everySite(o)).sort().map((o) => {
    const host = o.replace(/^https?:\/\//, "").replace(/\/\*$/, "");
    const row = Object.assign(document.createElement("div"), { className: "row" });
    const name = Object.assign(document.createElement("span"), { className: "grow" });
    name.append(Object.assign(document.createElement("b"), { textContent: host }));
    row.append(name);
    if (builtIn.has(o) || (conn && o === `${conn.server}/*`)) name.append(Object.assign(document.createElement("small"), { textContent: conn && o === `${conn.server}/*` ? "Your Carmia" : "Carmia, where captures can be saved" }));
    else {
      const b = Object.assign(document.createElement("button"), { type: "button", className: "secondary", textContent: "Remove", disabled: busy });
      b.setAttribute("aria-label", `Remove ${host}`);
      b.onclick = async () => {
        if (!(await chrome.permissions.remove({ origins: [o] }).catch(() => false))) return say("Chrome didn't remove it");
        $("sites").querySelector("h1")!.focus();
        say(`Removed ${host}`);
      };
      row.append(b);
    }
    return row;
  });
  $("site-list").replaceChildren(...rows);
  const every = $<HTMLInputElement>("all-sites");
  every.checked = origins.some(everySite);
  every.disabled = busy && every.checked;
  $("sites-busy").hidden = !busy;
}
$<HTMLInputElement>("all-sites").addEventListener("change", async (e) => {
  const on = (e.target as HTMLInputElement).checked;
  const { origins = [] } = on ? { origins: [ALL] } : await chrome.permissions.getAll();
  const what = { origins: on ? origins : origins.filter(everySite) };
  const ok = await (on ? chrome.permissions.request(what) : chrome.permissions.remove(what)).catch(() => false);
  if (ok) say("Saved");
  await sites();
});
chrome.permissions.onAdded.addListener(() => void sites());
chrome.permissions.onRemoved.addListener(() => void sites());
// Changed in the popup, or by a session starting or ending.
chrome.storage.onChanged.addListener((c, area) => {
  if (area !== "local") return;
  if ("connection" in c || "session" in c) void connection(), void sites();
  if ("settings" in c) void getSettings().then(render);
});

/* ------------------------------------------------------------------ help: the activity log */

const includeSites = () => $<HTMLInputElement>("log-sites").checked;
const showLog = async () => void ($("log-text").textContent = await readLog({ sites: includeSites() }));
$("log-sites").addEventListener("change", () => void showLog());
$("log-download").addEventListener("click", async () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([await readLog({ sites: includeSites() })], { type: "text/plain" }));
  a.download = `carmia-capture-log-${new Date().toISOString().slice(0, 10)}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  say("Saved to your downloads");
});
$("log-copy").addEventListener("click", async () => say((await navigator.clipboard.writeText(await readLog({ sites: includeSites() })).then(() => true, () => false)) ? "Copied" : "Couldn't copy. Download it instead."));
$("log-clear").addEventListener("click", async () => {
  await clearLog();
  await showLog();
  say("The log is empty now");
});
// The report starts with the questions we'd ask anyway. Nothing from the log is filled in: people add that themselves.
$<HTMLAnchorElement>("report").href = `https://github.com/32bitcolor/carmia/issues/new?${new URLSearchParams({
  title: "Carmia Capture: ",
  body: `**What were you trying to do?**\n\n\n**What happened instead?**\n\n\n**The log**\nDrag the downloaded log file here, or paste it. This page is public: check that the log holds nothing you want to keep private.\n\n\nCarmia Capture ${currentVersion()}\n`,
})}`;

/* ------------------------------------------------------------------ about */

$("version").textContent = currentVersion();
if (storeInstall()) {
  $("check-update").hidden = true;
  $("check-result").textContent = "From the Chrome Web Store: Chrome keeps it up to date.";
}
$("check-update").addEventListener("click", async () => {
  $("check-result").textContent = "Checking…";
  const { newer, reached } = await showUpdate(true);
  $("check-result").textContent = newer ? `Version ${newer.latest} is available.` : reached ? "You have the latest version." : "Couldn't reach your Carmia to check.";
});

go(false);
void getSettings().then(render);
void shortcuts();
void connection();
void sites();
void showUpdate();
