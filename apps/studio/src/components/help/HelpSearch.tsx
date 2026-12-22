"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

export interface HelpIndexEntry {
  slug: string;
  title: string;
  summary: string;
  section: string;
  headings: { id: string; text: string }[];
  text: string;
}

/** Instant search over every article's title, headings and text. */
export function HelpSearch({ index, autoFocus }: { index: HelpIndexEntry[]; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    if (!words.length) return [];
    return index
      .map((a) => {
        const title = a.title.toLowerCase();
        const text = a.text.toLowerCase();
        if (!words.every((w) => title.includes(w) || text.includes(w) || a.summary.toLowerCase().includes(w))) return null;
        const heading = a.headings.find((h) => words.some((w) => h.text.toLowerCase().includes(w)));
        const at = text.indexOf(words[0]!);
        const snippet = at >= 0 ? `${at > 40 ? "…" : ""}${a.text.slice(Math.max(0, at - 40), at + 120).trim()}…` : a.summary;
        const score = words.reduce((s, w) => s + (title.includes(w) ? 5 : 0) + (heading ? 2 : 0) + (text.split(w).length - 1 > 3 ? 1 : 0), 0);
        return { a, heading, snippet, score };
      })
      .filter((r): r is NonNullable<typeof r> => !!r)
      .sort((x, y) => y.score - x.score)
      .slice(0, 8);
  }, [q, index]);
  return (
    <div className="relative">
      <label className="flex h-12 items-center gap-2.5 rounded-xl border border-control bg-white px-4 shadow-sm focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
        <Search size={18} className="text-ink-3" />
        <span className="sr-only">Search help</span>
        <input autoFocus={autoFocus} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search help: “SCORM”, “alt text”, “reset password”…" className="h-full flex-1 bg-transparent text-[15px] outline-none" aria-controls={q.trim().length > 1 ? "help-results" : undefined} />
      </label>
      {q.trim().length > 1 && (
        <div id="help-results" role="region" aria-live="polite" aria-label="Search results" className="absolute inset-x-0 top-14 z-20 max-h-[60vh] overflow-y-auto rounded-xl border border-line bg-white p-1.5 shadow-lg">
          {results.length === 0 ? (
            <p className="px-3 py-4 text-sm text-ink-3">No articles match “{q}”.</p>
          ) : (
            <ul>
              {results.map(({ a, heading, snippet }) => (
                <li key={a.slug}>
                  <Link href={`/help/${a.slug}${heading ? `#${heading.id}` : ""}`} className="block rounded-lg px-3 py-2 hover:bg-accent/[0.06]">
                    <span className="block text-sm font-semibold">
                      {a.title}
                      {heading && <span className="font-normal text-ink-2"> › {heading.text}</span>}
                    </span>
                    <span className="block text-[12px] text-ink-3">{a.section}</span>
                    <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-ink-2">{snippet}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
