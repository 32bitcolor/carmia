"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Put text on the clipboard. The Clipboard API exists only on HTTPS (and localhost), and self-hosted servers often
 * run on plain HTTP on a private network, so fall back to a selected, off-screen textarea and execCommand("copy").
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the fallback
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0";
  const focused = document.activeElement as HTMLElement | null;
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  focused?.focus();
  return ok;
}

/** Copy a value to the clipboard; says "Copied" for a moment. `label` names what's copied, for screen readers. */
export function CopyButton({ text, label, className = "" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState<"copied" | "failed" | false>(false);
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
      onClick={() => void copyText(text).then((ok) => setDone(ok ? "copied" : "failed"))}
    >
      {done === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {done === "copied" ? "Copied" : done === "failed" ? "Select and copy it" : "Copy"}
    </button>
  );
}
