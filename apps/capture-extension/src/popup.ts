import { clearLog, errorText, readLog, tellLog } from "./activity-log";
import { asUser, SignedOutError } from "./api";
import type { CaptureMode, Connection, Session, Settings } from "./protocol";
import { mountAdvanced } from "./settings-ui";
import { offLimits } from "./siteAccess";
import { checkForUpdate, compareVersions, currentVersion, DEFAULT_SERVER, storeInstall, type UpdateInfo } from "./update";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const get = async <T>(key: string) => (await chrome.storage.local.get(key))[key] as T | undefined;

interface Collection {
  id: string;
  name: string;
  count: number;
}

async function call<T>(conn: Connection, path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(conn.server + path, asUser(conn, { ...init, headers: { "content-type": "application/json", ...(init.headers ?? {}) } }));
  const body = await r.json().catch(() => ({}));
  if (r.status === 401 && !conn.token) throw new SignedOutError();
  if (!r.ok) throw new Error((body as { error?: string }).error ?? (r.status === 401 ? "That token isn't valid." : `Carmia answered ${r.status}.`));
  return body as T;
}

type View = "connect" | "signed-out" | "ready" | "running" | "settings" | "help";
let view: View = "connect";
function show(id: View) {
  if (id !== "settings" && id !== "help") view = id;
  for (const s of ["connect", "signed-out", "ready", "running", "settings", "help"]) $(s).hidden = s !== id;
}

/** The capture shortcut, as set at chrome://extensions/shortcuts (Alt+Shift+C unless changed; read in main()). */
let KEY = /Mac/i.test(navigator.platform) ? "Option+Shift+C" : "Alt+Shift+C";
const keys = () => (KEY ? `Shift+click or ${KEY}` : "Shift+click");
const MODE_HELP = (): Record<string, string> => ({
  click: `Each click captures the screen just before it and marks what you clicked. ${keys()} captures without clicking through (an open menu, a hover).`,
  manual: KEY ? `Capture with the bar's Capture button, Shift+click (marks what you clicked, without clicking it) or ${KEY}.` : "Capture with the bar's Capture button or Shift+click (marks what you clicked, without clicking it).",
  screenshot: `A picture of the visible area, with the bar's button or ${keys()}. Pictures can't be edited like captured pages.`,
  "click-screenshot": "A picture of the visible area on each click.",
});
const modeHelp = () => ($("mode-help").textContent = MODE_HELP()[document.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value ?? "click"] ?? "");
document.querySelectorAll<HTMLInputElement>('input[name="mode"]').forEach((r) => r.addEventListener("change", modeHelp));
modeHelp();

async function ready(conn: Connection) {
  show("ready");
  $("who").textContent = conn.user ? `${conn.user.name} · ${conn.user.org} · ${new URL(conn.server).host}` : new URL(conn.server).host;
  const sel = $<HTMLSelectElement>("collection");
  sel.replaceChildren();
  const { collections } = await call<{ collections: Collection[] }>(conn, "/api/captures/collections").catch((e) => (tellLog("Couldn't list collections", { error: errorText(e) }, "error"), { collections: [] as Collection[] }));
  const add = (value: string, label: string) => sel.add(new Option(label, value));
  add("__new", "New collection…");
  for (const c of collections) add(c.id, `${c.name} (${c.count})`);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  sel.value = "__new";
  $<HTMLInputElement>("new-name").value = tab?.title?.slice(0, 80) ?? "";
  const sync = () => ($("new-wrap").hidden = sel.value !== "__new");
  sel.onchange = sync;
  sync();
}

async function main() {
  const session = await get<Session>("session");
  if (session) {
    show("running");
    $("running-name").textContent = session.collectionName;
    $("running-count").textContent = `${session.count} screen${session.count === 1 ? "" : "s"}`;
    return running(session);
  }
  const conn = await get<Connection>("connection");
  if (conn?.token) {
    await ready(conn);
    // Signed in here as the same person? Then the token isn't needed.
    const me = await whoIsSignedIn(conn.server).catch(() => null);
    $("drop-token").hidden = !me || me.email !== conn.user?.email;
    return;
  }
  if (conn) return withSignIn(conn.server);
  // Not connected. Signed in to a Carmia we may reach already? Then that's all it takes, unless they disconnected.
  // Only for web.carmia.io, and a Carmia they've connected to before: any page can claim to be a Carmia, and captures
  // must never go to one the person didn't choose. A Carmia in this tab just fills in the address.
  if (!(await get<boolean>("disconnected"))) {
    for (const server of new Set([(await get<string>("lastServer")) ?? DEFAULT_SERVER, DEFAULT_SERVER])) {
      const me = await whoIsSignedIn(server).catch(() => null);
      if (me) return connected({ server, user: me });
    }
  }
  show("connect");
  $<HTMLInputElement>("server").value = (await carmiaInThisTab()) ?? (await get<string>("lastServer")) ?? DEFAULT_SERVER;
}

