"use client";

import { Building2, FolderLock, Loader2, Lock, UserPlus, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { courseSharingAction, membersAction, setVisibilityAction, shareCourseAction, type CourseSharing } from "@/app/library-actions";
import { Modal } from "./Modal";

type Member = { id: string; name: string; email: string; role: string };
const select = "h-9 rounded-lg border border-control bg-white px-2 text-[13px] text-ink-2 outline-none focus:border-accent focus:ring-4 focus:ring-accent/15 disabled:opacity-60";
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

function Person({ name, email, children }: { name: string; email: string; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-black/[0.06] text-[11.5px] font-bold text-ink-2" aria-hidden>
        {initials(name)}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[13.5px] font-semibold">{name}</span>
        <span className="block truncate text-[12px] text-ink-3">{email}</span>
      </span>
      {children}
    </li>
  );
}

/**
 * Who can open a course: its owner, people it's shared with (edit or view),
 * its team folder's members, and optionally everyone in the organization.
 * Changes apply straight away.
 */
export function ShareCourseDialog({ courseId, onClose, verb = "Share" }: { courseId: string; onClose: () => void; /** The title's first words: those of the button that opened it. */ verb?: string }) {
  const [data, setData] = useState<CourseSharing | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState("");
  const [pickLevel, setPickLevel] = useState<"EDIT" | "VIEW">("EDIT");

  const load = useCallback(async () => {
    const [s, m] = await Promise.all([courseSharingAction(courseId), membersAction()]);
    if (!s.ok) return setError(s.error);
    setData(s.data!);
    if (m.ok) setMembers(m.data!);
  }, [courseId]);
  useEffect(() => void load(), [load]);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(true);
    setError("");
    const r = await fn();
    setBusy(false);
    if (!r.ok) return setError(r.error ?? "Something went wrong.");
    setStatus(done);
    await load();
  };

  const candidates = data ? members.filter((m) => m.id !== data.owner.id && !data.shares.some((s) => s.userId === m.id)) : [];
  const viewerRole = (id: string) => members.find((m) => m.id === id)?.role === "VIEWER";
  const manage = !!data?.canManage;

  return (
    <Modal title={data ? `${verb} “${data.title}”` : verb} onClose={onClose} width={540} footer={<button type="button" className="btn-primary h-9" onClick={onClose}>Done</button>}>
      {!data ? (
        error ? <p className="text-sm text-red-700">{error}</p> : <Loader2 className="mx-auto my-8 animate-spin text-ink-3" aria-label="Loading" />
      ) : (
        <div className="space-y-5">
          {manage && (
            <div>
              <label className="label" htmlFor="share-person">
                Add people
              </label>
              <div className="flex flex-wrap gap-2">
                <select id="share-person" className={`${select} min-w-0 flex-1`} value={pick} onChange={(e) => setPick(e.target.value)} disabled={busy || candidates.length === 0}>
                  <option value="">{candidates.length ? "Choose a member…" : "Everyone already has access"}</option>
                  {candidates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.email})
                    </option>
                  ))}
                </select>
                <select aria-label="Access for the new person" className={select} value={pickLevel} onChange={(e) => setPickLevel(e.target.value as "EDIT" | "VIEW")} disabled={busy}>
                  <option value="EDIT">Can edit</option>
                  <option value="VIEW">Can view</option>
                </select>
                <button
                  type="button"
                  className="btn-primary h-9"
                  disabled={!pick || busy}
                  onClick={() => run(() => shareCourseAction(courseId, pick, pickLevel), `Shared with ${members.find((m) => m.id === pick)?.name}.`).then(() => setPick(""))}
                >
                  <UserPlus size={15} /> Share
                </button>
              </div>
              {pick && viewerRole(pick) && pickLevel === "EDIT" && <p className="mt-1.5 text-[12px] text-ink-3">This member is a Viewer, so they'll be able to view it but not edit.</p>}
            </div>
          )}

          <section aria-labelledby="share-people">
            <h3 id="share-people" className="text-[13px] font-semibold text-ink-2">
              People with access
            </h3>
            <ul className="mt-1 divide-y divide-line">
              <Person name={data.owner.name} email={data.owner.email}>
                <span className="text-[12.5px] text-ink-3">Owner</span>
              </Person>
              {data.shares.map((s) => (
                <Person key={s.userId} name={s.name} email={s.email}>
                  {manage ? (
                    <select
                      aria-label={`Access for ${s.name}`}
                      className={select}
                      value={s.level}
                      disabled={busy}
                      onChange={(e) => {
                        const v = e.target.value;
                        void run(() => shareCourseAction(courseId, s.userId, v === "REMOVE" ? null : (v as "EDIT" | "VIEW")), v === "REMOVE" ? `${s.name} no longer has access.` : `${s.name} can ${v === "EDIT" ? "edit" : "view"}.`);
                      }}
                    >
                      <option value="EDIT">Can edit</option>
                      <option value="VIEW">Can view</option>
                      <option value="REMOVE">Remove access</option>
                    </select>
                  ) : (
                    <span className="text-[12.5px] text-ink-3">{s.level === "EDIT" ? "Can edit" : "Can view"}</span>
                  )}
                </Person>
              ))}
            </ul>
          </section>

          {data.folder && (
            <p className="flex gap-2 rounded-lg bg-black/[0.03] px-3 py-2.5 text-[13px] text-ink-2">
              <FolderLock size={15} className="mt-0.5 shrink-0" aria-hidden />
              <span>
                It's in the team folder <strong>{data.folder.name}</strong>, so its {data.folder.members} member{data.folder.members === 1 ? "" : "s"}
                {data.folder.everyone ? " and everyone in the organization" : ""} can open it too. Change that from the folder's Share menu.
              </span>
            </p>
          )}

          <section aria-labelledby="share-general">
            <h3 id="share-general" className="text-[13px] font-semibold text-ink-2">
              General access
            </h3>
            <div className="mt-2 flex items-start gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-black/[0.06] text-ink-2" aria-hidden>
                {data.visibility === "ORG" ? <Building2 size={15} /> : <Lock size={15} />}
              </span>
              <div className="min-w-0 flex-1">
                <select
                  aria-label="General access"
                  className={`${select} w-full`}
                  value={data.visibility}
                  disabled={!manage || busy}
                  onChange={(e) => run(() => setVisibilityAction(courseId, e.target.value as "PRIVATE" | "ORG"), e.target.value === "ORG" ? `Everyone in ${data.orgName} can open it.` : "Only people with access can open it.")}
                >
                  <option value="PRIVATE">Only people with access</option>
                  <option value="ORG">Everyone in {data.orgName}</option>
                </select>
                <p className="mt-1 text-[12px] text-ink-3">
                  {data.visibility === "ORG" ? (
                    <>
                      <Users size={11} className="mr-1 inline" aria-hidden />
                      Editors can edit it and Viewers can view it.
                    </>
                  ) : (
                    "Only the people above (and organization owners) can open it."
                  )}
                </p>
              </div>
            </div>
          </section>

          {!manage && <p className="text-[12.5px] text-ink-3">Only the course's owner (or an organization owner) can change who it's shared with.</p>}
          <p className="sr-only" role="status" aria-live="polite">
            {status}
          </p>
          {error && (
            <p className="text-[13px] text-red-700" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
