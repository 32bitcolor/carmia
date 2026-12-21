"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, RotateCw } from "lucide-react";
import { cancelLiveAction, finishLiveAction, startLiveAction } from "@/app/captures/connections/actions";

type Ev = Record<string, unknown> & { t: string };

/**
 * Sign in to an app in Carmia's server browser: its page streams here as pictures, and clicks, scrolling and typing
 * go back to it. Typed text is sent as text (not stored or logged); only the session the app sets is kept.
 */
export function LiveSignIn({ connectionId, appName, autoStart = false, reconnect = false, signedIn = false }: { connectionId: string; appName: string; autoStart?: boolean; reconnect?: boolean; signedIn?: boolean }) {
  const router = useRouter();
  const [live, setLive] = useState<{ id: string; width: number; height: number } | null>(null);
  const [frame, setFrame] = useState<{ src: string; url: string; popup: boolean } | null>(null);
  const [state, setState] = useState<"idle" | "starting" | "live" | "saving" | "notyet" | "ended">("idle");
  const [error, setError] = useState("");
  const view = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const queue = useRef<Ev[]>([]);
  const sending = useRef(false);
  const lastMove = useRef(0);
  const liveRef = useRef<string | null>(null);

  const start = useCallback(async () => {
    setError("");
    setFrame(null);
    setState("starting");
    const r = await startLiveAction(connectionId);
    if (r.error || !r.liveId) {
      setError(r.error ?? "Couldn't start the sign-in.");
      setState("idle");
      return;
    }
    liveRef.current = r.liveId;
    setLive({ id: r.liveId, width: r.width!, height: r.height! });
    setState("live");
  }, [connectionId]);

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
        <button type="button" className={signedIn ? "btn-ghost border border-line" : "btn-primary"} onClick={start} disabled={state === "starting"}>
          {state === "starting" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {state === "starting" ? `Opening ${appName}…` : reconnect ? `Sign in to ${appName} again` : `Sign in to ${appName}`}
        </button>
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
        <p className="min-w-0 flex-1 truncate rounded-md border border-line bg-canvas px-2.5 py-1 font-mono text-[12px] text-ink-2" title={frame?.url}>
          {frame?.url ?? "Opening…"}
        </p>
        <button type="button" className="btn-ghost h-8 border border-line px-2.5 text-[13px]" onClick={cancel}>
          Cancel
        </button>
        <button type="button" data-live-done className="btn-primary h-8 px-3 text-[13px]" onClick={() => finish(false)} disabled={state === "saving" || !frame}>
          {state === "saving" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          I'm signed in
        </button>
      </div>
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
        className="relative overflow-hidden rounded-xl border border-line bg-canvas shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-accent"
        style={{ aspectRatio: `${live?.width ?? 16} / ${live?.height ?? 10}` }}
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
        {frame ? (
          <img
            ref={img}
            src={frame.src}
            alt=""
            draggable={false}
            className="block h-full w-full select-none"
            onPointerDown={(e) => {
              view.current?.focus();
              e.currentTarget.setPointerCapture(e.pointerId);
              send({ t: "down", ...point(e), button: BUTTON[e.button] ?? "left", count: e.detail || 1 });
            }}
            onPointerUp={(e) => send({ t: "up", ...point(e), button: BUTTON[e.button] ?? "left", count: e.detail || 1 })}
            onPointerMove={(e) => {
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
      <p className="text-[12.5px] text-ink-3">
        Click into the view and sign in as you normally would. Passkeys and security keys can't reach this browser, so use push approval or a code. A dedicated training or demo account is best. Carmia keeps only the signed-in session, not what you type.
      </p>
    </section>
  );
}
