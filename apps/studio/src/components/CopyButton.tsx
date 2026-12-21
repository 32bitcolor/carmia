"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

/** Copy a value to the clipboard; says "Copied" for a moment. `label` names what's copied, for screen readers. */
export function CopyButton({ text, label, className = "" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 2000);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button
      type="button"
      className={`btn-ghost h-8 shrink-0 border border-line bg-white px-2.5 text-[12.5px] ${className}`}
      aria-label={label ? `Copy ${label}` : undefined}
      onClick={() => void navigator.clipboard.writeText(text).then(() => setDone(true))}
    >
      {done ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {done ? "Copied" : "Copy"}
    </button>
  );
}
