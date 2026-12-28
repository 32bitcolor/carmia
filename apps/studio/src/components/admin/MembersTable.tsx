"use client";

import { Check, Copy, KeyRound, LogOut, MoreHorizontal, Pencil, Search, ShieldOff, ShieldCheck, Smartphone, Trash2, X } from "lucide-react";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import {
  changeRoleAction, reactivateMemberAction, removeMemberAction, resetPasswordAction, resetTwoFactorAction, signOutMemberAction, suspendMemberAction, updateMemberAction, type ResetState,
} from "@/app/actions";
import { isRole, ROLES, type Role } from "@/lib/access-rules";
import { useMenu } from "../use-menu";

interface MemberRow {
  id: string;
  name: string;
  email: string;
  role: Role;
  suspended: boolean;
  mustChangePassword: boolean;
  twoFactor: boolean;
  courses: number;
  sessions: number;
  lastActive: string;
  added: string;
  /** How many other organizations on this Carmia they're in: their account (name, email, password) is theirs. */
  otherOrgs?: number;
}

const ROLE_HELP = { OWNER: "Everything, including administration", EDITOR: "Create and edit courses", VIEWER: "View courses and comment" } as const;
const roleLabel = (r: MemberRow["role"]) => r[0] + r.slice(1).toLowerCase();

