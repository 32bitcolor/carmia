"use client";

import { Thumb } from "./thumbs";

import type { LayoutOption } from "./layout-types";
export type { LayoutOption };

/** The block's layouts as pictures: what each looks like matters more than its name. */
export function LayoutPicker({ type, value, options, onChange }: { type: string; value: string; options: LayoutOption[]; onChange: (id: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Layout" className="grid grid-cols-2 gap-2">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.id)}
            className={`group rounded-xl border p-1.5 text-left transition ${on ? "border-accent ring-2 ring-accent/25" : "border-line hover:border-ink-3"}`}
          >
            <Thumb type={type} variant={o.id} className={on ? "" : "opacity-90"} />
            <span className="block px-1 pt-1.5 text-[12.5px] font-semibold text-ink">{o.label}</span>
            <span className="block px-1 pb-0.5 text-[11px] leading-snug text-ink-3">{o.hint}</span>
          </button>
        );
      })}
    </div>
  );
}