/** What to do next depends on the tab the popup was opened on: the captured one, another one, or one nobody can capture. */
async function running(session: Session) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const captured = await chrome.tabs.get(session.tabId).catch(() => null);
  const here = tab?.id === session.tabId;
  const why = offLimits(tab?.url);
  const bar = here && !why && !!(await chrome.tabs.sendMessage(session.tabId, { type: "ping" }, { frameId: 0 }).catch(() => false));
  $("running-where").textContent = here
    ? bar
      ? "Use the bar at the bottom of the page. Finish there when you're done."
      : why
        ? `${why} Go to the app you want to capture, then open Carmia Capture there.`
        : "The bar isn't on this page yet."
    : `You're capturing another tab${captured?.title ? `: ${captured.title.slice(0, 60)}` : ""}.${why ? ` ${why}` : ""}`;
  $("use-this-tab").hidden = here || !!why;
  $("show-captured").hidden = here;
  $("show-bar").hidden = !here || bar || !!why;
  const move = async () => {
    $("running-err").textContent = "";
    const r = (await chrome.runtime.sendMessage({ type: "use-tab", tabId: tab!.id! }).catch(() => null)) as { ok: boolean; error?: string } | null;
    if (r?.ok) window.close();
    else $("running-err").textContent = r?.error ?? "Carmia Capture didn't answer. Try again.";
  };
  $("use-this-tab").onclick = $("show-bar").onclick = () => void move();
  $("show-captured").onclick = () => void chrome.runtime.sendMessage({ type: "show-tab" }).then(() => window.close(), () => {});
}

type Me = NonNullable<Connection["user"]>;
/** The person signed in to this Carmia in this browser. Throws SignedOutError when nobody is. */
async function whoIsSignedIn(server: string): Promise<Me> {
  const me = await call<Me>({ server }, "/api/captures/session");
  if (!me.email) throw new Error("That address isn't a Carmia. Check it, or ask whoever runs yours.");
  return { name: me.name, email: me.email, org: me.org };
}

/** Connected with the browser's sign-in: check it's still there, and whose it is (they may have switched). */
async function withSignIn(server: string) {
  try {
    await connected({ server, user: await whoIsSignedIn(server) });
  } catch (e) {
    if (e instanceof SignedOutError) {
      $("out-host").textContent = new URL(server).host;
      return show("signed-out");
    }
    tellLog("Couldn't reach Carmia with the browser's sign-in", { server, error: errorText(e) }, "error");
    show("connect");
    $<HTMLInputElement>("server").value = server;
    $("connect-err").textContent = e instanceof Error && !/fetch/i.test(e.message) ? e.message : `Couldn't reach ${server}.`;
  }
}

async function connected(conn: Connection) {
  await chrome.storage.local.set({ connection: conn, lastServer: conn.server });
  await chrome.storage.local.remove("disconnected");
  $("drop-token").hidden = true;
  await ready(conn);
}

/** The Carmia open in this tab, if it is one (pages say so in their head). Opening the popup lets us look at this tab only. */
async function carmiaInThisTab(): Promise<string | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:/.test(tab.url ?? "")) return null;
  const found = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => document.querySelector('meta[name="application-name"]')?.getAttribute("content") === "Carmia" }).catch(() => []);
  return found[0]?.result ? new URL(tab.url!).origin : null;
}

$("sign-in").addEventListener("click", async () => {
  const conn = await get<Connection>("connection");
  if (conn) await chrome.tabs.create({ url: `${conn.server}/login` });
});
$("other-carmia").addEventListener("click", async () => {
  $<HTMLInputElement>("server").value = (await get<Connection>("connection"))?.server ?? DEFAULT_SERVER;
  show("connect");
});
$("use-sign-in").addEventListener("click", async () => {
  const conn = (await get<Connection>("connection"))!;
  await withSignIn(conn.server); // the token goes: connected() stores the connection without it
});

