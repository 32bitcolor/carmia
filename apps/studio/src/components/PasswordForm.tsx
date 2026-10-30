"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/app/actions";

export function PasswordForm() {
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
        <input className="field" id="next" name="next" type="password" autoComplete="new-password" minLength={10} required />
      </div>
      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state && "ok" in state && state.ok && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Password changed.</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Change password"}</button>
    </form>
  );
}
