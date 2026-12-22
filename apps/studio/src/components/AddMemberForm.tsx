"use client";

import { Check, Copy, UserPlus } from "lucide-react";
import { useActionState, useState } from "react";
import { addMemberAction, type MemberState } from "@/app/actions";

export function AddMemberForm() {
  const [state, action, pending] = useActionState<MemberState, FormData>(addMemberAction, undefined);
  const [copied, setCopied] = useState(false);
  return (
    <div className="card p-5">
      <h2 className="text-[15px] font-semibold">Add a member</h2>
      <p className="mt-1 text-sm text-ink-2">They’ll get a one-time password to sign in with (share it privately) and choose their own the first time they sign in. Someone who already has a Carmia account joins with it: their password doesn’t change.</p>
      <form action={action} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1.3fr_150px_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="m-name">Name</label>
          <input className="field" id="m-name" name="name" required />
        </div>
        <div>
          <label className="label" htmlFor="m-email">Email</label>
          <input className="field" id="m-email" name="email" type="email" required />
        </div>
        <div>
          <label className="label" htmlFor="m-role">Role</label>
          <select className="field" id="m-role" name="role" defaultValue="EDITOR">
            <option value="EDITOR">Editor</option>
            <option value="VIEWER">Viewer</option>
            <option value="OWNER">Owner</option>
          </select>
        </div>
        <button className="btn-primary h-10" disabled={pending}>
          <UserPlus size={16} /> {pending ? "Adding…" : "Add"}
        </button>
      </form>
      {state?.error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state?.joined && (
        <p role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {state.joined.name} already had a Carmia account, so they’ve joined this organization with it. They’ll find it in the menu under their name.
        </p>
      )}
      {state?.created && (
        <div role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm">
          <p className="font-semibold text-emerald-900">
            {state.created.name} can now sign in as {state.created.email}.
          </p>
          <p className="mt-1 text-emerald-900">This one-time password won’t be shown again:</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[13px]">{state.created.password}</code>
            <button
              type="button"
              className="btn-ghost h-8 border border-emerald-200 bg-white"
              onClick={() => (navigator.clipboard.writeText(state.created!.password), setCopied(true))}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-2 text-[12.5px] text-emerald-900">They can change it under their name → Account.</p>
        </div>
      )}
    </div>
  );
}
