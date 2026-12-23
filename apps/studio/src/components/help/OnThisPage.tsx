"use client";

import { useEffect, useState } from "react";

/** An article's sections, marking the one being read. */
export function OnThisPage({ toc }: { toc: { id: string; text: string }[] }) {
  const [now, setNow] = useState(toc[0]?.id);
  useEffect(() => {
    const read = () => {
      const past = toc.filter((h) => (document.getElementById(h.id)?.getBoundingClientRect().top ?? Infinity) < 140);
      const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      setNow((end ? toc.at(-1) : (past.at(-1) ?? toc[0]))?.id);
    };
    read();
    addEventListener("scroll", read, { passive: true });
    return () => removeEventListener("scroll", read);
  }, [toc]);
  return (
    <ul className="border-l border-line text-[13px]">
      {toc.map((h) => (
        <li key={h.id}>
          <a href={`#${h.id}`} aria-current={now === h.id ? "location" : undefined} className={`-ml-px block min-h-6 border-l-2 py-1.5 pl-3.5 leading-snug ${now === h.id ? "border-accent font-semibold text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}>
            {h.text}
          </a>
        </li>
      ))}
    </ul>
  );
}
