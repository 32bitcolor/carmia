"use client";

import { Folder, FolderLock, Home, Loader2, Trash2, UserPlus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { createFolderAction, deleteFolderAction, folderSharingAction, membersAction, moveCourseAction, moveTargetsAction, renameFolderAction, setFolderSharingAction } from "@/app/library-actions";
import { Modal } from "./Modal";

type Level = "EDIT" | "VIEW";
const select = "h-9 rounded-lg border border-control bg-panel px-2 text-[13px] text-ink-2 outline-none focus:border-accent focus:ring-4 focus:ring-accent/15 disabled:opacity-60";
const Err = ({ text }: { text: string }) =>
  text ? (
    <p className="mt-3 text-[13px] text-red-700" role="alert">
      {text}
    </p>
  ) : null;

/** Name a new private or team folder (inside `parentId` for a subfolder). */
export function NewFolderDialog({ kind, parentId, onClose }: { kind: "PRIVATE" | "TEAM"; parentId?: string | null; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    const r = await createFolderAction({ name, kind, parentId });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onClose();
    router.push(`/?folder=${r.data!.id}`);
  };
  return (
    <Modal
      title={parentId ? "New subfolder" : kind === "TEAM" ? "New team folder" : "New private folder"}
      onClose={onClose}
      width={440}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn-ghost h-9" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="new-folder" className="btn-primary h-9" disabled={busy || !name.trim()}>
            {busy && <Loader2 size={15} className="animate-spin" />} Create folder
          </button>
        </>
      }
    >
      <form id="new-folder" onSubmit={(e) => (e.preventDefault(), void submit())}>
        <label className="label" htmlFor="folder-name">
          Folder name
        </label>
        <input id="folder-name" className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={kind === "TEAM" ? "e.g. Customer training" : "e.g. Drafts"} />
        <p className="mt-2 text-[12.5px] text-ink-3">
          {parentId ? "It's shared like the folder it's in." : kind === "TEAM" ? "Next, choose who to share it with. Everyone you add can open the courses in it." : "Only you can see a private folder and the courses in it, unless you share a course."}
        </p>
        <Err text={error} />
      </form>
    </Modal>
  );
}

export function RenameFolderDialog({ id, current, onClose }: { id: string; current: string; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    const r = await renameFolderAction(id, name);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onClose();
    router.refresh();
  };
  return (
    <Modal
      title="Rename folder"
      onClose={onClose}
      width={440}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn-ghost h-9" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="rename-folder" className="btn-primary h-9" disabled={busy || !name.trim()}>
            Rename
          </button>
        </>
      }
    >
      <form id="rename-folder" onSubmit={(e) => (e.preventDefault(), void submit())}>
        <label className="label" htmlFor="rename-name">
          Folder name
        </label>
        <input id="rename-name" className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        <Err text={error} />
      </form>
    </Modal>
  );
}

export function DeleteFolderDialog({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    const r = await deleteFolderAction(id);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onClose();
    router.push(r.data?.parentId ? `/?folder=${r.data.parentId}` : "/");
  };
  return (
    <Modal
      title={`Delete “${name}”?`}
      onClose={onClose}
      width={440}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn-ghost h-9" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn h-9 bg-danger text-white hover:bg-danger-hover" onClick={submit} disabled={busy}>
            <Trash2 size={15} /> Delete folder
          </button>
        </>
      }
    >
      <p className="text-[13.5px] text-ink-2">No courses are deleted. Everything inside moves up a level; courses at the top go back to their owners' My courses, so people who only had access through this folder lose it.</p>
      <Err text={error} />
    </Modal>
  );
}