$<HTMLFormElement>("connect").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("connect-err");
  err.textContent = "";
  let server: string;
  try {
    server = new URL($<HTMLInputElement>("server").value.trim()).origin;
  } catch {
    err.textContent = "Enter your Carmia address, like https://web.carmia.io.";
    return;
  }
  // Carmia Capture asks for no sites at install: it asks for your Carmia's now (web.carmia.io is built in).
  const granted = await chrome.permissions.request({ origins: [`${server}/*`] }).catch(() => false);
  if (!granted) tellLog("Couldn't connect: access to the Carmia address wasn't allowed", { server }, "warn");
  if (!granted) return void (err.textContent = `Carmia Capture needs access to ${new URL(server).host} to connect. Select Connect again and allow it.`);
  const token = $<HTMLInputElement>("token").value.trim();
  $<HTMLInputElement>("token").value = "";
  if (!token) return withSignIn(server).then(async () => {
    // Remembered, so opening the popup after signing in is enough.
    if (view === "signed-out") await chrome.storage.local.set({ connection: { server } satisfies Connection });
  });
  const conn: Connection = { server, token };
  try {
    const me = await call<{ name: string; email: string; org: string }>(conn, "/api/captures/session");
    conn.user = { name: me.name, email: me.email, org: me.org };
    await connected(conn);
  } catch (x) {
    tellLog("Couldn't connect", { server, error: errorText(x) }, "error");
    err.textContent = x instanceof Error && !/fetch/i.test(x.message) ? x.message : `Couldn't reach ${server}.`;
  }
});

$<HTMLFormElement>("start").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("start-err");
  err.textContent = "";
  const conn = (await get<Connection>("connection"))!;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const why = offLimits(tab?.url);
  if (!tab?.id || why) return void (err.textContent = `${why ?? "This tab can't be captured."} Open the web app you want to capture, then start there.`);
  const sel = $<HTMLSelectElement>("collection");
  try {
    let id = sel.value, name = "";
    if (id === "__new") {
      name = $<HTMLInputElement>("new-name").value.trim() || "Untitled captures";
      const made = await call<Collection>(conn, "/api/captures/collections", { method: "POST", body: JSON.stringify({ name, appUrl: tab.url, viewport: { width: tab.width ?? 0, height: tab.height ?? 0 } }) });
      id = made.id;
    }
    const mode = (document.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value ?? "click") as CaptureMode;
    // The worker asks for access to this site if it doesn't have it yet (a "Grant site access" tab).
    const r = (await chrome.runtime.sendMessage({ type: "start", tabId: tab.id, collectionId: id, mode, fromPopup: true })) as { ok: boolean; error?: string };
    if (!r?.ok) return void (err.textContent = r?.error ?? "Couldn't start.");
    window.close();
  } catch (x) {
    tellLog("Couldn't start", { error: errorText(x) }, "error");
    err.textContent = x instanceof Error ? x.message : "Couldn't start.";
  }
});

// Settings (General; the Advanced slot is filled by the capture-fidelity settings).
async function loadSettings() {
  const st = ((await chrome.storage.local.get("settings")).settings as Settings | undefined) ?? {};
  for (const k of ["hideHotkeyHints", "hideInfoHints"] as const) {
    const box = $<HTMLInputElement>(k);
    box.checked = !!st[k];
    box.onchange = async () => {
      const cur = ((await chrome.storage.local.get("settings")).settings as Settings | undefined) ?? {};
      await chrome.storage.local.set({ settings: { ...cur, [k]: box.checked } });
    };
  }
}
$("open-settings").addEventListener("click", () => {
  if (!$("settings").hidden) return show(view);
  void loadSettings();
  show("settings");
});
$("close-settings").addEventListener("click", () => show(view));
$("end-session").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "cancel" }).catch(() => {});
  void main();
});

$("disconnect").addEventListener("click", async () => {
  await chrome.storage.local.remove(["connection", "session"]);
  // Otherwise the next time the popup opens it would connect again by itself.
  await chrome.storage.local.set({ disconnected: true });
  void main();
});

