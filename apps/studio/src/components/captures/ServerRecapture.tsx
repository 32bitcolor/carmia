"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Server } from "lucide-react";
import { recaptureFromServerAction } from "@/app/captures/actions";

type Result = Awaited<ReturnType<typeof recaptureFromServerAction>>;

/**
 * Recapture from Carmia's server: one screen, or every screen of a collection one after another (keep this page open
 * while it runs). Results wait in recapture review.
 */
export function ServerRecapture({ collectionId, screens, appName, label }: { collectionId: string; screens: { id: string; name: string }[]; appName: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ name: string; r: Result }[]>([]);
  const [at, setAt] = useState(0);
  const one = screens.length === 1;

  async function run() {
    setBusy(true);
    setDone([]);
    const out: { name: string; r: Result }[] = [];
    for (const [i, s] of screens.entries()) {
      setAt(i + 1);
      const r = await recaptureFromServerAction(s.id).catch(() => ({ ok: false as const, error: "That recapture didn't work." }));
      out.push({ name: s.name, r });
      setDone([...out]);
      if (!r.ok && "signedOut" in r && r.signedOut) break;
    }
    setBusy(false);
    router.refresh();
  }

  const ok = done.filter((d) => d.r.ok);
  const failed = done.filter((d) => !d.r.ok);
  const signedOut = failed.find((d) => !d.r.ok && "signedOut" in d.r && d.r.signedOut)?.r as { connectionId?: string } | undefined;
  const missing = ok.reduce((n, d) => n + (d.r.ok ? d.r.missing : 0), 0);
  const lost = ok.reduce((n, d) => n + (d.r.ok ? d.r.lost : 0), 0);
  const first = ok[0]?.r;

  return (
    <div className="space-y-2">
      <button type="button" className="btn-ghost h-9 border border-line" onClick={run} disabled={busy || !screens.length} title={`Carmia's server opens ${one ? "this screen" : "each screen"} in ${appName} and recaptures it; you review before anything changes`}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Server className="size-4" aria-hidden="true" />}
        {busy ? (one ? "Recapturing…" : `Recapturing ${at} of ${screens.length}…`) : (label ?? (one ? "Recapture from server" : `Recapture all ${screens.length} from server`))}
      </button>
      <div role="status" aria-live="polite" className="text-[13px]">
        {!busy && done.length > 0 && (
          <div className="space-y-1">
            {ok.length > 0 && (
              <p>
                {one ? "Recaptured" : `${ok.length} of ${screens.length} recaptured`}
                {lost ? `; ${lost} edit${lost === 1 ? "" : "s"} couldn't be carried over` : ""}
                {missing ? `; ${missing} file${missing === 1 ? "" : "s"} couldn't be copied` : ""}.{" "}
                <Link href={one && first?.ok ? first.compareUrl : `/captures/${collectionId}/recapture`} className="font-semibold underline underline-offset-2">
                  {one ? "Compare and keep or discard" : "Review recaptures"}
                </Link>
              </p>
            )}
            {signedOut ? (
              <p className="text-amber-900">
                {appName} signed Carmia out, so recapturing stopped.{" "}
                <Link href={`/captures/connections/${signedOut.connectionId}?connect=1`} className="font-semibold underline underline-offset-2">
                  Reconnect
                </Link>{" "}
                and run it again.
              </p>
            ) : (
              failed.map((d, i) => (
                <p key={i} className="text-red-700">
                  {one ? "" : `${d.name}: `}
                  {!d.r.ok && d.r.error}
                </p>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
