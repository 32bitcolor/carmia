"use client";

import { AlertTriangle, Info } from "lucide-react";
import { WARNING_LABEL, type ImportWarning, type ImportWarningKind } from "@/lib/import-warnings";

const ORDER: ImportWarningKind[] = ["unsupported", "missing-media", "changed", "duplicate", "check"];

export const FORMAT: Record<string, string> = { markdown: "Markdown", html: "HTML", docx: "Word", pptx: "PowerPoint", pdf: "PDF", rise: "Rise 360" };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** "From Word: 2 lessons, 4 blocks, 1 picture." */
export function resultLine(j: { format: string | null; lessons: number; blocks: number; images: number }) {
  return `From ${FORMAT[j.format ?? ""] ?? j.format ?? "the file"}: ${plural(j.lessons, "lesson")}, ${plural(j.blocks, "block")}${j.images ? `, ${plural(j.images, "picture")}` : ""}.`;
}

/** Everything the converter left out, approximated or wants checked, grouped by kind. */
export function WarningList({ warnings, idBase, compact = false }: { warnings: ImportWarning[]; idBase: string; compact?: boolean }) {
  if (!warnings.length) return null;
  const groups = ORDER.map((k) => [k, warnings.filter((w) => w.kind === k)] as const).filter(([, ws]) => ws.length);
  return (
    <div className={compact ? "space-y-2.5" : "space-y-3.5"}>
      {groups.map(([kind, ws]) => {
        const warn = ws[0]!.level === "warning";
        const Icon = warn ? AlertTriangle : Info;
        return (
          <section key={kind} aria-labelledby={`${idBase}-${kind}`}>
            <h4 id={`${idBase}-${kind}`} className={`mb-1 flex items-center gap-1.5 font-semibold ${compact ? "text-[12.5px]" : "text-[13px]"} ${warn ? "text-amber-900" : "text-ink-2"}`}>
              <Icon size={compact ? 13 : 14} aria-hidden className={warn ? "text-amber-700" : "text-ink-3"} />
              {WARNING_LABEL[kind]}
            </h4>
            <ul className={`list-disc space-y-1 ps-5 text-ink-2 ${compact ? "text-[12.5px] leading-snug" : "text-[13px]"}`}>
              {ws.map((w, i) => (
                <li key={i}>{w.text}</li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
