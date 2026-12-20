/**
 * Runs in every frame of the captured tab (top included), in the extension's isolated world, from
 * document_start while a session runs.
 *
 * - Frames introduce themselves: each child posts a random key to its parent window (the message is
 *   stopped before the page's own listeners see it) and to the service worker, which learns the key's
 *   frame id. The parent's serializer writes that key on the frame's placeholder (data-cf-frame).
 * - A cross-origin frame serializes itself when the service worker asks, and the worker stitches it
 *   into its parent as srcdoc.
 * - Click to capture inside a frame: the frame snapshots itself on pointerdown (before the click acts),
 *   then the worker asks the top to capture and puts the snapshot and anchor in place.
 * - Same-origin parents reach this frame's closed shadow roots through window.__carmiaFrames.
 */
import { blobFiles, closedRoot, fidelity, helperOf, pathTo } from "./page";
import type { FrameClick, FrameSnapshot, Session, ToFidelity } from "./protocol";
import { serialize } from "./serialize";

const HELLO = "__carmiaFrameHello";
const KEY = "__carmiaFrame";

if (!helperOf(window)) install();

function install() {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  const children = new Map<Window, string>();
  window.__carmiaFrames = {
    token,
    childToken: (win) => (win ? children.get(win) : undefined),
    shadowRootOf: closedRoot,
  };
  const isTop = window.top === window;

  // Introductions. Our messages are ours alone: stop them before the page's listeners.
  window.addEventListener(
    "message",
    (e) => {
      const d = e.data as Record<string, unknown> | null;
      if (!d || typeof d !== "object") return;
      if (typeof d[KEY] === "string" && e.source) {
        children.set(e.source as Window, d[KEY] as string);
        e.stopImmediatePropagation();
      } else if (d[HELLO] === true && e.source === window.parent && !isTop) {
        e.stopImmediatePropagation();
        introduce();
      }
    },
    true,
  );
  function introduce() {
    try {
      window.parent.postMessage({ [KEY]: token }, "*");
    } catch {
      /* detached */
    }
  }
  const askChildren = () => {
    for (let i = 0; i < window.frames.length; i++) {
      try {
        window.frames[i]!.postMessage({ [HELLO]: true }, "*");
      } catch {
        /* gone */
      }
    }
  };
  if (!isTop) {
    introduce();
    void chrome.runtime.sendMessage({ type: "frame-hello", token } satisfies ToFidelity).catch(() => {});
  }
  // Frames that loaded before we did (injected into a running page) introduce themselves on request.
  askChildren();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", askChildren, { once: true });

  if (isTop) return; // the top frame's capture is the capture bar's job (content.ts)

  function snapshot(): { snap: FrameSnapshot; idOf: (el: Element) => string | undefined } {
    const f = fidelity(false);
    const s = serialize(document, { ...f.options, ignore: (el) => el.tagName === "CARMIA-CAPTURE-BAR" });
    return { snap: { html: s.html, sheets: s.sheets, scroll: s.scroll, elements: s.elements, blobs: {}, frames: f.boxes }, idOf: s.idOf };
  }

  chrome.runtime.onMessage.addListener((m: { type: string; session?: Session | null }, _sender, reply) => {
    if (m.type === "cf-frame-serialize") {
      try {
        const { snap } = snapshot();
        void blobFiles(snap.html).then((blobs) => reply({ ...snap, blobs }), () => reply(snap));
      } catch (e) {
        reply({ error: String(e) });
      }
      return true;
    }
    if (m.type === "status") session = m.session ?? null;
    return false;
  });

  // Click to capture inside this frame.
  let session: Session | null = null;
  void chrome.runtime.sendMessage({ type: "session" }).then((s: Session | null) => (session = s), () => {});
  let last = 0;
  window.addEventListener(
    "pointerdown",
    (e) => {
      // Web click to capture only (a screenshot mode pictures the whole tab from the top frame), never while paused.
      if (session?.mode !== "click" || session.paused || e.button !== 0 || !e.isTrusted) return;
      const now = Date.now();
      if (now - last < 350) return;
      last = now;
      const target = e.composedPath().find((n): n is Element => n instanceof Element) ?? null;
      let taken: ReturnType<typeof snapshot>;
      try {
        taken = snapshot();
      } catch {
        return;
      }
      let cf: string | null = null;
      for (let el: Element | null = target; el && !cf; el = el.parentElement ?? ((el.getRootNode() as ShadowRoot).host ?? null)) cf = taken.idOf(el) ?? null;
      const click: FrameClick = { token, snapshot: taken.snap, cf, x: Math.round(e.clientX), y: Math.round(e.clientY), path: target ? pathTo(target) : [] };
      void blobFiles(taken.snap.html)
        .then((blobs) => (click.snapshot.blobs = blobs))
        .finally(() => void chrome.runtime.sendMessage({ type: "frame-click", click } satisfies ToFidelity).catch(() => {}));
    },
    { capture: true },
  );
}
