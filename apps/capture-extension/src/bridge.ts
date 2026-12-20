/**
 * The page bridge: lets a Carmia "Start capturing" page (/captures/<id>/capture) start a capture session
 * in its own tab, so a person, or an assistant driving their Chrome (Claude in Chrome), can begin
 * capturing without the extension's popup. Registered only for the connected Carmia's /captures/ pages.
 *
 * Only a real (trusted) click on the page's start button, or Enter in its address field, counts: the page's
 * own scripts can't start a capture (their synthetic events are untrusted), and the worker checks again
 * that the message came from the top frame of the connected Carmia's start page.
 */
import type { ToWorker } from "./protocol";

const START = /^\/captures\/([^/]+)\/capture\/?$/;
const m = START.exec(location.pathname);
const root = document.documentElement;

if (m) {
  const collectionId = decodeURIComponent(m[1]!);
  // Tell the page the extension is here (it shows "ready" instead of "install the extension").
  root.dataset.cfCaptureExtension = chrome.runtime.getManifest().version;

  const start = async (form: HTMLFormElement | null) => {
    const field = form?.querySelector<HTMLInputElement>("[data-cf-capture-url]");
    const url = (field?.value ?? "").trim();
    delete root.dataset.cfCaptureError;
    root.dataset.cfCaptureState = "starting";
    const r = (await chrome.runtime.sendMessage({ type: "page-start", collectionId, url } satisfies ToWorker).catch(() => null)) as { ok: boolean; error?: string } | null;
    if (!r?.ok) {
      root.dataset.cfCaptureState = "error";
      root.dataset.cfCaptureError = r?.error ?? "Carmia Capture didn't respond. Reload this page and try again.";
    }
  };

  document.addEventListener(
    "click",
    (e) => {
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
      const field = (e.target as Element | null)?.closest?.("[data-cf-capture-url]");
      if (!field || e.key !== "Enter") return;
      e.preventDefault();
      if (!e.isTrusted) return;
      void start(field.closest("form"));
    },
    true,
  );
}