export function MembersTable({ members, meId }: { members: MemberRow[]; meId: string }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "suspended" | "no-2fa" | MemberRow["role"]>("all");
  const [open, setOpen] = useState<{ id: string; panel: OpenPanel } | null>(null);
  const shown = useMemo(
    () =>
      members.filter((m) => {
        if (filter === "active" && m.suspended) return false;
        if (filter === "suspended" && !m.suspended) return false;
        if (filter === "no-2fa" && (m.twoFactor || m.suspended)) return false;
        if (isRole(filter) && m.role !== filter) return false;
        return !q.trim() || `${m.name} ${m.email}`.toLowerCase().includes(q.trim().toLowerCase());
      }),
    [members, q, filter],
  );
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <label className="flex h-9 min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-line bg-panel px-2.5">
          <Search size={15} className="text-ink-3" />
          <span className="sr-only">Search members</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" className="h-full flex-1 bg-transparent text-sm outline-none" />
        </label>
        <label className="sr-only" htmlFor="m-filter">
          Show
        </label>
        <select id="m-filter" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="h-9 rounded-lg border border-control bg-panel px-2 text-sm">
          <option value="all">Everyone ({members.length})</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="no-2fa">Without two-factor</option>
          <option value="OWNER">Owners</option>
          <option value="EDITOR">Editors</option>
          <option value="VIEWER">Viewers</option>
        </select>
      </div>
      <table className="w-full text-sm">
        <caption className="sr-only">Members</caption>
        <thead className="border-b border-line bg-canvas text-left text-[12px] font-semibold text-ink-2">
          <tr>
            <th scope="col" className="px-4 py-2.5">Member</th>
            <th scope="col" className="px-4 py-2.5">Role</th>
            <th scope="col" className="hidden px-4 py-2.5 md:table-cell">Status</th>
            <th scope="col" className="hidden px-4 py-2.5 md:table-cell">Last active</th>
            <th scope="col" className="hidden px-4 py-2.5 text-right md:table-cell">Courses</th>
            <th scope="col" className="px-4 py-2.5">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((m) => (
            <Row key={m.id} m={m} me={m.id === meId} others={members.filter((x) => x.id !== m.id && !x.suspended)} open={open?.id === m.id ? open.panel : null} setOpen={(p) => setOpen(p ? { id: m.id, panel: p } : null)} />
          ))}
          {shown.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-8 text-center text-ink-3">
                No members match.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

type OpenPanel = "edit" | "reset" | "two-factor" | "remove";

function StatusBadge({ m }: { m: MemberRow }) {
  if (m.suspended) return <span className="rounded-full bg-red-50 px-2 py-0.5 text-[12px] font-semibold text-red-800">Suspended</span>;
  if (m.mustChangePassword) return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-semibold text-amber-900">Password change pending</span>;
  return <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[12px] font-semibold text-emerald-800">Active</span>;
}

function Row({ m, me, others, open, setOpen }: { m: MemberRow; me: boolean; others: MemberRow[]; open: OpenPanel | null; setOpen: (p: OpenPanel | null) => void }) {
  const [menu, setMenu] = useState(false);
  // The menu is position: fixed so the card's overflow-hidden can't clip it; it opens upward near the bottom of the window.
  const [pos, setPos] = useState<{ right: number; top?: number; bottom?: number }>({ right: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  const toggle = () => {
    if (!menu && btn.current) {
      const r = btn.current.getBoundingClientRect();
      const right = window.innerWidth - r.right;
      setPos(window.innerHeight - r.bottom < 280 && r.top > window.innerHeight - r.bottom ? { right, bottom: window.innerHeight - r.top + 4 } : { right, top: r.bottom + 4 });
    }
    setMenu((v) => !v);
  };
  const cell = useMenu<HTMLTableCellElement>(menu, () => setMenu(false));
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    // Closes when its button moves away from it, not on the last event of a scroll that had already stopped.
    const at = btn.current?.getBoundingClientRect().top;
    const scrolled = () => btn.current?.getBoundingClientRect().top !== at && close();
    window.addEventListener("scroll", scrolled, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", scrolled, true);
      window.removeEventListener("resize", close);
    };
  }, [menu]);
  const item = "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-shade/[0.04]";
  return (
    <>
      <tr className={`border-b border-line ${m.suspended ? "bg-canvas/60" : ""}`}>
        <td className="px-4 py-3">
          <p className="font-medium">
            {m.name}
            {me && <span className="ml-2 rounded bg-shade/[0.05] px-1.5 py-0.5 text-[11px] font-semibold text-ink-2">You</span>}
          </p>
          <p className="break-all text-[12.5px] text-ink-2">{m.email}</p>
          {!me && !!m.otherOrgs && <p className="text-[11.5px] text-ink-3">Also in {m.otherOrgs} other organization{m.otherOrgs === 1 ? "" : "s"}: their account is their own</p>}
          <p className="mt-1 md:hidden">
            <StatusBadge m={m} />
            {m.twoFactor && <span className="ml-2 text-[11.5px] text-ink-2">Two-factor on</span>}
          </p>
        </td>
        <td className="px-4 py-3">
          <form action={changeRoleAction} className="flex items-center gap-1.5">
            <input type="hidden" name="id" value={m.id} />
            <select name="role" defaultValue={m.role} aria-label={`Role for ${m.name}`} className="h-8 rounded-md border border-control bg-panel px-2 text-[13px] " title={ROLE_HELP[m.role]} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {roleLabel(r)}
                </option>
              ))}
            </select>
          </form>
        </td>
        <td className="hidden px-4 py-3 md:table-cell">
          <StatusBadge m={m} />
          <span className="mt-1 block text-[11.5px] text-ink-2">Two-factor {m.twoFactor ? "on" : "off"}</span>
        </td>
        <td className="hidden px-4 py-3 text-ink-2 md:table-cell">
          {m.lastActive}
          {m.sessions > 0 && <span className="block text-[11.5px] text-ink-3">{m.sessions} signed-in browser{m.sessions === 1 ? "" : "s"}</span>}
        </td>
        <td className="hidden px-4 py-3 text-right tabular-nums text-ink-2 md:table-cell">{m.courses}</td>
        <td ref={cell} className="px-4 py-3 text-right">
          <button ref={btn} type="button" className="btn-ghost h-8 px-2" aria-label={`Actions for ${m.name}`} aria-haspopup="menu" aria-expanded={menu} onClick={toggle}>
            <MoreHorizontal size={16} />
          </button>
          {menu && (
            <div role="menu" aria-label={`Actions for ${m.name}`} style={pos} className="fixed z-50 max-h-[70vh] w-60 overflow-y-auto rounded-xl border border-line bg-panel p-1.5 text-left shadow-lg">
              {(me || !m.otherOrgs) && (
                <button role="menuitem" className={item} onClick={() => (setMenu(false), setOpen("edit"))}>
                  <Pencil size={14} /> Edit name or email
                </button>
              )}
              {!me && !m.otherOrgs && (
                <button role="menuitem" className={item} onClick={() => (setMenu(false), setOpen("reset"))}>
                  <KeyRound size={14} /> Reset password
                </button>
              )}
              {!me && !m.otherOrgs && m.twoFactor && (
                <button role="menuitem" className={item} onClick={() => (setMenu(false), setOpen("two-factor"))}>
                  <Smartphone size={14} /> Reset two-factor
                </button>
              )}
              {/* Close the menu from the action, not onClick: unmounting the form in onClick cancels its submit. */}
              {(me || !m.otherOrgs) && (
                <form action={async (f) => (setMenu(false), await signOutMemberAction(f))}>
                  <input type="hidden" name="id" value={m.id} />
                  <button role="menuitem" className={item}>
                    <LogOut size={14} /> {me ? "Sign out my other browsers" : "Sign out everywhere"}
                  </button>
                </form>
              )}
              {!me && (
                <form action={async (f) => (setMenu(false), await (m.suspended ? reactivateMemberAction : suspendMemberAction)(f))}>
                  <input type="hidden" name="id" value={m.id} />
                  <button role="menuitem" className={item}>
                    {m.suspended ? <ShieldCheck size={14} /> : <ShieldOff size={14} />} {m.suspended ? "Reactivate" : "Suspend"}
                  </button>
                </form>
              )}
              {!me && (
                <button role="menuitem" className={`${item} text-red-700 hover:bg-red-50`} onClick={() => (setMenu(false), setOpen("remove"))}>
                  <Trash2 size={14} /> {m.otherOrgs ? "Remove from this organization…" : "Remove…"}
                </button>
              )}
            </div>
          )}
        </td>
      </tr>
      {open && (
        <tr className="border-b border-line bg-canvas/50">
          <td colSpan={6} className="px-4 py-4">
            {open === "edit" && <EditPanel m={m} onDone={() => setOpen(null)} />}
            {open === "reset" && <ResetPanel m={m} onDone={() => setOpen(null)} />}
            {open === "two-factor" && <TwoFactorPanel m={m} onDone={() => setOpen(null)} />}
            {open === "remove" && <RemovePanel m={m} others={others} onDone={() => setOpen(null)} />}
          </td>
        </tr>
      )}
    </>
  );
}

