"use client";

import { ExternalLink } from "lucide-react";
import { useState, useTransition } from "react";
import { approveTenantAction, rejectTenantAction, removeTenantAction, retryTenantAction } from "@/app/admin/tenants/actions";

type Row = { id: string; slug: string; host: string; orgName: string; name: string; email: string; note: string | null; status: string; error: string | null; reason: string | null; port: number | null; createdAt: string; readyAt: string | null };

const BADGE: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Waiting for you", cls: "bg-amber-100 text-amber-950" },
  APPROVED: { label: "Starting", cls: "bg-sky-100 text-sky-900" },
  PROVISIONING: { label: "Setting up", cls: "bg-sky-100 text-sky-900" },
  READY: { label: "Live", cls: "bg-emerald-100 text-emerald-900" },
  FAILED: { label: "Failed", cls: "bg-red-100 text-red-800" },
  REJECTED: { label: "Declined", cls: "bg-canvas text-ink-2" },
  REMOVING: { label: "Removing", cls: "bg-canvas text-ink-2" },
  REMOVED: { label: "Removed", cls: "bg-canvas text-ink-3" },
};

export function TenantsTable({ rows, full }: { rows: Row[]; full: boolean }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [open, setOpen] = useState<{ id: string; kind: "reject" | "remove" } | null>(null);
  const [text, setText] = useState("");
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const r = await fn();
      setNote(r.ok ? { text: done } : { text: r.error ?? "Something went wrong.", error: true });
      if (r.ok) (setOpen(null), setText(""));
    });

  if (!rows.length) return <p className="card px-4 py-8 text-center text-sm text-ink-3">No requests yet.</p>;
  return (
    <div className="space-y-3">
      <p role="status" className={`min-h-5 text-sm ${note?.error ? "text-red-700" : "text-ink-2"}`}>
        {note?.text}
      </p>
      <ul className="card divide-y divide-line overflow-hidden" aria-label="Requests">
        {rows.map((r) => (
          <li key={r.id} className="space-y-2 px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="min-w-0 flex-1">
                <span className="font-semibold">{r.orgName}</span> <span className="text-ink-3">·</span>{" "}
                {r.status === "READY" ? (
                  <a href={`https://${r.host}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
                    {r.host} <ExternalLink size={12} aria-hidden />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : (
                  <span className="text-ink-2">{r.host}</span>
                )}
              </p>
              <span className={`rounded px-1.5 py-0.5 text-[11.5px] font-semibold ${BADGE[r.status]?.cls}`}>{BADGE[r.status]?.label ?? r.status}</span>
            </div>
            <p className="text-[13px] text-ink-2">
              {r.name} · <a href={`mailto:${r.email}`} className="underline underline-offset-2">{r.email}</a> · asked {new Date(r.createdAt).toLocaleDateString()}
              {r.port && <span className="text-ink-3"> · port {r.port}</span>}
            </p>
            {r.note && <p className="rounded-lg bg-canvas px-3 py-2 text-[13px] text-ink-2">{r.note}</p>}
            {r.error && <p className="rounded-lg bg-red-50 px-3 py-2 font-mono text-[12px] whitespace-pre-wrap text-red-800">{r.error}</p>}
            {r.reason && <p className="text-[13px] text-ink-3">Declined: {r.reason}</p>}
            <div className="flex flex-wrap gap-2">
              {r.status === "PENDING" && (
                <>
                  <button className="btn-primary h-8 text-[13px]" disabled={pending || full} title={full ? "This server is at its install limit" : undefined} onClick={() => act(() => approveTenantAction(r.id), `Approved ${r.host}. It's being set up.`)}>
                    Approve
                  </button>
                  <button className="btn-ghost h-8 border border-line text-[13px]" aria-expanded={open?.id === r.id && open.kind === "reject"} onClick={() => (setOpen({ id: r.id, kind: "reject" }), setText(""))}>
                    Decline…
                  </button>
                </>
              )}
              {r.status === "FAILED" && (
                <button className="btn-primary h-8 text-[13px]" disabled={pending} onClick={() => act(() => retryTenantAction(r.id), `Trying ${r.host} again.`)}>
                  Try again
                </button>
              )}
              {["READY", "FAILED", "APPROVED"].includes(r.status) && (
                <button className="btn-ghost h-8 border border-line text-[13px] text-red-700" aria-expanded={open?.id === r.id && open.kind === "remove"} onClick={() => (setOpen({ id: r.id, kind: "remove" }), setText(""))}>
                  Remove…
                </button>
              )}
            </div>
            {open?.id === r.id && (
              <form
                className="flex flex-wrap items-end gap-2 rounded-lg border border-line p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (open.kind === "reject") act(() => rejectTenantAction(r.id, text), `Declined ${r.host}.`);
                  else act(() => removeTenantAction(r.id, text), `Removing ${r.host}.`);
                }}
              >
                <label className="min-w-0 flex-1 text-[13px]">
                  <span className="mb-1 block font-semibold text-ink-2">{open.kind === "reject" ? "Reason (sent to them, optional)" : `Removing deletes its courses and members (a final database backup is kept on the server). Type ${r.slug} to confirm.`}</span>
                  <input className="field h-9" value={text} onChange={(e) => setText(e.target.value)} autoFocus required={open.kind === "remove"} />
                </label>
                <button className={open.kind === "remove" ? "btn-primary h-9 bg-red-700" : "btn-primary h-9"} disabled={pending}>
                  {open.kind === "reject" ? "Decline" : "Remove for good"}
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
