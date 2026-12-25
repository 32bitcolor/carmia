"use client";

import { linkOpens, type LinkOpens } from "@carmia/blocks";
import { AppWindow, SquareArrowRight, SquarePlus } from "lucide-react";
import { useId } from "react";

const CHOICES = [
  { id: "tab", label: "New tab", icon: SquarePlus, about: "The course stays open in its own tab." },
  { id: "window", label: "New window", icon: AppWindow, about: "A smaller window over the course. Phones open a tab instead." },
  { id: "same", label: "Same tab", icon: SquareArrowRight, about: "Learners leave the course, and Back returns to it. In the preview it opens a new tab, so you keep your place." },
] satisfies { id: LinkOpens; label: string; icon: typeof AppWindow; about: string }[];

/** Where a website opens: the same choice for links in text, buttons, pictures and cards. */
export function OpensIn({ value, onChange }: { value: string | null | undefined; onChange: (v: LinkOpens) => void }) {
  const id = useId();
  const opens = linkOpens(value);
  return (
    <fieldset>
      <legend className="mb-1 text-[12px] font-semibold text-ink-2">Opens in</legend>
      <div className="grid grid-cols-[1fr_auto_1fr] gap-0.5 rounded-lg bg-canvas p-0.5">
        {CHOICES.map((o) => (
          <label key={o.id} className="relative flex h-8 cursor-pointer items-center justify-center gap-1.5 px-1.5 whitespace-nowrap rounded-md text-[12px] font-semibold text-ink-2 hover:text-ink has-[:checked]:bg-white has-[:checked]:text-ink has-[:checked]:shadow-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent">
            <input type="radio" name={id} className="sr-only" checked={opens === o.id} aria-describedby={`${id}-about`} onChange={() => onChange(o.id)} />
            <o.icon size={13} aria-hidden /> {o.label}
          </label>
        ))}
      </div>
      <p id={`${id}-about`} className="mt-1.5 text-[11.5px] leading-snug text-ink-3">
        {CHOICES.find((o) => o.id === opens)!.about}
      </p>
    </fieldset>
  );
}
