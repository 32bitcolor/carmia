"use client";

import { useActionState, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { checkConnectionAction, createConnectionAction, updateConnectionAction, type ConnectionFormState } from "@/app/captures/connections/actions";

export type ConnectionFields = { id: string; name: string; startUrl: string; allowedHosts: string; width: number; height: number };

/** Add an app connection (then sign it in), or change one. */
export function ConnectionForm({ connection }: { connection?: ConnectionFields }) {
  const [state, action, pending] = useActionState<ConnectionFormState, FormData>(connection ? updateConnectionAction : createConnectionAction, {});
  const p = connection ? `c-${connection.id}` : "c-new";
  return (
    <form action={action} className="space-y-4">
      {connection && <input type="hidden" name="id" value={connection.id} />}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${p}-name`}>
            Name
          </label>
          <input className="field" id={`${p}-name`} name="name" required maxLength={120} defaultValue={connection?.name} placeholder="JumpCloud admin portal (training)" />
        </div>
        <div>
          <label className="label" htmlFor={`${p}-url`}>
            Start page
          </label>
          <input className="field" id={`${p}-url`} name="startUrl" type="url" required defaultValue={connection?.startUrl} placeholder="https://console.example.com/" aria-describedby={`${p}-url-hint`} />
          <p id={`${p}-url-hint`} className="mt-1 text-[12px] text-ink-3">
            A page that needs signing in. Carmia opens it to sign in, and to check the session is still signed in.
          </p>
        </div>
      </div>
      <details className="rounded-lg border border-line px-3 py-2" open={!!connection}>
        <summary className="cursor-pointer text-sm font-medium">More options</summary>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr_1fr]">
          <div>
            <label className="label" htmlFor={`${p}-hosts`}>
              App's sites
            </label>
            <input className="field font-mono text-[13px]" id={`${p}-hosts`} name="allowedHosts" defaultValue={connection?.allowedHosts} placeholder="console.example.com, *.example.com" aria-describedby={`${p}-hosts-hint`} />
            <p id={`${p}-hosts-hint`} className="mt-1 text-[12px] text-ink-3">
              The start page's site always counts; a domain like example.com includes its subdomains. Recaptures stay on these sites, and the saved session holds only their cookies (sign-in pages on other sites, like your single sign-on, are fine).
            </p>
          </div>
          <div>
            <label className="label" htmlFor={`${p}-w`}>
              Width
            </label>
            <input className="field" id={`${p}-w`} name="width" type="number" min={800} max={1920} defaultValue={connection?.width ?? 1280} />
          </div>
          <div>
            <label className="label" htmlFor={`${p}-h`}>
              Height
            </label>
            <input className="field" id={`${p}-h`} name="height" type="number" min={600} max={1200} defaultValue={connection?.height ?? 800} />
          </div>
        </div>
      </details>
      {state.error && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="text-sm text-emerald-800">
          Saved.
        </p>
      )}
      <button className="btn-primary" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        {connection ? "Save changes" : "Add and sign in"}
      </button>
    </form>
  );
}

export function CheckNow({ id, label = "Check now" }: { id: string; label?: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="btn-ghost h-8 border border-line px-2.5 text-[13px]"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setMsg("");
            const r = await checkConnectionAction(id);
            // The reason shows in the status above (the page refreshes); here, just the answer.
            setMsg(
              r.error ??
                (r.status === "connected"
                  ? r.autoSignedIn
                    ? "Signed in with the saved sign-in."
                    : r.note || "Still signed in."
                  : r.triedSavedSignIn
                    ? "Signed out, and the saved sign-in didn't work (why is above)."
                    : "Signed out."),
            );
          })
        }
      >
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        {pending ? "Checking…" : label}
      </button>
      <span role="status" className="text-[13px] text-ink-2">
        {msg}
      </span>
    </span>
  );
}
