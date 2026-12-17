"use client";

import { Check, Copy, Link2, Plus } from "lucide-react";
import { useActionState, useState } from "react";
import { addLtiPlatformAction, ltiRegistrationLinkAction, type LtiState } from "@/app/admin/lti-actions";

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn-ghost h-8 shrink-0 border border-line px-2.5 text-[12.5px]" aria-label={`Copy ${label}`} onClick={() => (navigator.clipboard.writeText(text), setDone(true))}>
      {done ? <Check size={14} /> : <Copy size={14} />} {done ? "Copied" : "Copy"}
    </button>
  );
}

export function LtiUrl({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 py-1.5">
      <span className="w-48 shrink-0 text-[12.5px] font-semibold text-ink-2">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded-md border border-line bg-canvas px-2 py-1 font-mono text-[12.5px]" title={value}>
        {value}
      </code>
      <CopyButton text={value} label={label} />
    </div>
  );
}

export function RegistrationLink() {
  const [state, action, pending] = useActionState<LtiState, FormData>(ltiRegistrationLinkAction, undefined);
  return (
    <div className="card p-5">
      <h2 className="text-[15px] font-semibold">Connect an LMS</h2>
      <p className="mt-1 text-sm text-ink-2">
        Make a registration link and give it to your LMS admin. In Moodle it goes in <b>Site administration → Plugins → Activity modules → External tool → Manage tools → Tool URL</b>; Canvas, Blackboard, Brightspace and others call it LTI Advantage <b>dynamic registration</b>. It works once, within 7 days.
      </p>
      <form action={action} className="mt-3">
        <button className="btn-primary h-9" disabled={pending}>
          <Link2 size={15} /> {pending ? "Making…" : "Make a registration link"}
        </button>
      </form>
      {state?.error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state?.link && (
        <div role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <p className="font-semibold">Registration link (shown once)</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-emerald-200 bg-white px-2 py-1 font-mono text-[12.5px]" title={state.link.url}>
              {state.link.url}
            </code>
            <CopyButton text={state.link.url} label="registration link" />
          </div>
          <p className="mt-2 text-[12.5px]">Works once, until {new Date(state.link.expiresAt).toLocaleDateString(undefined, { dateStyle: "medium" })}.</p>
        </div>
      )}
    </div>
  );
}

const FIELDS = [
  ["name", "Name", "e.g. Moodle (school)", false],
  ["issuer", "Issuer (platform ID)", "https://lms.example.edu", true],
  ["clientId", "Client ID", "", true],
  ["deploymentId", "Deployment ID", "Optional: the first launch's is remembered", false],
  ["authLoginUrl", "Authentication request URL", "https://lms.example.edu/…/auth", true],
  ["authTokenUrl", "Access token URL", "https://lms.example.edu/…/token", true],
  ["jwksUrl", "Public keyset URL", "https://lms.example.edu/…/certs", true],
] as const;

export function ManualPlatformForm() {
  const [state, action, pending] = useActionState<LtiState, FormData>(addLtiPlatformAction, undefined);
  return (
    <details className="card p-5">
      <summary className="cursor-pointer text-[15px] font-semibold">Connect by hand</summary>
      <p className="mt-2 text-sm text-ink-2">If your LMS can’t use a registration link: register CourseForge in the LMS with the tool details above, then copy the LMS’s details here.</p>
      <form action={action} className="mt-4 grid gap-3 sm:grid-cols-2">
        {FIELDS.map(([id, label, ph, req]) => (
          <div key={id}>
            <label className="label" htmlFor={`lti-${id}`}>
              {label}
            </label>
            <input className="field" id={`lti-${id}`} name={id} placeholder={ph} required={req} />
          </div>
        ))}
        <div className="sm:col-span-2">
          <button className="btn-primary h-9" disabled={pending}>
            <Plus size={15} /> {pending ? "Connecting…" : "Connect"}
          </button>
        </div>
      </form>
      {state?.error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state?.added && (
        <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {state.added} is connected.
        </p>
      )}
    </details>
  );
}
