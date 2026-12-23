"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { ConfirmButton } from "../ConfirmButton";
import { removeSignInAction, saveSignInAction, type ConnectionFormState } from "@/app/captures/connections/actions";

/**
 * A connection's saved sign-in: write-only. The page knows only whether one is saved (and by whom, when);
 * the fields always start empty, and a blank password or secret keeps the saved one.
 */
export function SavedSignIn({ id, saved, mine, savedNote, hasAuthenticator }: { id: string; saved: boolean; mine: boolean; savedNote: string; hasAuthenticator: boolean }) {
  const [state, action, pending] = useActionState<ConnectionFormState, FormData>(saveSignInAction, {});
  const p = `si-${id}`;
  // Only whoever saved it can change part of it; anyone else replaces it whole.
  const keep = saved && mine;
  return (
    <div className="space-y-4">
      {saved && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
          <p className="text-[13px] text-emerald-900">
            A sign-in is saved{hasAuthenticator ? ", with an authenticator secret" : ""}. {savedNote}
          </p>
          <ConfirmButton label="Remove saved sign-in" className="btn-ghost h-8 border border-red-200 px-2.5 text-[13px] text-red-700 hover:bg-red-50" title="Remove the saved sign-in?" confirm="Remove sign-in" action={removeSignInAction} fields={{ id }}>
            <p>Carmia forgets the username and password{hasAuthenticator && ", and the authenticator secret"}. When the app signs Carmia out, someone has to sign in by hand before its screens can be recaptured from the server.</p>
            <p>Carmia never shows a saved sign-in, so you&apos;ll need to type it again to put it back.</p>
          </ConfirmButton>
        </div>
      )}
      <form action={action} className="space-y-4" autoComplete="off">
        <input type="hidden" name="id" value={id} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor={`${p}-user`}>
              Username or email
            </label>
            <input className="field" id={`${p}-user`} name="username" autoComplete="off" maxLength={320} spellCheck={false} placeholder={keep ? "Leave blank to keep" : ""} />
          </div>
          <div>
            <label className="label" htmlFor={`${p}-pass`}>
              Password
            </label>
            <input className="field" id={`${p}-pass`} name="password" type="password" autoComplete="new-password" maxLength={500} placeholder={keep ? "Leave blank to keep" : ""} />
          </div>
          <div>
            <label className="label" htmlFor={`${p}-totp`}>
              Authenticator secret <span className="font-normal text-ink-3">(optional)</span>
            </label>
            <input className="field font-mono text-[13px]" id={`${p}-totp`} name="totp" type="password" autoComplete="off" maxLength={600} placeholder={keep && hasAuthenticator ? "Leave blank to keep; - to remove" : "Secret or otpauth:// link"} aria-describedby={`${p}-totp-hint`} />
          </div>
        </div>
        <p id={`${p}-totp-hint`} className="text-[12px] text-ink-3">
          The authenticator secret is the setup key shown when you add the account to an authenticator app (or the otpauth:// link in its QR code). Carmia makes the six-digit codes from it.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-primary h-9" disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {saved ? "Replace saved sign-in" : "Save sign-in"}
          </button>
          <span role="status" className="text-[13px]">
            {state.error ? <span className="text-red-700">{state.error}</span> : state.ok ? <span className="text-emerald-800">Saved. Use Check now to try it.</span> : null}
          </span>
        </div>
      </form>
    </div>
  );
}
