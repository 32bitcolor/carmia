"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, Download, Loader2 } from "lucide-react";

/**
 * The start button the Carmia Capture extension listens for (its bridge script, on this page only). A real
 * click (a person's, or Claude in Chrome's) starts a session in this tab: it opens the app with the capture bar.
 * The extension reports itself and any error on <html> data attributes; this component just reflects them.
 */
export function StartCapture({ collectionName, defaultUrl }: { collectionName: string; defaultUrl: string }) {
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
  return (
    <div className="space-y-5">
      <form onSubmit={(e) => e.preventDefault()} className="space-y-3 rounded-2xl border border-line bg-white p-5 shadow-sm">
        <label htmlFor="cf-capture-url" className="block text-sm font-semibold">
          Web app to capture
        </label>
        <input id="cf-capture-url" data-cf-capture-url="" type="url" required defaultValue={defaultUrl} placeholder="https://app.example.com" className="field" autoComplete="url" />
        <p className="text-[13px] text-ink-3">
          Opens in this tab with the capture bar. Each click captures the screen and marks what was clicked; select <strong>Finish</strong> on the bar to come back here.
        </p>
        <button type="submit" data-cf-capture-start="" className="btn-primary" disabled={!ext || starting} aria-describedby="cf-capture-status">
          {starting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Start capturing into “{collectionName}”
        </button>
      </form>
      <div id="cf-capture-status" role="status" aria-live="polite" className="text-sm">
        {error ? (
          <p className="flex items-start gap-2 text-red-700">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : ext ? (
          <p className="flex items-center gap-2 text-ink-2">
            <CircleCheck className="size-4 text-accent" aria-hidden="true" />
            Carmia Capture {ext} is ready.
          </p>
        ) : waited ? (
          <div className="flex flex-wrap items-center gap-3 text-ink-2">
            <p>Carmia Capture isn’t installed in this browser, or isn’t connected to this Carmia.</p>
            <a href="/downloads/carmia-capture.zip" className="btn-ghost h-8 border border-line px-2.5 text-[13px]">
              <Download className="size-4" aria-hidden="true" /> Download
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