/** Who a team folder is shared with: members with edit or view access, and optionally everyone. */
export function FolderShareDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const router = useRouter();
  type Data = NonNullable<Awaited<ReturnType<typeof folderSharingAction>> & { ok: true }>["data"];
  const [data, setData] = useState<Data | null>(null);
  const [members, setMembers] = useState<{ id: string; name: string; email: string }[]>([]);
  const [list, setList] = useState<{ userId: string; name: string; email: string; level: Level }[]>([]);
  const [everyone, setEveryone] = useState<Level | "">("");
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [s, m] = await Promise.all([folderSharingAction(id), membersAction()]);
    if (!s.ok) return setError(s.error);
    setData(s.data!);
    setList(s.data!.members);
    setEveryone(s.data!.everyone ?? "");
    if (m.ok) setMembers(m.data!);
  }, [id]);
  useEffect(() => void load(), [load]);

  const save = async () => {
    setBusy(true);
    const r = await setFolderSharingAction(id, { everyone: everyone || null, members: list.map((m) => ({ userId: m.userId, level: m.level })) });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onClose();
    router.refresh();
  };
  const candidates = data ? members.filter((m) => m.id !== data.ownerId && !list.some((l) => l.userId === m.id)) : [];
  const manage = !!data?.canManage;

  return (
    <Modal
      title={data ? `Share “${data.name}”` : "Share folder"}
      onClose={onClose}
      width={540}
      busy={busy}
      footer={
        manage ? (
          <>
            <button type="button" className="btn-ghost h-9" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn-primary h-9" onClick={save} disabled={busy}>
              {busy && <Loader2 size={15} className="animate-spin" />} Save
            </button>
          </>
        ) : (
          <button type="button" className="btn-primary h-9" onClick={onClose}>
            Done
          </button>
        )
      }
    >
      {!data ? (
        error ? <Err text={error} /> : <Loader2 className="mx-auto my-8 animate-spin text-ink-3" aria-label="Loading" />
      ) : (
        <div className="space-y-5">
          <p className="flex gap-2 text-[13px] text-ink-2">
            <Users size={15} className="mt-0.5 shrink-0" aria-hidden /> Members can open every course in this folder and its subfolders. With edit access they can also change those courses and add courses and folders.
          </p>
          {manage && (
            <div className="flex flex-wrap gap-2">
              <select aria-label="Add a member" className={`${select} min-w-0 flex-1`} value={pick} onChange={(e) => setPick(e.target.value)} disabled={candidates.length === 0}>
                <option value="">{candidates.length ? "Add a member…" : "Everyone is already a member"}</option>
                {candidates.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.email})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-ghost h-9 border border-line"
                disabled={!pick}
                onClick={() => {
                  const m = members.find((x) => x.id === pick)!;
                  setList((l) => [...l, { userId: m.id, name: m.name, email: m.email, level: "EDIT" }]);
                  setPick("");
                }}
              >
                <UserPlus size={15} /> Add
              </button>
            </div>
          )}
          <ul className="divide-y divide-line">
            <li className="flex items-center justify-between py-2 text-[13.5px]">
              <span className="font-semibold">{data.ownerName}</span>
              <span className="text-[12.5px] text-ink-3">Owner</span>
            </li>
            {list.map((m) => (
              <li key={m.userId} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[13.5px] font-semibold">{m.name}</span>
                  <span className="block truncate text-[12px] text-ink-3">{m.email}</span>
                </span>
                {manage ? (
                  <select
                    aria-label={`Access for ${m.name}`}
                    className={select}
                    value={m.level}
                    onChange={(e) => {
                      const v = e.target.value;
                      setList((l) => (v === "REMOVE" ? l.filter((x) => x.userId !== m.userId) : l.map((x) => (x.userId === m.userId ? { ...x, level: v as Level } : x))));
                    }}
                  >
                    <option value="EDIT">Can edit</option>
                    <option value="VIEW">Can view</option>
                    <option value="REMOVE">Remove</option>
                  </select>
                ) : (
                  <span className="text-[12.5px] text-ink-3">{m.level === "EDIT" ? "Can edit" : "Can view"}</span>
                )}
              </li>
            ))}
          </ul>
          <div>
            <label className="label" htmlFor="folder-everyone">
              Everyone else in the organization
            </label>
            <select id="folder-everyone" className={`${select} w-full`} value={everyone} onChange={(e) => setEveryone(e.target.value as Level | "")} disabled={!manage}>
              <option value="">No access</option>
              <option value="VIEW">Can view</option>
              <option value="EDIT">Can edit</option>
            </select>
          </div>
          {!manage && <p className="text-[12.5px] text-ink-3">Only the folder's owner (or an organization owner) can change who it's shared with.</p>}
          <Err text={error} />
        </div>
      )}
    </Modal>
  );
}

