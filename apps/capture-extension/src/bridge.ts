/**
 * The page bridge: lets a Carmia "Start capturing" page (/captures/<id>/capture) start a capture session
 * in its own tab, so a person, or an assistant driving their Chrome (Claude in Chrome), can begin
 * capturing without the extension's popup. Registered only for the connected Carmia (any page: Carmia navigates without reloading); it acts only on the start page.
 *
 * Only a real (trusted) click on the page's start button, or Enter in its address field, counts: the page's
 * own scripts can't start a capture (their synthetic events are untrusted), and the worker checks again
 * that the message came from the top frame of the connected Carmia's start page.
 */
import type { CaptureMode, ToWorker } from "./protocol";

const START = /^\/captures\/([^/]+)\/capture\/?$/;
const root = document.documentElement;
const startPage = () => START.exec(location.pathname);

/** Carmia is a single-page app: show (or clear) the "ready" marker on every navigation, not just page loads. */
function mark() {
  if (startPage()) root.dataset.cfCaptureExtension = chrome.runtime.getManifest().version;
  else {
    delete root.dataset.cfCaptureExtension;
    delete root.dataset.cfCaptureState;
    delete root.dataset.cfCaptureError;
  }
}
mark();
const nav = (window as unknown as { navigation?: EventTarget }).navigation;
if (nav) nav.addEventListener("navigatesuccess", () => setTimeout(mark, 0));
let lastPath = location.pathname;
setInterval(() => {
  if (location.pathname !== lastPath) (lastPath = location.pathname), mark();
}, 500);

async function start(form: HTMLFormElement | null) {
  const m = startPage();
  if (!m) return;
  const collectionId = decodeURIComponent(m[1]!);
  const field = form?.querySelector<HTMLInputElement>("[data-cf-capture-url]");
  const url = (field?.value ?? "").trim();
  // The capture mode the page offers (radio buttons marked data-cf-capture-mode); click to capture if none.
  const mode = form?.querySelector<HTMLInputElement>("[data-cf-capture-mode]:checked")?.value as CaptureMode | undefined;
  // Recapture: the screens to take again ("all", or capture ids), from the page's form.
  const recapture = form?.querySelector<HTMLInputElement>("[data-cf-recapture]")?.value || undefined;
  delete root.dataset.cfCaptureError;
  root.dataset.cfCaptureState = "starting";
  const r = (await chrome.runtime.sendMessage({ type: "page-start", collectionId, url, mode, recapture } satisfies ToWorker).catch(() => null)) as { ok: boolean; error?: string } | null;
  if (!r?.ok) {
    root.dataset.cfCaptureState = "error";
    root.dataset.cfCaptureError = r?.error ?? "Carmia Capture didn't respond. Reload this page and try again.";
  }
}

document.addEventListener(
  "click",
  (e) => {
    if (!startPage()) return;
    const btn = (e.target as Element | null)?.closest?.("[data-cf-capture-start]");
    if (!btn) return;
    e.preventDefault();
    if (!e.isTrusted) return;
    void start(btn.closest("form"));
  },
  true,
);
document.addEventListener(
  "keydown",
  (e) => {
    if (!startPage()) return;
    const field = (e.target as Element | null)?.closest?.("[data-cf-capture-url]");
    if (!field || e.key !== "Enter") return;
    e.preventDefault();
    if (!e.isTrusted) return;
    void start(field.closest("form"));
  },
  true,
);
