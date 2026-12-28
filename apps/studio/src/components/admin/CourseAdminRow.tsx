"use client";

import { ArrowRightLeft, ExternalLink, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { adminDeleteCourseAction, transferCourseAction } from "@/app/admin/actions";

export function CourseAdminRow({ course: c, members }: { course: { id: string; title: string; owner: string; ownerId: string; ownerSuspended: boolean; edited: string; links: number; comments: number }; members: { id: string; name: string; email: string }[] }) {
  const [open, setOpen] = useState<null | "transfer" | "delete">(null);
  const [confirm, setConfirm] = useState("");
  return (
    <>
      <tr className="border-b border-line">
        <td className="px-4 py-3 font-medium">{c.title}</td>
        <td className="px-4 py-3 text-ink-2">
          {c.owner}
          {c.ownerSuspended && <span className="ml-1.5 rounded-full bg-red-50 px-1.5 text-[11px] font-semibold text-red-800">suspended</span>}
        </td>
        <td className="px-4 py-3 text-ink-2">{c.edited}</td>
        <td className="px-4 py-3 text-right tabular-nums text-ink-2">{c.links}</td>
        <td className="px-4 py-3 text-right tabular-nums text-ink-2">{c.comments}</td>
        <td className="px-4 py-3">
          <div className="flex justify-end gap-1">
            <Link href={`/courses/${c.id}`} className="btn-ghost h-8 px-2" aria-label={`Open ${c.title}`} title="Open">
              <ExternalLink size={15} />
            </Link>
            <button type="button" className="btn-ghost h-8 px-2" aria-label={`Transfer ${c.title}`} title="Transfer ownership" onClick={() => setOpen(open === "transfer" ? null : "transfer")}>
              <ArrowRightLeft size={15} />
            </button>
            <button type="button" className="btn-ghost h-8 px-2 text-red-700 hover:bg-red-50" aria-label={`Delete ${c.title}`} title="Delete" onClick={() => setOpen(open === "delete" ? null : "delete")}>
              <Trash2 size={15} />
            </button>
          </div>
        </td>
      </tr>
      {open && (
        <tr className="border-b border-line bg-canvas/50">
          <td colSpan={6} className="px-4 py-3">
            <div className="flex flex-wrap items-end gap-3">
              {open === "transfer" ? (
                <form action={async (f) => (await transferCourseAction(f), setOpen(null))} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="id" value={c.id} />
                  <div>
                    <label className="label" htmlFor={`to-${c.id}`}>
                      New owner of “{c.title}”
                    </label>
                    <select className="field" id={`to-${c.id}`} name="to" defaultValue={c.ownerId}>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.email})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button className="btn-primary">Transfer</button>
                </form>
              ) : (
                <form action={async (f) => (await adminDeleteCourseAction(f), setOpen(null))} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="id" value={c.id} />
                  <div>
                    <label className="label" htmlFor={`del-${c.id}`}>
                      Type the course title to delete it, with its review links and comments. This can&apos;t be undone.
                    </label>
                    <input className="field" id={`del-${c.id}`} name="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
                  </div>
                  <button className="btn-primary bg-danger hover:bg-danger-hover" disabled={confirm.trim() !== c.title.trim()}>
                    Delete course
                  </button>
                </form>
              )}
              <button type="button" className="btn-ghost h-9 px-2" aria-label="Close" onClick={() => setOpen(null)}>
                <X size={15} />
              </button>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
