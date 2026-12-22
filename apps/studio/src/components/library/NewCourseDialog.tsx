"use client";

import { FilePlus2, Loader2, Plus, Presentation, Sparkles, Zap } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { createCourseAction } from "@/app/actions";
import { Modal } from "./Modal";

export interface StartOption {
  id: string;
  label: string;
  description: string;
}

const ICON: Record<string, typeof FilePlus2> = { blank: FilePlus2, microlearning: Zap, deck: Presentation, sample: Sparkles };

/** The "New course" button on the Courses page: a dialog with the title and what to start from. */
export function NewCourseButton({ templates, folder }: { templates: StartOption[]; folder?: { id: string; name: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-primary h-9 px-3.5 text-[13.5px]" onClick={() => setOpen(true)}>
        <Plus size={16} aria-hidden /> New course
      </button>
      <AnimatePresence>{open && <NewCourseDialog templates={templates} folder={folder} onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  );
}

function NewCourseDialog({ templates, folder, onClose }: { templates: StartOption[]; folder?: { id: string; name: string }; onClose: () => void }) {
  const [choice, setChoice] = useState(templates[0]?.id ?? "blank");
  return (
    <Modal title={folder ? `New course in ${folder.name}` : "New course"} onClose={onClose} width={640}>
      <form id="new-course" action={createCourseAction} className="space-y-5">
        {folder && <input type="hidden" name="folderId" value={folder.id} />}
        <div>
          <label className="mb-1.5 block text-[13px] font-semibold text-ink-2" htmlFor="title">
            Title
          </label>
          <input className="field" id="title" name="title" placeholder="Untitled course" autoComplete="off" />
        </div>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-semibold text-ink-2">Start from</legend>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {templates.map((t) => {
              const Icon = ICON[t.id] ?? FilePlus2;
              const on = choice === t.id;
              return (
                <label
                  key={t.id}
                  className={`relative flex cursor-pointer flex-col gap-2.5 rounded-xl border p-3.5 transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-accent/20 ${on ? "border-accent bg-accent/[0.04] ring-1 ring-accent" : "border-line hover:border-ink-3/40 hover:bg-black/[0.015]"}`}
                >
                  <input type="radio" name="template" value={t.id} checked={on} onChange={() => setChoice(t.id)} className="sr-only" />
                  <span className={`grid size-9 place-items-center rounded-lg ${on ? "bg-accent text-accent-ink" : "bg-canvas text-ink-2"}`} aria-hidden>
                    <Icon size={18} />
                  </span>
                  <span>
                    <span className="block text-[13.5px] font-semibold text-ink">{t.label}</span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-3">{t.description}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="-mx-5 -mb-4 flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          <button type="button" className="btn-ghost h-9" onClick={onClose}>
            Cancel
          </button>
          <CreateButton />
        </div>
      </form>
    </Modal>
  );
}

function CreateButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn-primary h-9 px-4 text-[13.5px]" disabled={pending}>
      {pending ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Plus size={15} aria-hidden />} Create course
    </button>
  );
}
