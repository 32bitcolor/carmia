import { useT } from "@courseforge/blocks";
import type { Course } from "@courseforge/schema";
import { Search as SearchIcon, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

/** Everything a learner can read in a block, as plain text (ids, urls and settings left out). */
function blockText(v: unknown, out: string[] = [], key = ""): string[] {
  if (typeof v === "string") {
    if (/^(id|src|href|url|variant|type|lang|kind|style|correct|next|target|icon|color|colors|characterId|emotion|layout|alt|credit)$/i.test(key)) return out;
    if (/^(https?:|data:|media:|#|\/)/.test(v)) return out;
    const text = v.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    if (text.trim()) out.push(text);
  } else if (Array.isArray(v)) v.forEach((x) => blockText(x, out, key));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) blockText(x, out, k);
  return out;
}

interface Entry {
  lessonId: string;
  lessonTitle: string;
  blockId?: string;
  text: string;
}

/**
 * Course search (navigation.search): a dialog that finds text in every
 * lesson and jumps to the block it's in. Loaded only when opened.
 */
export function SearchDialog({ course, locked, onGo, onClose }: { course: Course; locked: (lessonId: string) => boolean; onGo: (lessonId: string, blockId?: string) => void; onClose: () => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const index = useMemo<Entry[]>(
    () =>
      course.lessons.flatMap((l) => [
        { lessonId: l.id, lessonTitle: l.title, text: [l.title, ...blockText(l.description ?? "")].join(" ") },
        ...l.blocks.map((b) => ({ lessonId: l.id, lessonTitle: l.title, blockId: b.id, text: blockText(b.content).join(" ").replace(/\s+/g, " ") })),
      ]),
    [course],
  );
  const needle = q.trim().toLocaleLowerCase();
  const results = useMemo(() => (needle.length < 2 ? [] : index.filter((e) => !locked(e.lessonId) && e.text.toLocaleLowerCase().includes(needle)).slice(0, 50)), [index, needle, locked]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && box.current) {
        const f = [...box.current.querySelectorAll<HTMLElement>("input, button")];
        const [a, z] = [f[0], f[f.length - 1]];
        if (e.shiftKey && document.activeElement === a) (e.preventDefault(), z?.focus());
        else if (!e.shiftKey && document.activeElement === z) (e.preventDefault(), a?.focus());
      }
    };
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [onClose]);

  const snippet = (text: string) => {
    const i = text.toLocaleLowerCase().indexOf(needle);
    const start = Math.max(0, i - 60);
    const pre = (start > 0 ? "…" : "") + text.slice(start, i);
    const hit = text.slice(i, i + needle.length);
    const post = text.slice(i + needle.length, i + needle.length + 90) + (i + needle.length + 90 < text.length ? "…" : "");
    return (
      <>
        {pre}
        <mark>{hit}</mark>
        {post}
      </>
    );
  };

  return (
    <div className="cf-search" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cf-search__box" ref={box} role="dialog" aria-modal="true" aria-label={t("searchCourse")} data-surface="raised">
        <div className="cf-search__bar">
          <SearchIcon size="1.1em" aria-hidden />
          <input ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchPlaceholder")} aria-label={t("searchPlaceholder")} aria-describedby="cf-search-count" />
          <button className="cf-iconbtn" onClick={onClose} aria-label={t("closeSearch")}>
            <X size="1.1em" />
          </button>
        </div>
        <p id="cf-search-count" className="cf-search__count" role="status">
          {needle.length >= 2 ? t("searchResults", { n: results.length }) : ""}
        </p>
        {results.length > 0 && (
          <ul className="cf-search__results">
            {results.map((r, i) => (
              <li key={`${r.lessonId}-${r.blockId ?? ""}-${i}`}>
                <button onClick={() => onGo(r.lessonId, r.blockId)}>
                  <span className="cf-search__lesson">{r.lessonTitle}</span>
                  <span className="cf-search__text">{snippet(r.text)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
