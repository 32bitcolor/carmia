"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

interface HelpIndexEntry {
  slug: string;
  title: string;
  summary: string;
  section: string;
  headings: { id: string; text: string }[];
  text: string;
}

let loading: Promise<HelpIndexEntry[]> | null = null;
/** The articles' words, once per visit. A failed try is tried again. */
const loadIndex = () => (loading ??= fetch("/help/search-index").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).catch((e) => ((loading = null), Promise.reject(e))));

/** The words found, marked. */
function Marked({ text, words }: { text: string; words: string[] }) {
  const parts = text.split(new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "ig"));
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i} className="rounded-[3px] bg-amber-100 text-inherit">{p}</mark> : p))}</>;
}

/** Instant search over every article's title, headings and text. "/" goes to it; arrow keys walk the results. */
export function HelpSearch({ large = false }: { large?: boolean }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState<HelpIndexEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const load = () => {
    if (!index) loadIndex().then((x) => (setIndex(x), setFailed(false)), () => setFailed(true));
  };
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    addEventListener("keydown", key);
    addEventListener("pointerdown", away);
    return () => (removeEventListener("keydown", key), removeEventListener("pointerdown", away));
  }, []);
  const words = useMemo(() => q.toLowerCase().split(/\s+/).filter((w) => w.length > 1), [q]);
  const results = useMemo(() => {
    if (!words.length || !index) return [];
    return index
      .map((a) => {
        const title = a.title.toLowerCase();
        const text = a.text.toLowerCase();
        if (!words.every((w) => title.includes(w) || text.includes(w) || a.summary.toLowerCase().includes(w))) return null;
        // The words together, as typed, count for more than the same words apart.
        const phrase = words.join(" ");
        const heading = a.headings.find((h) => h.text.toLowerCase().includes(phrase)) ?? a.headings.find((h) => words.every((w) => h.text.toLowerCase().includes(w))) ?? (words.length === 1 ? undefined : a.headings.find((h) => words.some((w) => w.length > 3 && h.text.toLowerCase().includes(w))));
        const together = text.split(phrase).length - 1;
        const at = together ? text.indexOf(phrase) : text.indexOf(words[0]!);
        const snippet = at >= 0 ? `${at > 40 ? "…" : ""}${a.text.slice(Math.max(0, at - 40), at + 120).trim()}…` : a.summary;
        const summary = a.summary.toLowerCase();
        // Named in the title, then the description, then a section; then how much the article says about it.
        const says = (w: string) => Math.log2(text.split(w).length);
        const named = heading && words.every((w) => heading.text.toLowerCase().includes(w));
        const score = words.reduce((s, w) => s + (title.includes(w) ? 6 : 0) + (summary.includes(w) ? 3 : 0) + says(w) / words.length, 0) + (named ? 3 : 0) + (words.length > 1 ? 2 * Math.log2(together + 1) + (title.includes(phrase) ? 6 : 0) + (summary.includes(phrase) ? 4 : 0) : 0);
        return { a, heading, snippet, score };
      })
      .filter((r): r is NonNullable<typeof r> => !!r)
      .sort((x, y) => y.score - x.score)
      .slice(0, 8);
  }, [words, index]);
  const href = (r: (typeof results)[number]) => `/help/${r.a.slug}${r.heading ? `#${r.heading.id}` : ""}`;
  const onKey = (e: KeyboardEvent) => {
    const links = [...(root.current?.querySelectorAll<HTMLElement>("#help-results a") ?? [])];
    const i = links.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape" && open) (e.preventDefault(), input.current?.focus(), setOpen(false));
    else if (e.key === "ArrowDown" && links.length) (e.preventDefault(), links[Math.min(i + 1, links.length - 1)]!.focus());
    else if (e.key === "ArrowUp" && i >= 0) (e.preventDefault(), i ? links[i - 1]!.focus() : input.current?.focus());
    else if (e.key === "Enter" && i < 0 && results[0]) (e.preventDefault(), setOpen(false), router.push(href(results[0])));
  };
  const shown = open && words.length > 0;
  return (
    <div ref={root} role="search" className="relative text-left" onKeyDown={onKey} onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <label className={`flex items-center gap-2.5 border border-control bg-white focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15 ${large ? "h-14 rounded-2xl px-5 shadow-[0_12px_32px_-16px_rgb(0_0_0/0.3)]" : "h-10 rounded-lg px-3"}`}>
        <Search size={large ? 20 : 16} className="shrink-0 text-ink-3" aria-hidden />
        <span className="sr-only">Search help</span>
        <input ref={input} value={q} onFocus={() => (load(), setOpen(true))} onChange={(e) => (load(), setQ(e.target.value), setOpen(true))} placeholder={large ? "Search help: “SCORM”, “alt text”, “reset password”…" : "Search help"} autoComplete="off" className={`h-full min-w-0 flex-1 bg-transparent outline-none ${large ? "text-[16px]" : "text-[14px]"}`} />
        <kbd aria-hidden className="hidden rounded-md border border-line bg-canvas px-1.5 text-[12px] text-ink-3 sm:block">
          /
        </kbd>
      </label>
      {shown && (
        <div id="help-results" role="region" aria-label="Search results" className={`absolute right-0 z-20 max-h-[60vh] overflow-y-auto rounded-xl border border-line bg-white p-1.5 shadow-xl ${large ? "top-16 left-0" : "top-12 left-0 sm:left-auto sm:w-[440px]"}`}>
          <p role="status" className={results.length ? "sr-only" : "px-3 py-4 text-sm text-ink-2"}>
            {failed ? "Search isn’t available right now. Try again in a moment." : !index ? "Searching…" : results.length ? `${results.length} article${results.length === 1 ? "" : "s"} found` : `No articles match “${q.trim()}”. Try fewer or simpler words.`}
          </p>
          {results.length > 0 && (
            <ul>
              {results.map((r) => (
                <li key={r.a.slug}>
                  <Link href={href(r)} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 outline-none hover:bg-accent/[0.07] focus:bg-accent/[0.07] focus:ring-2 focus:ring-accent">
                    <span className="block text-[14px] font-semibold">
                      <Marked text={r.a.title} words={words} />
                      {r.heading && <span className="font-normal text-ink-2"> › {r.heading.text}</span>}
                    </span>
                    <span className="block text-[12px] text-ink-3">{r.a.section}</span>
                    <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-ink-2">
                      <Marked text={r.snippet} words={words} />
                    </span>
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
