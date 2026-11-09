"use client";

import { ArrowUpRight, LayoutGrid } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type Card = { key: string; title: string; url: string; project: string | null; board: string };

/** "Tavoro: SAE-3": the card(s) this course belongs to in Tavoro (docs/TAVORO.md). Hidden when there are none. */
export function TavoroLinks({ courseId }: { courseId: string }) {
  const [cards, setCards] = useState<Card[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/courses/${courseId}/tavoro`)
      .then((r) => (r.ok ? r.json() : { cards: [] }))
      .then((j: { cards: Card[] }) => live && setCards(j.cards ?? []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [courseId]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  if (!cards.length) return null;
  const first = cards[0]!;
  const label = (c: Card) => `${c.key}${c.project ? ` · ${c.project}` : ""}`;
  if (cards.length === 1) {
    return (
      <a href={first.url} className="btn-ghost h-8 shrink-0 gap-1.5 px-2 text-[13px] max-md:hidden" title={`Open ${first.key} “${first.title}” in Tavoro`}>
        <LayoutGrid size={15} aria-hidden /> <span className="max-xl:hidden">Tavoro</span> <span className="font-mono text-[12px] text-ink-2">{first.key}</span>
        <ArrowUpRight size={13} aria-hidden className="opacity-60" />
      </a>
    );
  }
  return (
    <div ref={box} className="relative shrink-0 max-md:hidden">
      <button className="btn-ghost h-8 gap-1.5 px-2 text-[13px]" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} title="Linked Tavoro cards">
        <LayoutGrid size={15} aria-hidden /> <span className="max-xl:hidden">Tavoro</span> <span className="text-[12px] text-ink-2">{cards.length} cards</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-1 w-72 rounded-lg border border-line bg-white p-1 shadow-lg">
          {cards.map((c) => (
            <a key={c.url} role="menuitem" href={c.url} className="block rounded-md px-3 py-2 text-sm hover:bg-black/[0.04]">
              <span className="block truncate font-medium">{c.title}</span>
              <span className="block truncate text-[12px] text-ink-3">{label(c)}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