/** Move a course to My courses, one of the owner's private folders, or a team folder. */
export function MoveCourseDialog({ courseId, title, current, onClose }: { courseId: string; title: string; current: string | null; onClose: () => void }) {
  const router = useRouter();
  const [targets, setTargets] = useState<{ id: string; name: string; kind: "PRIVATE" | "TEAM"; parentId: string | null }[] | null>(null);
  const [choice, setChoice] = useState<string>(current ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void moveTargetsAction(courseId).then((r) => (r.ok ? setTargets(r.data!) : setError(r.error)));
  }, [courseId]);
  const submit = async () => {
    setBusy(true);
    const r = await moveCourseAction(courseId, choice || null);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onClose();
    router.refresh();
  };
  // Folders as an indented tree: private first, then team.
  const tree = (kind: "PRIVATE" | "TEAM") => {
    const out: { id: string; name: string; depth: number }[] = [];
    const walk = (parent: string | null, depth: number) => {
      for (const f of (targets ?? []).filter((t) => t.kind === kind && t.parentId === parent)) {
        out.push({ id: f.id, name: f.name, depth });
        walk(f.id, depth + 1);
      }
    };
    // Roots are folders whose parent isn't itself a target (e.g. a team subfolder you can add to).
    for (const f of (targets ?? []).filter((t) => t.kind === kind && !(targets ?? []).some((p) => p.id === t.parentId))) {
      out.push({ id: f.id, name: f.name, depth: 0 });
      walk(f.id, 1);
    }
    return out;
  };
  const option = (id: string, label: string, icon: React.ReactNode, depth = 0) => (
    <label key={id || "root"} className={`flex cursor-pointer items-center gap-2.5 rounded-lg py-2 pr-3 text-[13.5px] transition hover:bg-shade/[0.03] ${choice === id ? "bg-accent/[0.07] font-semibold" : ""}`} style={{ paddingLeft: 12 + depth * 18 }}>
      <input type="radio" name="move-target" className="accent-[var(--color-accent)]" checked={choice === id} onChange={() => setChoice(id)} />
      {icon}
      <span className="truncate">{label}</span>
      {current === id && <span className="ml-auto text-[11.5px] font-normal text-ink-3">Current</span>}
    </label>
  );
  return (
    <Modal
      title={`Move “${title}”`}
      onClose={onClose}
      width={480}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn-ghost h-9" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary h-9" onClick={submit} disabled={busy || !targets || choice === (current ?? "")}>
            {busy && <Loader2 size={15} className="animate-spin" />} Move here
          </button>
        </>
      }
    >
      {!targets ? (
        error ? <Err text={error} /> : <Loader2 className="mx-auto my-8 animate-spin text-ink-3" aria-label="Loading" />
      ) : (
        <fieldset>
          <legend className="sr-only">Destination</legend>
          {option("", "My courses (the owner's)", <Home size={15} className="text-ink-3" aria-hidden />)}
          {tree("PRIVATE").length > 0 && <p className="mt-3 px-3 text-[11px] font-semibold tracking-wide text-ink-3">PRIVATE FOLDERS</p>}
          {tree("PRIVATE").map((f) => option(f.id, f.name, <Folder size={15} className="text-ink-3" aria-hidden />, f.depth))}
          {tree("TEAM").length > 0 && <p className="mt-3 px-3 text-[11px] font-semibold tracking-wide text-ink-3">TEAM FOLDERS</p>}
          {tree("TEAM").map((f) => option(f.id, f.name, <FolderLock size={15} className="text-ink-3" aria-hidden />, f.depth))}
          <p className="mt-3 px-1 text-[12px] text-ink-3">Moving into a team folder shares the course with the folder's members; moving it out stops that.</p>
          <Err text={error} />
        </fieldset>
      )}
    </Modal>
  );
}
