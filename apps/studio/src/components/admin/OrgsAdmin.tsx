"use client";

import { Building2, Check, Copy } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { approveRequestAction, createOrgAction, reactivateOrgAction, rejectRequestAction, suspendOrgAction, type CreateOrgState } from "@/app/admin/orgs/actions";
import { OrgAndSlug } from "@/components/SlugField";

type Result = { ok: boolean; error?: string; message?: string };

/** One status line for a list's actions, announced to screen readers. */
function useActions() {
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const act = (fn: () => Promise<Result>, done: string, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setNote(r.ok ? { text: r.message ?? done } : { text: r.error ?? "Something went wrong.", error: true });
      if (r.ok) after?.();
    });
  const status = (
    <p role="status" className={`min-h-5 text-sm ${note?.error ? "text-red-700" : "text-ink-2"}`}>
      {note?.text}
    </p>
  );
  return { pending, act, status };
}

type OrgRow = { id: string; name: string; slug: string; status: "ACTIVE" | "SUSPENDED"; suspendedReason: string | null; createdAt: string; members: number; courses: number; owner: string | null };

export function OrgsTable({ rows, currentOrgId }: { rows: OrgRow[]; currentOrgId: string }) {
  const { pending, act, status } = useActions();
  const [open, setOpen] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  return (
    <div className="space-y-2">
      {status}
      <ul className="card divide-y divide-line overflow-hidden" aria-label="Organizations">
        {rows.map((o) => (
          <li key={o.id} className="space-y-2 px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                <Building2 size={15} className="shrink-0 text-ink-3" aria-hidden />
                <span className="min-w-0 break-words font-semibold">{o.name}</span>
                <span className="whitespace-nowrap text-[13px] text-ink-3">{o.slug}</span>
                {o.id === currentOrgId && <span className="rounded bg-canvas px-1.5 py-0.5 text-[11.5px] font-semibold text-ink-2">You’re here</span>}
              </p>
              <span className={`rounded px-1.5 py-0.5 text-[11.5px] font-semibold ${o.status === "ACTIVE" ? "bg-emerald-100 text-emerald-900" : "bg-red-100 text-red-800"}`}>{o.status === "ACTIVE" ? "Active" : "Suspended"}</span>
            </div>
            <p className="text-[13px] text-ink-2">
              {o.members} member{o.members === 1 ? "" : "s"} · {o.courses} course{o.courses === 1 ? "" : "s"}
              {o.owner && (
                <>
                  {" "}
                  · owner <a href={`mailto:${o.owner}`} className="underline underline-offset-2">{o.owner}</a>
                </>
              )}{" "}
              · since {new Date(o.createdAt).toLocaleDateString()}
            </p>
            {o.status === "SUSPENDED" && o.suspendedReason && <p className="text-[13px] text-ink-3">Suspended: {o.suspendedReason}</p>}
            <div className="flex flex-wrap gap-2">
              {o.status === "ACTIVE" ? (
                o.id !== currentOrgId && (
                  <button className="btn-ghost h-8 border border-line text-[13px] text-red-700" aria-expanded={open === o.id} onClick={() => (setOpen(open === o.id ? null : o.id), setReason(""))}>
                    Suspend…
                  </button>
                )
              ) : (
                <button className="btn-primary h-8 text-[13px]" disabled={pending} onClick={() => act(() => reactivateOrgAction(o.id), `${o.name} is active again.`)}>
                  Reactivate
                </button>
              )}
            </div>
            {open === o.id && (
              <form
                className="flex flex-wrap items-end gap-2 rounded-lg border border-line p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  act(() => suspendOrgAction(o.id, reason), `${o.name} is suspended.`, () => setOpen(null));
                }}
              >
                <label className="min-w-0 flex-1 text-[13px]">
                  <span className="mb-1 block font-semibold text-ink-2">Its members can’t open it, and its links and AI connections stop working until you reactivate it. Nothing is deleted. Reason (optional, for operators):</span>
                  <input className="field h-9" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus maxLength={500} />
                </label>
                <button className="btn-primary h-9 bg-red-700" disabled={pending}>
                  Suspend
                </button>
                <button type="button" className="btn-ghost h-9" onClick={() => setOpen(null)}>
                  Cancel
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

type RequestRow = { id: string; slug: string; orgName: string; name: string; email: string; note: string | null; status: string; reason: string | null; createdAt: string; readyAt: string | null };
const BADGE: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Waiting for you", cls: "bg-amber-100 text-amber-950" },
  READY: { label: "Approved", cls: "bg-emerald-100 text-emerald-900" },
  REJECTED: { label: "Declined", cls: "bg-canvas text-ink-2" },
};

export function OrgRequests({ rows }: { rows: RequestRow[] }) {
  const { pending, act, status } = useActions();
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  if (!rows.length) return <p className="card px-4 py-8 text-center text-sm text-ink-3">No requests yet.</p>;
  return (
    <div className="space-y-2">
      {status}
      <ul className="card divide-y divide-line overflow-hidden" aria-label="Sign-up requests">
        {rows.map((r) => (
          <li key={r.id} className="space-y-2 px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="min-w-0 flex-1">
                <span className="font-semibold">{r.orgName}</span> <span className="text-[13px] text-ink-3">{r.slug}</span>
              </p>
              <span className={`rounded px-1.5 py-0.5 text-[11.5px] font-semibold ${BADGE[r.status]?.cls ?? "bg-canvas text-ink-2"}`}>{BADGE[r.status]?.label ?? r.status}</span>
            </div>
            <p className="text-[13px] text-ink-2">
              {r.name} · <a href={`mailto:${r.email}`} className="underline underline-offset-2">{r.email}</a> · asked {new Date(r.createdAt).toLocaleDateString()}
            </p>
            {r.note && <p className="rounded-lg bg-canvas px-3 py-2 text-[13px] text-ink-2">{r.note}</p>}
            {r.reason && <p className="text-[13px] text-ink-3">Declined: {r.reason}</p>}
            {r.status === "PENDING" && (
              <div className="flex flex-wrap gap-2">
                <button className="btn-primary h-8 text-[13px]" disabled={pending} onClick={() => act(() => approveRequestAction(r.id), `Approved ${r.orgName}.`)}>
                  Approve
                </button>
                <button className="btn-ghost h-8 border border-line text-[13px]" aria-expanded={open === r.id} onClick={() => (setOpen(open === r.id ? null : r.id), setText(""))}>
                  Decline…
                </button>
              </div>
            )}
            {open === r.id && (
              <form
                className="flex flex-wrap items-end gap-2 rounded-lg border border-line p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  act(() => rejectRequestAction(r.id, text), `Declined ${r.orgName}.`, () => setOpen(null));
                }}
              >
                <label className="min-w-0 flex-1 text-[13px]">
                  <span className="mb-1 block font-semibold text-ink-2">Reason (sent to them, optional)</span>
                  <input className="field h-9" value={text} onChange={(e) => setText(e.target.value)} autoFocus maxLength={500} />
                </label>
                <button className="btn-primary h-9" disabled={pending}>
                  Decline
                </button>
                <button type="button" className="btn-ghost h-9" onClick={() => setOpen(null)}>
                  Cancel
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CreateOrgForm() {
  const [state, action, pending] = useActionState<CreateOrgState, FormData>(createOrgAction, undefined);
  const [copied, setCopied] = useState(false);
  return (
    <section className="card p-5" aria-labelledby="new-org-h">
      <h2 id="new-org-h" className="text-[15px] font-semibold">
        Create an organization
      </h2>
      <p className="mt-1 text-sm text-ink-2">It starts empty, with its own settings. Its owner can sign in straight away and invite their team.</p>
      <form action={action} className="mt-4 grid gap-3 sm:grid-cols-2" key={state?.created?.name ?? "new"}>
        <OrgAndSlug autoFocus={false} />
        <div>
          <label className="label" htmlFor="o-owner-name">
            Owner’s name
          </label>
          <input className="field" id="o-owner-name" name="ownerName" autoComplete="off" maxLength={80} />
        </div>
        <div>
          <label className="label" htmlFor="o-owner-email">
            Owner’s email
          </label>
          <input className="field" id="o-owner-email" name="ownerEmail" type="email" autoComplete="off" required maxLength={200} />
        </div>
        <div className="sm:col-span-2">
          <button className="btn-primary h-10" disabled={pending}>
            <Building2 size={16} /> {pending ? "Creating…" : "Create organization"}
          </button>
        </div>
      </form>
      {state?.error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state?.created && (
        <div role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="font-semibold">{state.created.name} is ready.</p>
          {state.created.existing ? (
            <p className="mt-1">{state.created.email} already had a Carmia account, so they own it with that account.</p>
          ) : (
            state.created.password && (
              <>
                <p className="mt-1">{state.created.email} can sign in with this one-time password (it won’t be shown again):</p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[13px]">{state.created.password}</code>
                  <button type="button" className="btn-ghost h-8 border border-emerald-200 bg-white" onClick={() => (navigator.clipboard.writeText(state.created!.password!), setCopied(true))}>
                    {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </>
            )
          )}
        </div>
      )}
    </section>
  );
}
