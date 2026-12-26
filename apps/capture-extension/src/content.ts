/**
 * The capture bar: injected into a tab while a capture session runs (and again after each page load).
 * Click to capture snapshots the page on pointerdown, before the click does anything, and records the
 * clicked element as the anchor. Shift+click captures without clicking through, in every mode. The bar's
 * interface is in bar/bar.ts (a closed shadow root, left out of captures).
 */
import type { CaptureResult, RawCapture, Session, Settings, ToBar, ToWorker } from "./protocol";
import { isClickMode, isScreenshotMode, type SessionMessage } from "./protocol";
import { blobFiles, fidelity, patchStats, resolveFrameClick } from "./page";
import { serialize } from "./serialize";
import { errorText, tellLog } from "./activity-log";
import { Bar, setCaptureKey } from "./bar/bar";
import { pendingUpdate } from "./update";
import { watchSettle } from "./settle";

declare global {
  interface Window {
    __carmiaCapture?: boolean;
  }
}

if (!window.__carmiaCapture && window.top === window) {
  window.__carmiaCapture = true;
  start();
}

function start() {
  const send = <R>(m: ToWorker | SessionMessage) => chrome.runtime.sendMessage(m) as Promise<R>;
  const bar = new Bar({
    send,
    capture: () => void (isScreenshotMode(session()?.mode ?? "click") ? screenshot(null) : capture(null, null)),
    closed: () => ((over = true), (window.__carmiaCapture = false)),
  });
  const host = bar.host;
  // Once the bar has left this page, this copy of the script is over: if capturing comes back to the tab, a new one
  // starts, and only that one may listen.
  let over = false;
  const session = () => (over ? null : bar.session);
  const say = (text: string, error = false) => bar.say(text, error, error ? "Unable to capture page" : undefined);
  // Not crypto.randomUUID(): content scripts share the page's secure-context status, and it's missing on plain-HTTP
  // sites other than localhost (an intranet admin tool, say), where it threw and every capture failed silently.
  const newRef = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
  /** The Carmia sign-in ended while capturing: the session here goes on once they've signed in again. */
  const signedOut = () =>
    bar.notify({
      id: "error",
      kind: "err",
      title: "You're signed out of Carmia",
      text: "That wasn't saved. Sign in to Carmia, come back to this tab and capture it again.",
      actions: [{ label: "Sign in", primary: true, run: () => void send({ type: "open-sign-in" }) }],
      close: true,
    });
  /** Files from sites Carmia Capture can't reach: offer to ask for them. */
  const offerAccess = (origins: string[] | undefined) => {
    if (!origins?.length) return;
    const hosts = origins.map((o) => new URL(o).host);
    bar.notify({
      id: "access",
      kind: "info",
      title: "Some files couldn't be copied",
      text: `Carmia Capture needs access to ${hosts.slice(0, 3).join(", ")}${hosts.length > 3 ? ` and ${hosts.length - 3} more` : ""} to copy them.`,
      actions: [{ label: "Grant site access", primary: true, run: () => void send({ type: "request-access", origins }) }],
      close: true,
    });
  };

  /** The click captured last: a second one in the same place right after it is a double click, and one capture. */
  let last = { at: 0, x: 0, y: 0 };
  const again = (p: { x: number; y: number }) => {
    const at = Date.now();
    if (at - last.at < 350 && Math.hypot(p.x - last.x, p.y - last.y) < 10) return true;
    last = { at, ...p };
    return false;
  };
  /**
   * A closed shadow root (open ones serialize() finds itself). Chrome's API only takes HTML elements of this
   * page's own realm, and throws for anything else (SVG, MathML, elements inside frames): those have none we can read.
   */
  const closedRoot = (el: Element): ShadowRoot | null => {
    if (el.namespaceURI !== "http://www.w3.org/1999/xhtml" || !(el instanceof HTMLElement)) return null;
    try {
      return (chrome.dom?.openOrClosedShadowRoot?.(el) as ShadowRoot | null) ?? null;
    } catch {
      return null;
    }
  };

  async function capture(target: Element | null, point: { x: number; y: number } | null) {
    if (point && again(point)) return; // (shortcuts have their own guard, so one right after a click still captures)
    const blocked = bar.blocked;
    if (blocked) return say(blocked, true);
    let s: ReturnType<typeof serialize>;
    // Hover state is kept for captures taken without a click (the shortcut over an open hover menu).
    const fid = fidelity(point === null && !host.matches(":hover"));
    try {
      s = serialize(document, {
        ignore: (el) => el === host,
        shadowRootOf: closedRoot,
        ...fid.options,
      });
    } catch (e) {
      console.error("Carmia Capture: couldn't read this screen", e);
      tellLog("Couldn't read this screen", { site: location.origin, elements: document.getElementsByTagName("*").length, error: errorText(e) }, "error");
      say(`Carmia Capture couldn't read this screen (${e instanceof Error ? e.message.slice(0, 80) : "unknown error"}).`, true);
      return;
    }
    let click: RawCapture["click"] = null;
    for (let el: Element | null = target; el && !click; el = el.parentElement ?? ((el.getRootNode() as ShadowRoot).host ?? null)) {
      const cf = s.idOf(el);
      if (cf && point) click = { cf, x: Math.round(point.x), y: Math.round(point.y) };
    }
    const ref = newRef();
    const raw: RawCapture = {
      url: location.href,
      title: document.title,
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      html: s.html,
      scroll: s.scroll,
      sheets: s.sheets,
      click,
      capturedAt: new Date().toISOString(),
      elements: s.elements,
      frames: fid.boxes,
      stats: patchStats(),
      ref,
    };
    // Sent before anything else is awaited: a click on a link may unload this page any moment now. Only blob:
    // images (which exist only inside this page) are read first, and only when the screen has any.
    const saving = (raw.html.includes("blob:") ? blobFiles(raw.html).catch(() => ({})).then((b) => void (raw.blobs = b)) : Promise.resolve()).then(() =>
      send<CaptureResult>({ type: "capture", capture: raw }),
    );
    // A thumbnail for the bar's list, without the bar (Chrome allows it with all-sites access, or after the toolbar
    // button). The page still shows the screen as captured: the click hasn't been handled yet.
    if (session()?.thumbs !== false) void bar.hiddenWhile(() => send({ type: "grab", ref, full: false })).catch(() => {}).finally(() => (bar.flash(), void bar.previewReady()));
    else bar.flash();
    bar.busy++;
    bar.renderBar();
    try {
      const r = await saving;
      if (r.gone && r.session) bar.setSession(r.session), bar.collectionGone();
      else if (r.signedOut) signedOut();
      else if (!r.ok) say(r.error ?? "That capture didn't save.", true);
      else {
        if (r.session) bar.setSession(r.session);
        if (r.recaptured) bar.recaptured(r.recaptured, r.missingAssets ?? 0);
        else bar.say(r.missingAssets ? `Captured (${r.missingAssets} file${r.missingAssets === 1 ? "" : "s"} couldn't be copied)` : "Captured");
        offerAccess(r.needAccess);
      }
    } catch {
      say("Carmia Capture stopped responding. Reload the page and try again.", true);
    } finally {
      bar.busy--;
      bar.renderBar();
    }
  }

  /** Screenshot and Click to screenshot: a picture of the visible area (without the bar), saved as an image capture. */
  async function screenshot(point: { x: number; y: number } | null) {
    if (point && again(point)) return;
    const blocked = bar.blocked;
    if (blocked) return say(blocked, true);
    const ref = newRef();
    const g = await bar.hiddenWhile(() => send<{ ok: boolean; error?: string; needAccess?: boolean }>({ type: "grab", ref, full: true })).catch(() => null);
    if (!g?.ok) {
      bar.notify({
        id: "error",
        kind: "err",
        title: "Unable to capture page",
        text: g?.error ?? "Carmia Capture stopped responding. Reload the page and try again.",
        actions: [g?.needAccess ? { label: "Allow screenshots", run: () => void send({ type: "request-access", all: true }) } : { label: "Get help", run: () => void send({ type: "open-help" }) }],
        close: true,
      });
      return;
    }
    bar.flash();
    bar.busy++;
    bar.renderBar();
    try {
      const r = await send<CaptureResult>({ type: "save-screenshot", ref, url: location.href, title: document.title, viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio }, click: point && { x: Math.round(point.x), y: Math.round(point.y) } });
      if (r.gone && r.session) bar.setSession(r.session), bar.collectionGone();
      else if (r.signedOut) signedOut();
      else if (!r.ok) say(r.error ?? "That screenshot didn't save.", true);
      else {
        if (r.session) bar.setSession(r.session);
        if (r.recaptured) bar.recaptured(r.recaptured, 0);
        else bar.say("Screenshot captured");
      }
    } catch {
      say("Carmia Capture stopped responding. Reload the page and try again.", true);
    } finally {
      bar.busy--;
      bar.renderBar();
    }
  }

  // Shift+click captures without clicking through: the rest of that click never reaches the app.
  let swallow = 0;
  const eat = (e: Event) => {
    if (Date.now() > swallow || !(e as MouseEvent).isTrusted) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === "click" || e.type === "auxclick") swallow = 0;
  };
  for (const t of ["pointerup", "mousedown", "mouseup", "click", "auxclick", "dblclick"]) window.addEventListener(t, eat, { capture: true });

  // Is the page still loading? Then a click waits for it, so the capture never shows a half-loaded screen.
  const settle = watchSettle((n) => n === host || host.contains(n));
  let holding = false;

  /** Hand a held click on to the app, where it was made (the element there now, if the page redrew it). */
  function replay(target: Element | null, point: { x: number; y: number }, e: PointerEvent) {
    const under = document.elementFromPoint(point.x, point.y);
    const el = target?.isConnected ? target : under && under !== host ? under : null;
    if (!el) return;
    const init = { bubbles: true, cancelable: true, composed: true, view: window, clientX: point.x, clientY: point.y, screenX: e.screenX, screenY: e.screenY, button: 0, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey };
    const p = { ...init, pointerId: 1, pointerType: e.pointerType || "mouse", isPrimary: true };
    el.dispatchEvent(new PointerEvent("pointerdown", { ...p, buttons: 1 }));
    el.dispatchEvent(new MouseEvent("mousedown", { ...init, buttons: 1, detail: 1 }));
    const focusable = el.closest<HTMLElement>("a[href],button,input,select,textarea,summary,[tabindex],[contenteditable]");
    focusable?.focus({ preventScroll: true });
    el.dispatchEvent(new PointerEvent("pointerup", p));
    el.dispatchEvent(new MouseEvent("mouseup", { ...init, detail: 1 }));
    el.dispatchEvent(new MouseEvent("click", { ...init, detail: 1 }));
  }

  // Click to capture: snapshot on pointerdown, before the app reacts to the click. On a page that's still
  // loading, the click is held (the app doesn't see it yet) until the page settles, then captured and handed on.
  window.addEventListener(
    "pointerdown",
    (e) => {
      const s = session();
      if (!s || e.button !== 0 || !e.isTrusted) return;
      const path = e.composedPath();
      if (path.includes(host)) return;
      const t = path.find((n): n is Element => n instanceof Element) ?? null;
      const point = { x: e.clientX, y: e.clientY };
      const take = () => (isScreenshotMode(s.mode) ? screenshot(point) : capture(t, point));
      if (e.shiftKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        swallow = Date.now() + 1500;
      } else if (!isClickMode(s.mode) || s.paused) return;
      else if (holding || settle.busy()) {
        // Hold this click: the rest of it (mouseup, click) never reaches the app; it's replayed once captured.
        e.preventDefault();
        e.stopImmediatePropagation();
        swallow = Date.now() + 1500;
        if (holding) return; // one held click at a time; more clicks while waiting are dropped
        holding = true;
        bar.say("Waiting for the page to finish loading…");
        void settle.wait().then(async () => {
          try {
            // A page capture is read the moment it's taken; a screenshot needs its picture grabbed first.
            if (isScreenshotMode(s.mode)) await take();
            else void take();
          } finally {
            holding = false;
            swallow = 0;
            replay(t, point, e);
          }
        });
        return;
      }
      void take();
    },
    { capture: true },
  );

  // One capture per shortcut press, whether Chrome's command or the page saw it (or both).
  let lastShortcut = 0;
  const shortcut = () => {
    if (Date.now() - lastShortcut < 600) return;
    lastShortcut = Date.now();
    if (isScreenshotMode(session()?.mode ?? "click")) void screenshot(null);
    else void capture(null, null);
  };
  // Alt+Shift+C (Option+Shift+C on a Mac) is the extension's Chrome shortcut (chrome://extensions/shortcuts); it's
  // also handled here because Chrome's shortcut doesn't see keys an automation tool types (Claude in Chrome).
  // Ctrl/Cmd+Shift+C is still taken when the page gets it, but Chrome normally keeps it for DevTools' element picker,
  // so it isn't offered anywhere.
  const isC = (e: KeyboardEvent) => e.code === "KeyC" || e.key === "c" || e.key === "C";
  window.addEventListener(
    "keydown",
    (e) => {
      if (!session() || !e.isTrusted || !e.shiftKey || !isC(e) || e.composedPath().includes(host)) return;
      const ctrlShift = (e.ctrlKey || e.metaKey) && !e.altKey;
      const altShift = e.altKey && !e.ctrlKey && !e.metaKey;
      if (!ctrlShift && !altShift) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      shortcut();
    },
    { capture: true },
  );

  chrome.runtime.onMessage.addListener((m: ToBar, _from, reply) => {
    if (over) return;
    if (m.type === "ping") return void reply(true);
    if (m.type === "capture-now" && m.frame) {
      // A click inside a frame (frames.ts): anchor it here when the frame is same-origin.
      const r = resolveFrameClick(m.frame);
      void capture(r?.target ?? null, r?.point ?? { x: m.frame.x, y: m.frame.y });
    } else if (m.type === "capture-now") shortcut();
    else if (m.type === "status") bar.setSession(m.session);
  });

  // Changes in Settings → Capturing apply right away.
  const loadSettings = async () => bar.setSettings(((await chrome.storage.local.get("settings")).settings as Settings | undefined) ?? {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && "settings" in changes) void loadSettings();
  });

  void Promise.all([send<Session | null>({ type: "session" }), loadSettings(), send<string>({ type: "shortcut" }).then((k) => typeof k === "string" && setCaptureKey(k)).catch(() => {})]).then(([s]) => {
    if (!s) return void (window.__carmiaCapture = false);
    bar.mount(s);
    // A newer version on your Carmia: say so once a session (updating now would end it).
    void pendingUpdate().then((u) => u && bar.info("update", "Update available", `Carmia Capture ${u.latest} is available. Update it from its toolbar icon when you finish.`));
  });
}
