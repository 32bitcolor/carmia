"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, ExternalLink, Loader2 } from "lucide-react";

/**
 * The start button the Carmia Capture extension listens for (its bridge script, on this page only). A real
 * click (a person's, or Claude in Chrome's) starts a session in this tab: it opens the app with the capture bar.
 * The extension reports itself and any error on <html> data attributes; this component just reflects them.
 */
/** Capture modes (as in the extension's popup). Screenshots are pictures of the visible area, not editable pages. */
const MODES = [
  { id: "click", label: "Click to capture", help: "Each click captures the screen just before it and marks what you clicked." },
  { id: "manual", label: "Manual capture", help: "Capture with the bar's button, Shift+click or your shortcut (Alt+Shift+C unless you've changed it)." },
  { id: "screenshot", label: "Screenshot", help: "A picture of the visible area, with the bar's button or your shortcut (Alt+Shift+C unless you've changed it)." },
  { id: "click-screenshot", label: "Click to screenshot", help: "A picture of the visible area on each click." },
] as const;

/** Carmia Capture in the Chrome Web Store (Chrome keeps that copy up to date). The help covers the zip, for when the store is blocked. */
const STORE = "https://chromewebstore.google.com/detail/carmia-capture/eiabknnkokgegkmfanjjmbjkmbgpkfii";

/** Recapture needs Carmia Capture 0.5 or later. */
const recaptureReady = (v: string | null) => !!v && Number(v.split(".")[0]) * 1000 + Number(v.split(".")[1]) >= 5;

export function StartCapture({ collectionName, defaultUrl, recapture }: { collectionName: string; defaultUrl: string; recapture?: { value: string; label: string; kind: string } }) {
  const [ext, setExt] = useState<string | null>(null);
  const [state, setState] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const read = () => {
      setExt(root.dataset.cfCaptureExtension ?? null);
      setState(root.dataset.cfCaptureState ?? null);
      setError(root.dataset.cfCaptureError ?? null);
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(root, { attributes: true, attributeFilter: ["data-cf-capture-extension", "data-cf-capture-state", "data-cf-capture-error"] });
    const t = setTimeout(() => setWaited(true), 1500);
    return () => (mo.disconnect(), clearTimeout(t));
  }, []);

  const starting = state === "starting";
  const old = !!recapture && !!ext && !recaptureReady(ext);
  // Recapturing: set the page up the way it was, then capture (a click would capture before you're there).
  const defaultMode = recapture ? (recapture.kind === "image" ? "screenshot" : "manual") : "click";
  return (
    <div className="space-y-5">
      <form onSubmit={(e) => e.preventDefault()} className="space-y-3 rounded-2xl border border-line bg-white p-5 shadow-sm">
        {recapture && <input type="hidden" data-cf-recapture="" value={recapture.value} />}
        <label htmlFor="cf-capture-url" className="block text-sm font-semibold">
          {recapture ? "Page to open first" : "Web app to capture"}
        </label>
        <input id="cf-capture-url" data-cf-capture-url="" type="url" required defaultValue={defaultUrl} placeholder="https://app.example.com" className="field" autoComplete="url" />
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">How to capture</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {MODES.map((m) => (
              <label key={m.id} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line p-3 text-sm has-[:checked]:border-accent has-[:checked]:ring-1 has-[:checked]:ring-accent">
                <input type="radio" name="cf-capture-mode" value={m.id} data-cf-capture-mode="" defaultChecked={m.id === defaultMode} className="mt-0.5" />
                <span>
                  <span className="font-medium">{m.label}</span>
                  {m.id === defaultMode && <span className="ml-1.5 text-[12px] text-ink-3">(recommended)</span>}
                  <span className="block text-[12.5px] text-ink-2">{m.help}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="text-[12.5px] text-ink-3">Video recording is coming later.</p>
        </fieldset>
        <p className="text-[13px] text-ink-3">
          {recapture ? (
            <>
              Opens in this tab with the capture bar. Make each screen look the way it did, then select <strong>Recapture</strong> on the bar. Select <strong>Finish</strong> to compare the new screens with the old ones.
            </>
          ) : (
            <>
              Opens in this tab with the capture bar. Select <strong>Finish</strong> on the bar to come back here.
            </>
          )}
        </p>
        <button type="submit" data-cf-capture-start="" className="btn-primary" disabled={!ext || starting || old} aria-describedby="cf-capture-status">
          {starting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {recapture ? `Start recapturing ${recapture.label}` : `Start capturing into “${collectionName}”`}
        </button>
      </form>
      <div id="cf-capture-status" role="status" aria-live="polite" className="text-sm">
        {error ? (
          <p className="flex items-start gap-2 text-red-700">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : old ? (
          <p className="flex items-start gap-2 text-red-700">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Carmia Capture {ext} can’t recapture. Remove it in chrome://extensions, then{" "}
              <a href={STORE} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                add the latest version from the Chrome Web Store
              </a>{" "}
              and connect it again.
            </span>
          </p>
        ) : ext ? (
          <p className="flex items-center gap-2 text-ink-2">
            <CircleCheck className="size-4 text-accent" aria-hidden="true" />
            Carmia Capture {ext} is ready.
          </p>
        ) : waited ? (
          <div className="flex flex-wrap items-center gap-3 text-ink-2">
            <p>Carmia Capture isn’t installed in this browser, or isn’t connected to this Carmia.</p>
            <a href={STORE} target="_blank" rel="noreferrer" className="btn-ghost h-8 border border-line px-2.5 text-[13px]">
              <ExternalLink className="size-4" aria-hidden="true" /> Get it from the Chrome Web Store
            </a>
            <Link href="/help/web-captures" className="text-[13px] underline underline-offset-2">
              How to install and connect it
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
