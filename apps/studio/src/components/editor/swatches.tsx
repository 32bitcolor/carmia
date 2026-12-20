"use client";

import { createContext, useContext } from "react";

/**
 * Brand colors offered in every color picker (Rise's brand "additional colors"): the course's swatches,
 * which applying a brand kit fills from its palette. Provided by the course editor.
 */
export const SwatchesContext = createContext<string[]>([]);
export const useSwatches = () => useContext(SwatchesContext);

/** One-click brand colors under a color field. */
export function SwatchRow({ value, label, onPick }: { value?: string; label: string; onPick: (hex: string) => void }) {
  const swatches = useSwatches();
  if (!swatches.length) return null;
  return (
    <div role="group" aria-label={`Brand colors for ${label.toLowerCase()}`} className="mt-1.5 flex flex-wrap gap-1">
      {swatches.map((hex) => {
        const on = value?.toLowerCase() === hex;
        return (
          <button
            key={hex}
            type="button"
            aria-label={`Use brand color ${hex}`}
            aria-pressed={on}
            title={hex}
            onClick={() => onPick(hex)}
            className={`size-6 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)] transition hover:scale-110 ${on ? "ring-2 ring-accent ring-offset-1" : ""}`}
            style={{ background: hex }}
          />
        );
      })}
    </div>
  );
}
