"use client";

import { startAuthentication } from "@simplewebauthn/browser";
import { KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askPasskeyAction, verifyPasskeyAction } from "@/app/login/verify/actions";
import { isMovingOn, passkeyProblem } from "./passkey-client";

/** The second step of a sign-in, with a passkey. */
export function PasskeyButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setSaid(null);
    try {
      const options = await askPasskeyAction();
      if (!options) return router.replace("/login?expired=1");
      let answer;
      try {
        answer = await startAuthentication({ optionsJSON: options });
      } catch (e) {
        setSaid(passkeyProblem(e) ?? "No passkey was used. Try again when you're ready.");
        return setBusy(false);
      }
      const r = await verifyPasskeyAction(answer);
      if (r?.error) setSaid(r.error);
    } catch (e) {
      if (isMovingOn(e)) return; // signed in: the button stays busy until the next page is here
      setSaid("Something went wrong. Check your connection and try again.");
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      {said && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {said}
        </p>
      )}
      <button type="button" className="btn-primary w-full" onClick={() => void go()} disabled={busy} autoFocus>
        <KeyRound size={16} aria-hidden /> {busy ? "Waiting for your passkey…" : "Use your passkey"}
      </button>
    </div>
  );
}
