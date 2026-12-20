"use client";

import { useActionState } from "react";
import { setSignInNameAction, type SlugState } from "@/app/admin/sso-actions";

/** The organization's sign-in name, for single sign-on on a shared install (web.carmia.io). */
export function SignInNameForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState<SlugState, FormData>(setSignInNameAction, undefined);
  return (
    <form action={action} className="card p-5">
      <h2 className="text-[15px] font-semibold">Sign-in name</h2>
      <p className="mt-1 text-sm text-ink-2">On the sign-in page, people type this name to sign in with your provider. Changing it changes the login URL under “Details for your provider”, so update your provider’s app too.</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 sm:max-w-xs">
          <label className="label" htmlFor="org-slug">
            Sign-in name
          </label>
          <input className="field" id="org-slug" name="slug" defaultValue={slug} required maxLength={30} autoCapitalize="none" spellCheck={false} aria-describedby="org-slug-msg" aria-invalid={state?.error ? true : undefined} />
        </div>
        <button className="btn-primary h-10" disabled={pending}>
          {pending ? "Saving…" : "Save sign-in name"}
        </button>
      </div>
      <p id="org-slug-msg" role="status" className={`mt-2 min-h-5 text-[12.5px] ${state?.error ? "text-red-700" : "text-ink-3"}`}>
        {state?.error ?? (state?.ok ? "Saved." : "Lowercase letters, numbers and hyphens.")}
      </p>
    </form>
  );
}