// The shortcut people actually have (they can change it at chrome://extensions/shortcuts).
void chrome.commands.getAll().then((all) => {
  KEY = all.find((c) => c.name === "capture")?.shortcut ?? "";
  document.querySelectorAll(".cf-key").forEach((el) => (el.textContent = KEY || "no shortcut"));
  if (document.querySelector('input[name="mode"]:checked')) modeHelp();
});
// Updates: your Carmia offers the newest version; Download, unzip over the folder, then Reload.
function showUpdate(info: UpdateInfo | null, busy: boolean) {
  const newer = !!info && compareVersions(info.latest, currentVersion()) > 0;
  $("update").hidden = !newer;
  if (!newer) return false;
  $("update-latest").textContent = info.latest;
  $("update-current").textContent = currentVersion();
  $("update-download").onclick = () => void chrome.tabs.create({ url: info.download, active: false });
  $<HTMLButtonElement>("update-reload").disabled = busy;
  $("update-busy").hidden = !busy;
  return true;
}
$("update-reload").addEventListener("click", () => chrome.runtime.reload());
async function updates(force = false) {
  const busy = !!(await get<Session>("session"));
  const info = await checkForUpdate(force);
  const newer = showUpdate(info, busy);
  if (force) {
    const out = $("check-result");
    out.hidden = false;
    out.textContent = newer ? `Version ${info!.latest} is available.` : info ? "You have the latest version." : "Couldn't reach your Carmia to check.";
  }
}
$("version").textContent = currentVersion();
if (storeInstall()) {
  // Chrome Web Store installs update themselves.
  $("check-update").hidden = true;
  $("version").textContent = `${currentVersion()} (updates automatically)`;
}
$("check-update").addEventListener("click", () => void updates(true));
void get<string>("justUpdated").then((v) => {
  if (v !== currentVersion()) return;
  $("updated").hidden = false;
  $("updated").textContent = `Updated to ${v}.`;
  void chrome.storage.local.remove("justUpdated");
});
void updates();

/* ------------------------------------------------------------------ Get help: the activity log */

const includeSites = () => $<HTMLInputElement>("log-sites").checked;
async function openHelp() {
  show("help");
  $("log-done").textContent = "";
  $("log-text").textContent = await readLog({ sites: includeSites() });
  $("help-title").focus();
}
$("open-help").addEventListener("click", () => void openHelp());
$("close-help").addEventListener("click", () => show(view));
$("log-sites").addEventListener("change", async () => void ($("log-text").textContent = await readLog({ sites: includeSites() })));
$("log-download").addEventListener("click", async () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([await readLog({ sites: includeSites() })], { type: "text/plain" }));
  a.download = `carmia-capture-log-${new Date().toISOString().slice(0, 10)}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  $("log-done").textContent = `Saved to your downloads as ${a.download}.`;
});
$("log-copy").addEventListener("click", async () => {
  const ok = await navigator.clipboard.writeText(await readLog({ sites: includeSites() })).then(() => true, () => false);
  $("log-done").textContent = ok ? "Copied." : "Couldn't copy. Download it instead.";
});
$("log-clear").addEventListener("click", async () => {
  await clearLog();
  $("log-text").textContent = await readLog({ sites: includeSites() });
  $("log-done").textContent = "The log is empty now.";
});
// The report starts with the questions we'd ask anyway. Nothing from the log is filled in: people add that themselves.
$<HTMLAnchorElement>("report").href = `https://github.com/32bitcolor/carmia/issues/new?${new URLSearchParams({
  title: "Carmia Capture: ",
  body: `**What were you trying to do?**\n\n\n**What happened instead?**\n\n\n**The log**\nDrag the downloaded log file here, or paste it. This page is public: check that the log holds nothing you want to keep private.\n\n\nCarmia Capture ${currentVersion()}\n`,
})}`;
// An error in the popup offers help right there.
for (const id of ["connect-err", "start-err", "running-err"]) {
  const err = $(id), link = err.nextElementSibling as HTMLButtonElement;
  new MutationObserver(() => (link.hidden = !err.textContent)).observe(err, { childList: true, characterData: true, subtree: true });
  link.addEventListener("click", () => void openHelp());
}

void main().then(() => {
  if (location.hash === "#help") void openHelp();
});
void mountAdvanced();
