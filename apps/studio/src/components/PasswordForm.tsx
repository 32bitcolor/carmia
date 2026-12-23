"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/app/actions";

export function PasswordForm({ minLength = 10 }: { minLength?: number }) {
  const [state, action, pending] = useActionState(changePasswordAction, undefined);
  return (
    <form action={action} className="card max-w-md space-y-4 p-5">
      <h2 className="text-[15px] font-semibold">Change password</h2>
      <div>
        <label className="label" htmlFor="current">Current password</label>
        <input className="field" id="current" name="current" type="password" autoComplete="current-password" required />
      </div>
      <div>
        <label className="label" htmlFor="next">New password</label>
        <input className="field" id="next" name="next" type="password" autoComplete="new-password" minLength={minLength} required aria-describedby="next-help" />
        <p id="next-help" className="mt-1 text-[12px] text-ink-3">At least {minLength} characters. Changing it signs you out of your other browsers.</p>
      </div>
      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {/* A full load: this tab may remember being sent here to change it. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      {state && "ok" in state && state.ok && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Password changed. Your other browsers were signed out. <a href="/" className="font-semibold underline underline-offset-2">Go to your courses</a></p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Change password"}</button>
    </form>
  );
}
