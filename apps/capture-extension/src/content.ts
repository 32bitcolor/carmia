/**
 * The capture bar: injected into a tab while a capture session runs (and again after each page load).
 * Click to capture snapshots the page on pointerdown, before the click does anything, and records the
 * clicked element as the anchor. The bar lives in a closed shadow root and is left out of captures.
 */
import type { CaptureResult, RawCapture, Session, ToBar, ToWorker } from "./protocol";
import { blobFiles, fidelity, patchStats, resolveFrameClick } from "./page";
import { serialize } from "./serialize";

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
  const host = document.createElement("carmia-capture-bar");
  host.setAttribute("data-cf-ignore", "");
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `
<style>
  :host { all: initial; position: fixed; z-index: 2147483647; left: 50%; bottom: 16px; transform: translateX(-50%); font: 13px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif; color: #fff; }
  .bar { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 14px; border-radius: 12px; background: #0b3b39; box-shadow: 0 14px 40px -12px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.08); }
  .brand { display: flex; align-items: center; gap: 8px; font-weight: 700; white-space: nowrap; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #ff7a59; box-shadow: 0 0 0 3px rgba(255,122,89,.3); }
  .where { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #cfe7e3; }
  .count { font-variant-numeric: tabular-nums; color: #cfe7e3; white-space: nowrap; }
  label { display: flex; align-items: center; gap: 6px; white-space: nowrap; cursor: pointer; }
  input { accent-color: #6cc8bb; margin: 0; }
  button { all: unset; cursor: pointer; padding: 7px 12px; border-radius: 8px; font-weight: 600; white-space: nowrap; }
  button:focus-visible { outline: 2px solid #6cc8bb; outline-offset: 2px; }
  .snap { background: #1a7a72; } .snap:hover { background: #22918a; }
  .done { background: #fff; color: #0b3b39; } .done:hover { background: #f0f5f4; }
  .msg { position: absolute; left: 50%; bottom: calc(100% + 8px); transform: translateX(-50%); padding: 6px 10px; border-radius: 8px; background: #0b3b39; white-space: nowrap; box-shadow: 0 8px 20px -8px rgba(0,0,0,.5); }
  .msg[hidden] { display: none; } .msg.err { background: #b3261e; }
  .flash { position: fixed; inset: 0; pointer-events: none; background: #fff; opacity: 0; transition: opacity .35s; }
  .flash.on { opacity: .35; transition: none; }
</style>
<div class="bar" role="toolbar" aria-label="Carmia capture">
  <span class="brand"><span class="dot" aria-hidden="true"></span>Carmia</span>
  <span class="where"></span>
  <span class="count" aria-live="polite"></span>
  <label><input type="checkbox" class="click"> Click to capture</label>
  <button type="button" class="snap" title="Capture this screen (Ctrl+Shift+C)">Capture</button>
  <button type="button" class="done">Finish</button>
  <div class="msg" role="status" hidden></div>
</div>`;
  const flash = document.createElement("div");
  flash.className = "flash";
  root.appendChild(flash);
  const $ = <T extends Element>(s: string) => root.querySelector(s) as T;
  const where = $<HTMLSpanElement>(".where"), count = $<HTMLSpanElement>(".count"), msg = $<HTMLDivElement>(".msg");
  const clickBox = $<HTMLInputElement>(".click");
  let session: Session | null = null;
  let busy = 0;
  let msgTimer = 0;

  const say = (text: string, error = false) => {
    msg.textContent = text;
    msg.classList.toggle("err", error);
    msg.hidden = false;
    clearTimeout(msgTimer);
    msgTimer = window.setTimeout(() => (msg.hidden = true), error ? 6000 : 1800);
  };
  const render = () => {
    if (!session) return;
    where.textContent = `→ ${session.collectionName}`;
    count.textContent = `${session.count} screen${session.count === 1 ? "" : "s"}${busy ? ` · saving ${busy}…` : ""}`;
    clickBox.checked = session.clickToCapture;
  };
  const send = <R>(m: ToWorker) => chrome.runtime.sendMessage(m) as Promise<R>;

  let last = 0;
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
    const now = Date.now();
    if (now - last < 350) return; // a double click is one capture
    last = now;
    let s: ReturnType<typeof serialize>;
    // Hover state is kept for captures taken without a click (Ctrl+Shift+C over an open hover menu).
    const fid = fidelity(point === null && !host.matches(":hover"));
    try {
      s = serialize(document, {
        ignore: (el) => el === host,
        shadowRootOf: closedRoot,
        ...fid.options,
      });
    } catch (e) {
      console.error("Carmia Capture: couldn't read this screen", e);
      say(`Couldn't capture this screen (${e instanceof Error ? e.message.slice(0, 80) : "unknown error"}).`, true);
      return;
    }
    let click: RawCapture["click"] = null;
    for (let el: Element | null = target; el && !click; el = el.parentElement ?? ((el.getRootNode() as ShadowRoot).host ?? null)) {
      const cf = s.idOf(el);
      if (cf && point) click = { cf, x: Math.round(point.x), y: Math.round(point.y) };
    }
    flash.classList.add("on");
    requestAnimationFrame(() => requestAnimationFrame(() => flash.classList.remove("on")));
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
    };
    busy++;
    render();
    try {
      raw.blobs = await blobFiles(raw.html).catch(() => ({}));
      const r = await send<CaptureResult>({ type: "capture", capture: raw });
      if (!r.ok) say(r.error ?? "That capture didn't save.", true);
      else {
        if (session && r.count) session.count = r.count;
        say(r.missingAssets ? `Captured (${r.missingAssets} file${r.missingAssets === 1 ? "" : "s"} couldn't be copied)` : "Captured");
      }
    } catch {
      say("Carmia Capture stopped responding. Reload the page and try again.", true);
    } finally {
      busy--;
      render();
    }
  }

  // Click to capture: snapshot on pointerdown, before the app reacts to the click.
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (!session?.clickToCapture || e.button !== 0 || !e.isTrusted) return;
      const path = e.composedPath();
      if (path.includes(host)) return;
      const t = path.find((n): n is Element => n instanceof Element) ?? null;
      void capture(t, { x: e.clientX, y: e.clientY });
    },
    { capture: true },
  );

  // One capture per shortcut press, whether Chrome's command or the page saw it (or both).
  let lastShortcut = 0;
  const shortcut = () => {
    if (Date.now() - lastShortcut < 600) return;
    lastShortcut = Date.now();
    void capture(null, null);
  };
  // Ctrl+Shift+C (Cmd+Shift+C on a Mac) captures, in the captured tab only and only while capturing: it stands in for
  // Chrome's "inspect element" there and nowhere else. Alt+Shift+C (the extension's Chrome shortcut) works too, and
  // is also handled here because Chrome's shortcut doesn't see keys an automation tool types (Claude in Chrome).
  const isC = (e: KeyboardEvent) => e.code === "KeyC" || e.key === "c" || e.key === "C";
  window.addEventListener(
    "keydown",
    (e) => {
      if (!session || !e.isTrusted || !e.shiftKey || !isC(e)) return;
      const ctrlShift = (e.ctrlKey || e.metaKey) && !e.altKey;
      const altShift = e.altKey && !e.ctrlKey && !e.metaKey;
      if (!ctrlShift && !altShift) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      shortcut();
    },
    { capture: true },
  );

  if (/Mac/i.test(navigator.platform)) $<HTMLButtonElement>(".snap").title = "Capture this screen (Cmd+Shift+C)";
  $<HTMLButtonElement>(".snap").addEventListener("click", () => void capture(null, null));
  clickBox.addEventListener("change", () => {
    if (session) session.clickToCapture = clickBox.checked;
    void send({ type: "set-click-to-capture", on: clickBox.checked });
  });
  $<HTMLButtonElement>(".done").addEventListener("click", async () => {
    await send({ type: "finish" });
    host.remove();
    window.__carmiaCapture = false;
  });

  chrome.runtime.onMessage.addListener((m: ToBar) => {
    if (m.type === "capture-now" && m.frame) {
      // A click inside a frame (frames.ts): anchor it here when the frame is same-origin.
      const r = resolveFrameClick(m.frame);
      void capture(r?.target ?? null, r?.point ?? { x: m.frame.x, y: m.frame.y });
    } else if (m.type === "capture-now") shortcut();
    else if (m.type === "status") {
      session = m.session;
      if (!session) {
        host.remove();
        window.__carmiaCapture = false;
      } else render();
    }
  });

  void send<Session | null>({ type: "session" }).then((s) => {
    session = s;
    if (!s) return;
    (document.body ?? document.documentElement).appendChild(host);
    render();
  });
}
