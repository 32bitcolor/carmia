"use client";

import { LayoutGrid, List, Loader2, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

/**
 * Search, filters, sort and grid/list view for the course library. Everything
 * lives in the URL (?q=&owner=&status=&sort=&view=), so a filtered view can be
 * bookmarked, shared and survives a reload; the server does the filtering.
 */
export function CourseFilters({ members }: { members: { id: string; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // A search still waiting to run goes with it: on its own, a moment later, it would put the old filters back.
  const set = (change: Record<string, string | null>) => {
    clearTimeout(timer.current);
    const patch = { q: q.trim() || null, ...change };
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const qs = next.toString();
    start(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  // Typing searches after a short pause.
  useEffect(() => {
    if (q === (params.get("q") ?? "")) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => set({}), 250);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const view = params.get("view") === "list" ? "list" : "grid";
  const select = "h-9 rounded-lg border border-control bg-white px-2.5 text-[13px] text-ink-2 outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15";
  const filtered = !!(params.get("q") || params.get("owner") || params.get("status") || params.get("type"));

  return (
    <div className="flex flex-wrap items-center gap-2" role="search">
      <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              set({});
            }
          }}
          placeholder="Search courses"
          aria-label="Search courses by title, description or lesson"
          className="h-9 w-full rounded-lg border border-control bg-white pl-9 pr-8 text-[13.5px] outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15"
        />
        {pending && <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-ink-3" aria-label="Searching" />}
      </div>
      <select aria-label="Owner" className={select} value={params.get("owner") ?? ""} onChange={(e) => set({ owner: e.target.value || null })}>
        <option value="">Owned by anyone</option>
        <option value="me">Owned by me</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
      <select aria-label="Status" className={select} value={params.get("status") ?? ""} onChange={(e) => set({ status: e.target.value || null })}>
        <option value="">Any status</option>
        <option value="draft">Draft</option>
        <option value="review">In review</option>
        <option value="live">Live in an LMS</option>
        <option value="translation">Translations</option>
      </select>
      <select aria-label="Type" className={select} value={params.get("type") ?? ""} onChange={(e) => set({ type: e.target.value || null })}>
        <option value="">All content</option>
        <option value="course">Courses</option>
        <option value="microlearning">Microlearning</option>
        <option value="deck">Training Decks</option>
      </select>
      <select aria-label="Sort by" className={select} value={params.get("sort") ?? "updated"} onChange={(e) => set({ sort: e.target.value === "updated" ? null : e.target.value })}>
        <option value="updated">Recently updated</option>
        <option value="created">Recently created</option>
        <option value="title">Title A–Z</option>
        <option value="title-desc">Title Z–A</option>
      </select>
      {filtered && (
        <button
          type="button"
          className="btn-ghost h-9 px-2.5 text-[13px]"
          onClick={() => {
            setQ("");
            set({ q: null, owner: null, status: null, type: null });
          }}
        >
          <X size={14} /> Clear
        </button>
      )}
      <div className="ml-auto flex rounded-lg border border-line bg-white p-0.5" role="group" aria-label="View">
        {(["grid", "list"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            aria-label={v === "grid" ? "Grid view" : "List view"}
            title={v === "grid" ? "Grid view" : "List view"}
            onClick={() => set({ view: v === "grid" ? null : "list" })}
            className={`grid size-8 place-items-center rounded-md transition ${view === v ? "bg-black/[0.07] text-ink" : "text-ink-3 hover:text-ink"}`}
          >
            {v === "grid" ? <LayoutGrid size={15} /> : <List size={15} />}
          </button>
        ))}
      </div>
    </div>
  );
}
