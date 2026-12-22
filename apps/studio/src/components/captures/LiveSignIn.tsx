"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, Keyboard, Loader2, RotateCw, ZoomIn } from "lucide-react";
import { LiveCapture } from "@/components/captures/LiveCapture";
import { cancelLiveAction, finishLiveAction, startLiveAction } from "@/app/captures/connections/actions";

type Ev = Record<string, unknown> & { t: string };

/**
 * Sign in to an app in Carmia's server browser: its page streams here as pictures, and clicks, scrolling and typing
 * go back to it. Typed text is sent as text (not stored or logged); only the session the app sets is kept. It opens
 * already signed in when there's a saved session or sign-in that is this person's to use (lib/app-connections.ts).
 */
export function LiveSignIn({ connectionId, appName, autoStart = false, signedIn = false, savedSignIn = false, collections = [], collectionId }: { collections?: { id: string; name: string }[]; collectionId?: string; connectionId: string; appName: string; autoStart?: boolean; signedIn?: boolean; savedSignIn?: boolean }) {
  const router = useRouter();
  const [live, setLive] = useState<{ id: string; width: number; height: number } | null>(null);
  const [frame, setFrame] = useState<{ src: string; url: string; popup: boolean } | null>(null);
  const [state, setState] = useState<"idle" | "starting" | "live" | "saving" | "notyet" | "ended">("idle");
  const [error, setError] = useState("");
  /** How the view opened: already signed in, or on a sign-in page (and why). */
  const [opened, setOpened] = useState<{ signedIn: boolean; auto: boolean; note: string } | null>(null);
  const [touch, setTouch] = useState(false);
  const [zoom, setZoom] = useState(false);
  const pointerType = useRef("mouse");
  const kbd = useRef<HTMLTextAreaElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const queue = useRef<Ev[]>([]);
  const sending = useRef(false);
  const lastMove = useRef(0);
  const liveRef = useRef<string | null>(null);

  useEffect(() => {
    const m = window.matchMedia("(pointer: coarse)");
    const set = () => setTouch(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);

  const start = useCallback(async (clean = false) => {
    setError("");
    setOpened(null);
    setFrame(null);
    setState("starting");
    const r = await startLiveAction(connectionId, clean);
    if (r.error || !r.liveId) {
      setError(r.error ?? "Couldn't start the sign-in.");
      setState("idle");
      return;
    }
    liveRef.current = r.liveId;
    setLive({ id: r.liveId, width: r.width!, height: r.height! });
    setOpened({ signedIn: !!r.signedIn, auto: !!r.autoSignedIn, note: r.note || (clean ? "This is a fresh sign-in page. The account that's signed in now stays in use until you sign in here and press I'm signed in." : "") });
    setState("live");
    // The status above follows what opening found (signed in again, or signed out).
    router.refresh();
  }, [connectionId, router]);

  useEffect(() => {
    if (autoStart) void start();
    // Close the server browser when leaving the page (the server also closes idle ones after 10 minutes).
    return () => {
      if (liveRef.current) void cancelLiveAction(liveRef.current);
    };
  }, [autoStart, start]);

  // Frames: long-poll for the next one while the view is open.
  useEffect(() => {
    if (!live) return;
    let stop = false;
    let seq = 0;
    let url = "";
    (async () => {
      while (!stop) {
        const r = await fetch(`/api/captures/live/${live.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ after: seq }) }).catch(() => null);
        if (stop) return;
        if (!r || !r.ok) {
          if (r?.status === 410) {
            setState((s) => (s === "saving" ? s : "ended"));
            return;
          }
          await new Promise((res) => setTimeout(res, 1000));
          continue;
        }
        const f = (await r.json()) as { seq: number; image: string | null; url: string; popup: boolean };
        if (f.image && f.seq > seq) {
          seq = f.seq;
          // The page moved on: drop "still looks like a sign-in page".
          if (url && f.url !== url) setState((st) => (st === "notyet" ? "live" : st));
          url = f.url;
          setFrame({ src: `data:image/jpeg;base64,${f.image}`, url: f.url, popup: f.popup });
        }
      }
    })();
    return () => {
      stop = true;
    };
  }, [live]);

  // Input: queued and sent in order, one request at a time.
  const flush = useCallback(async () => {
    if (sending.current || !liveRef.current || !queue.current.length) return;
    sending.current = true;
    const events = queue.current.splice(0, 200);
    await fetch(`/api/captures/live/${liveRef.current}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events }) }).catch(() => {});
    sending.current = false;
    if (queue.current.length) void flush();
  }, []);
  const send = useCallback(
    (...e: Ev[]) => {
      // Each typed character stays its own event, like real typing: per-digit code boxes move focus between them.
      queue.current.push(...e);
      // Carrying on with the sign-in hides "still looks like a sign-in page".
      setState((st) => (st === "notyet" ? "live" : st));
      setTimeout(flush, 0);
    },
    [flush],
  );

  const point = (e: { clientX: number; clientY: number }) => {
    const r = img.current!.getBoundingClientRect();
    return { x: Math.round(((e.clientX - r.left) * live!.width) / r.width), y: Math.round(((e.clientY - r.top) * live!.height) / r.height) };
  };
  const BUTTON = ["left", "middle", "right"];

  // Scrolling the view scrolls the app, not this page (React's wheel handler can't stop the page scrolling).
  const pointRef = useRef(point);
  pointRef.current = point;
  useEffect(() => {
    const el = view.current;
    if (!el || !live) return;
    const wheel = (e: WheelEvent) => {
      if (!img.current) return;
      e.preventDefault();
      send({ t: "wheel", ...pointRef.current(e), dx: Math.round(e.deltaX), dy: Math.round(e.deltaY) });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [live, send]);

  // Phones: a hidden text box brings up the keyboard; whatever changes in it is typed into the app. It's compared with
  // what it held before, because phone keyboards rewrite words as they go rather than sending single keys.
  const PAD = "\u200b\u200b";
  const before = useRef(PAD);
  // Two invisible characters, with the cursor after them, so Backspace has something to delete.
  const rest = (el: HTMLTextAreaElement) => {
    el.value = before.current = PAD;
    el.setSelectionRange(PAD.length, PAD.length);
  };
  const typed = (el: HTMLTextAreaElement, composing: boolean) => {
    const was = before.current;
    const now = el.value;
    let same = 0;
    while (same < was.length && same < now.length && was[same] === now[same]) same++;
    const key = (k: string): Ev[] => [{ t: "keydown", key: k }, { t: "keyup", key: k }];
    const events: Ev[] = [...was.slice(same)].flatMap(() => key("Backspace"));
    for (const c of now.slice(same).replaceAll("\u200b", "")) events.push(...(c === "\n" ? key("Enter") : [{ t: "text", text: c }]));
    if (events.length) send(...events);
    if (composing) before.current = now;
    else rest(el); // nothing typed stays in the page
  };
  const middle = () => ({ x: Math.round(live!.width / 2), y: Math.round(live!.height / 2) });

  const onKey = (e: React.KeyboardEvent, down: boolean) => {
    // Shift+Escape leaves the view (every other key goes to the app, Tab included).
    if (e.key === "Escape" && e.shiftKey) {
      if (down) (document.querySelector<HTMLElement>("[data-live-done]") ?? view.current)?.focus();
      e.preventDefault();
      return;
    }
    e.preventDefault();
    const printable = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (printable) {
      if (down) send({ t: "text", text: e.key });
      return;
    }
    if (e.key === "Dead" || e.key === "Unidentified" || e.key === "Process") return;
    send({ t: down ? "keydown" : "keyup", key: e.key === " " ? "Space" : e.key });
  };

  async function finish(force: boolean) {
    if (!live) return;
    setState("saving");
    setError("");
    const r = await finishLiveAction(live.id, force);
    if (r.error) {
      setError(r.error);
      setState("live");
      return;
    }
    if (!r.saved) {
      setState("notyet");
      return;
    }
    liveRef.current = null;
    setLive(null);
    setState("idle");
    setOpened(null);
    router.replace(`/captures/connections/${connectionId}?saved=1`);
    router.refresh();
  }

  async function cancel() {
    if (liveRef.current) await cancelLiveAction(liveRef.current);
    liveRef.current = null;
    setLive(null);
    setFrame(null);
    setState("idle");
  }

  if (state === "idle" || state === "starting" || state === "ended")
    return (
      <div className="space-y-3">
        {state === "ended" && <p className="text-sm text-amber-800">The sign-in view closed (it closes after 10 minutes without activity). Start again when you're ready.</p>}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button type="button" className={signedIn ? "btn-ghost border border-line" : "btn-primary"} onClick={() => start()} disabled={state === "starting"}>
          {state === "starting" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {state === "starting" ? `Opening ${appName}…` : signedIn ? `Open ${appName}` : `Sign in to ${appName}`}
        </button>
        {state === "starting" && (signedIn || savedSignIn) && (
          <p role="status" className="text-[13px] text-ink-2">
            Checking the sign-in{savedSignIn ? ", and signing in with the saved one if it's needed" : ""}. This can take up to a minute.
          </p>
        )}
      </div>
    );

  return (
    <section aria-label={`Sign in to ${appName}`} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost h-8 border border-line px-2" onClick={() => send({ t: "back" })} aria-label="Back">
          <ArrowLeft className="size-4" aria-hidden="true" />
        </button>
        <button type="button" className="btn-ghost h-8 border border-line px-2" onClick={() => send({ t: "reload" })} aria-label="Reload">
          <RotateCw className="size-4" aria-hidden="true" />
        </button>
        <p className="min-w-0 flex-1 truncate rounded-md border max-sm:order-last max-sm:basis-full border-line bg-canvas px-2.5 py-1 font-mono text-[12px] text-ink-2" title={frame?.url}>
          {frame?.url ?? "Opening…"}
        </p>
        <button type="button" className="btn-ghost h-8 border border-line px-2.5 text-[13px]" onClick={cancel}>
          {opened?.signedIn ? "Close" : "Cancel"}
        </button>
        <button type="button" data-live-done className="btn-primary h-8 px-3 text-[13px]" onClick={() => finish(false)} disabled={state === "saving" || !frame}>
          {state === "saving" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {opened?.signedIn ? "Save and close" : "I'm signed in"}
        </button>
      </div>
      {opened &&
        (opened.signedIn ? (
          <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-emerald-900">
            {opened.auto ? "Signed in with the saved sign-in." : "Signed in."} This is the app as Carmia sees it, live: what you click here really happens.
            <button type="button" className="font-semibold underline underline-offset-2" onClick={() => cancel().then(() => start(true))}>
              Use a different account
            </button>
          </p>
        ) : (
          opened.note && (
            <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-950">
              {opened.note}
            </p>
          )
        ))}
      {opened?.signedIn && live && <LiveCapture key={live.id} liveId={live.id} appName={appName} collections={collections} collectionId={collectionId} />}
      {touch && (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["Keyboard", Keyboard, () => (document.activeElement === kbd.current ? kbd.current?.blur() : kbd.current?.focus({ preventScroll: true }))],
              [zoom ? "Fit" : "Zoom", ZoomIn, () => setZoom(!zoom)],
              ["Up", ArrowUp, () => send({ t: "wheel", ...middle(), dx: 0, dy: -400 })],
              ["Down", ArrowDown, () => send({ t: "wheel", ...middle(), dx: 0, dy: 400 })],
            ] as const
          ).map(([label, Icon, act]) => (
            // Keep the keyboard open when another of these is pressed. (Not on pointerdown: in WebKit that cancels the tap.)
            <button key={label} type="button" className="btn-ghost h-9 border border-line px-2.5 text-[13px]" onMouseDown={(e) => e.preventDefault()} onClick={act}>
              <Icon className="size-4" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      )}
      {frame?.popup && <p className="text-[13px] text-ink-2">Showing a sign-in window the app opened. It goes back to the app when the window closes.</p>}
      {state === "notyet" && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          <p>This still looks like a sign-in page. Finish signing in, then press I'm signed in again.</p>
          <button type="button" className="btn-ghost h-8 border border-amber-400 px-2.5 text-[13px]" onClick={() => finish(true)}>
            Save anyway
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div
        ref={view}
        tabIndex={0}
        role="application"
        aria-roledescription="live app view"
        aria-label={`${appName}, live. Keys go to the app; press Shift+Escape to leave.`}
        className="relative overflow-auto rounded-xl border border-line bg-canvas shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-accent"
        onKeyDown={(e) => onKey(e, true)}
        onKeyUp={(e) => onKey(e, false)}
        onPaste={(e) => {
          e.preventDefault();
          const text = e.clipboardData.getData("text/plain");
          // A short paste (a code) goes in a character at a time, so per-digit boxes fill in turn; longer text at once.
          if (text.length <= 12) send(...[...text].map((c) => ({ t: "text", text: c })));
          else if (text) send({ t: "text", text });
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <textarea
          ref={kbd}
          aria-label={`Type into ${appName}`}
          tabIndex={-1}
          defaultValue={PAD}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          data-1p-ignore
          data-lpignore="true"
          className="pointer-events-none absolute left-0 top-0 h-px w-px resize-none text-[16px] opacity-0"
          onFocus={(e) => rest(e.currentTarget)}
          onKeyDown={(e) => e.stopPropagation()}
          onKeyUp={(e) => e.stopPropagation()}
          onInput={(e) => typed(e.currentTarget, (e.nativeEvent as InputEvent).isComposing)}
          onCompositionEnd={(e) => typed(e.currentTarget, false)}
          onBlur={(e) => typed(e.currentTarget, false)}
        />
        <div className={zoom ? "w-[1000px]" : "w-full"} style={{ aspectRatio: `${live?.width ?? 16} / ${live?.height ?? 10}` }}>
        {frame ? (
          <img
            ref={img}
            src={frame.src}
            alt=""
            draggable={false}
            className="block h-full w-full select-none"
            // A finger pans the view (or the page); a tap is a click. A mouse drives the app directly.
            onClick={(e) => {
              if (pointerType.current === "mouse") return;
              const p = point(e);
              send({ t: "move", ...p }, { t: "down", ...p }, { t: "up", ...p });
            }}
            onPointerDown={(e) => {
              pointerType.current = e.pointerType;
              if (e.pointerType !== "mouse") return;
              // Where the click is, before anything else, and without scrolling to the view: a click that moved the page
              // first would land on something else in the app.
              const p = point(e);
              view.current?.focus({ preventScroll: true });
              e.currentTarget.setPointerCapture(e.pointerId);
              send({ t: "down", ...p, button: BUTTON[e.button] ?? "left", count: e.detail || 1 });
            }}
            onPointerUp={(e) => e.pointerType === "mouse" && send({ t: "up", ...point(e), button: BUTTON[e.button] ?? "left", count: e.detail || 1 })}
            onPointerMove={(e) => {
              if (e.pointerType !== "mouse") return;
              const now = performance.now();
              if (now - lastMove.current < (e.buttons ? 30 : 120)) return;
              lastMove.current = now;
              send({ t: "move", ...point(e) });
            }}
          />
        ) : (
          <div className="grid h-full place-items-center text-sm text-ink-3">
            <Loader2 className="size-6 animate-spin" aria-hidden="true" />
          </div>
        )}
        </div>
      </div>
      <p className="text-[12.5px] text-ink-3" hidden={opened?.signedIn}>
        {touch ? "Tap a field in the view, then Keyboard to type." : "Click into the view and sign in as you normally would."} Passkeys and security keys can't reach this browser, so use push approval or a code. A dedicated training or demo account is best. Carmia keeps only the signed-in session, not what you type.
      </p>
    </section>
  );
}