function Panel({ title, onDone, children }: { title: string; onDone: () => void; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[13.5px] font-semibold">{title}</p>
        <button type="button" className="btn-ghost h-7 px-1.5" aria-label="Close" onClick={onDone}>
          <X size={15} />
        </button>
      </div>
      {children}
    </div>
  );
}

function EditPanel({ m, onDone }: { m: MemberRow; onDone: () => void }) {
  return (
    <Panel title={`Edit ${m.name}`} onDone={onDone}>
      <form action={async (f) => (await updateMemberAction(f), onDone())} className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1.3fr_auto] sm:items-end">
        <input type="hidden" name="id" value={m.id} />
        <div>
          <label className="label" htmlFor={`e-name-${m.id}`}>
            Name
          </label>
          <input className="field" id={`e-name-${m.id}`} name="name" defaultValue={m.name} required />
        </div>
        <div>
          <label className="label" htmlFor={`e-email-${m.id}`}>
            Email (used to sign in)
          </label>
          <input className="field" id={`e-email-${m.id}`} name="email" type="email" defaultValue={m.email} required />
        </div>
        <button className="btn-primary">Save</button>
      </form>
    </Panel>
  );
}

function ResetPanel({ m, onDone }: { m: MemberRow; onDone: () => void }) {
  const [state, action, pending] = useActionState<ResetState, FormData>(resetPasswordAction, undefined);
  const [copied, setCopied] = useState(false);
  return (
    <Panel title={`Reset ${m.name}'s password`} onDone={onDone}>
      {state?.password ? (
        <div role="status" className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
          <p>
            One-time password for <strong>{state.email}</strong>. It&apos;s shown only once: share it privately. They&apos;ll choose a new one when they sign in. Their browsers have been signed out.
          </p>
          <div className="flex items-center gap-2">
            <code className="rounded bg-panel px-2 py-1 font-mono">{state.password}</code>
            <button type="button" className="btn-ghost h-8 border border-line px-2 text-[12.5px]" onClick={() => (navigator.clipboard.writeText(state.password!), setCopied(true))}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      ) : (
        <form action={action} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={m.id} />
          <p className="text-sm text-ink-2">This signs them out everywhere and gives them a one-time password.</p>
          <button className="btn-primary" disabled={pending}>
            {pending ? "Resetting…" : "Reset password"}
          </button>
          {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        </form>
      )}
    </Panel>
  );
}

function TwoFactorPanel({ m, onDone }: { m: MemberRow; onDone: () => void }) {
  const [state, action, pending] = useActionState<ResetState, FormData>(resetTwoFactorAction, undefined);
  return (
    <Panel title={`Reset ${m.name}'s two-factor sign-in`} onDone={onDone}>
      {state?.email ? (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
          Done. {m.name} can sign in with their password alone, and set two-factor up again. Their browsers have been signed out.
        </p>
      ) : (
        <form action={action} className="space-y-3">
          <input type="hidden" name="id" value={m.id} />
          <p className="max-w-prose text-sm text-ink-2">
            For someone who can&apos;t use their passkey or phone and has no recovery codes left. It removes them all, so only their password protects the account until they set it up again. Make sure it&apos;s really {m.name} asking: call them, or ask in person.
          </p>
          <button className="btn-primary" disabled={pending}>
            {pending ? "Resetting…" : "Reset two-factor"}
          </button>
          {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        </form>
      )}
    </Panel>
  );
}

function RemovePanel({ m, others, onDone }: { m: MemberRow; others: MemberRow[]; onDone: () => void }) {
  const [confirm, setConfirm] = useState("");
  return (
    <Panel title={`Remove ${m.name}`} onDone={onDone}>
      <form action={async (f) => (await removeMemberAction(f), onDone())} className="space-y-3">
        <input type="hidden" name="id" value={m.id} />
        <p className="text-sm text-ink-2">
          They lose access immediately. Their {m.courses} course{m.courses === 1 ? "" : "s"}, uploads, brand kits and templates move to the member you choose. Consider <strong>Suspend</strong> instead if they might come back.
          {!!m.otherOrgs && " Their Carmia account stays, for the other organizations they're in."}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label className="label" htmlFor={`t-${m.id}`}>
              Move their work to
            </label>
            <select className="field" id={`t-${m.id}`} name="transferTo" defaultValue="">
              <option value="">Me</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} ({o.email})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor={`c-${m.id}`}>
              Type their email to confirm
            </label>
            <input className="field" id={`c-${m.id}`} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          </div>
          <button className="btn-primary bg-danger hover:bg-danger-hover" disabled={confirm.trim().toLowerCase() !== m.email}>
            Remove member
          </button>
        </div>
      </form>
    </Panel>
  );
}
