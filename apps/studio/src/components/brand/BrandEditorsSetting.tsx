"use client";

import { useState } from "react";
import { setBrandEditorsAction } from "@/app/brand/fonts/actions";

/** Owners choose who can create, edit and delete brand kits and fonts (Rise's "Manage brands"). */
export function BrandEditorsSetting({ initial }: { initial: "everyone" | "owners" }) {
  const [who, setWho] = useState(initial);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  return (
    <section className="card space-y-2 p-4" aria-labelledby="brand-editors">
      <h2 id="brand-editors" className="text-[15px] font-bold">
        Who can manage brands
      </h2>
      <p className="text-[13px] text-ink-2">Who can create, edit and delete brand kits and fonts. Everyone can still apply a kit to their courses.</p>
      <div role="radiogroup" aria-labelledby="brand-editors" className="flex flex-wrap gap-4 text-[13px]">
        {(
          [
            ["everyone", "Owners and editors"],
            ["owners", "Owners only"],
          ] as const
        ).map(([id, label]) => (
          <label key={id} className="flex items-center gap-2">
            <input
              type="radio"
              name="brand-editors"
              className="accent-[var(--color-accent)]"
              checked={who === id}
              onChange={async () => {
                setWho(id);
                const r = await setBrandEditorsAction(id);
                setNote(r.ok ? { text: id === "owners" ? "Only owners can manage brands now." : "Owners and editors can manage brands." } : { text: r.error, error: true });
              }}
            />
            {label}
          </label>
        ))}
      </div>
      {note && (
        <p role={note.error ? "alert" : "status"} className={`text-[12.5px] ${note.error ? "text-red-700" : "text-ink-3"}`}>
          {note.text}
        </p>
      )}
    </section>
  );
}
