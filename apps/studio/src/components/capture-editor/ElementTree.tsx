"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Box, Type, EyeOff } from "lucide-react";
import { OP_ATTRS } from "@carmia/capture";
import { cfAncestors, cfChildren, cfId, isTextOnly, tagOf } from "./dom";

interface Row {
  el: HTMLElement;
  id: string;
  depth: number;
  hasKids: boolean;
  open: boolean;
  /** Loose text inside a mixed element, shown under it. */
  texts: string[];
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * "Show elements": the capture's element tree, collapsible, synced both ways with the selection.
 * Keyboard (WAI-ARIA tree): Up/Down move, Right opens or goes to the first child, Left closes or goes
 * to the parent, Home/End. Moving selects, so the canvas follows.
 */
export function ElementTree({ doc, rev, selected, onSelect, onHover }: { doc: Document; rev: number; selected: HTMLElement | null; onSelect: (el: HTMLElement) => void; onHover: (el: HTMLElement | null) => void }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const list = useRef<HTMLUListElement>(null);
  const root = useMemo(() => {
    const b = doc.body;
    return (b?.hasAttribute("data-cf") ? b : doc.documentElement) as HTMLElement;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, rev]);

  // Selecting opens every ancestor so the selection is always in view.
  useEffect(() => {
    if (!selected) return;
    const ids = cfAncestors(selected).slice(0, -1).map((e) => cfId(e)!);
    setOpen((o) => (ids.every((i) => o.has(i)) ? o : new Set([...o, ...ids])));
  }, [selected]);

  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (el: HTMLElement, depth: number) => {
      const id = cfId(el)!;
      const kids = isTextOnly(el) ? [] : cfChildren(el);
      const isOpen = open.has(id) || depth === 0;
      const texts = kids.length
        ? Array.from(el.childNodes)
            .filter((n) => n.nodeType === 3 && n.textContent!.trim())
            .map((n) => squash(n.textContent!))
        : [];
      out.push({ el, id, depth, hasKids: kids.length > 0 || texts.length > 0, open: isOpen, texts });
      if (isOpen) for (const k of kids) walk(k, depth + 1);
      if (out.length > 3000) return;
    };
    if (root) walk(root, 0);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, open, rev]);

  const selId = cfId(selected);
  // Keep the selected row in view.
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selId, rows]);

  const toggle = (id: string, to?: boolean) =>
    setOpen((o) => {
      const n = new Set(o);
      if (to ?? !n.has(id)) n.add(id);
      else n.delete(id);
      return n;
    });

  const focusRow = (id: string) => requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)?.focus());

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const r = rows[i]!;
    let to: Row | undefined;
    if (e.key === "ArrowDown") to = rows[i + 1];
    else if (e.key === "ArrowUp") to = rows[i - 1];
    else if (e.key === "Home") to = rows[0];
    else if (e.key === "End") to = rows[rows.length - 1];
    else if (e.key === "ArrowRight") {
      if (r.hasKids && !r.open) toggle(r.id, true);
      else to = rows[i + 1]?.depth === r.depth + 1 ? rows[i + 1] : undefined;
    } else if (e.key === "ArrowLeft") {
      if (r.hasKids && r.open && r.depth > 0) toggle(r.id, false);
      else for (let j = i - 1; j >= 0; j--) if (rows[j]!.depth < r.depth) { to = rows[j]; break; }
    } else if (e.key === "Enter" || e.key === " ") onSelect(r.el);
    else return;
    e.preventDefault();
    e.stopPropagation();
    if (to) {
      onSelect(to.el);
      focusRow(to.id);
    }
  };

  const tabId = selId && rows.some((r) => r.id === selId) ? selId : rows[0]?.id;

  return (
    <ul ref={list} role="tree" aria-label="Elements" className="min-h-0 flex-1 overflow-auto py-1 font-mono text-[12px]" onMouseLeave={() => onHover(null)}>
      {rows.map((r, i) => {
        const textOnly = !r.hasKids && isTextOnly(r.el);
        const hidden = r.el.hasAttribute(OP_ATTRS.hidden);
        const sel = r.id === selId;
        return (
          <li key={r.id} role="none">
            <div
              role="treeitem"
              data-row={r.id}
              aria-level={r.depth + 1}
              aria-selected={sel}
              aria-expanded={r.hasKids ? r.open : undefined}
              tabIndex={r.id === tabId ? 0 : -1}
              onClick={() => onSelect(r.el)}
              onMouseEnter={() => onHover(r.el)}
              onKeyDown={(e) => onKey(e, i)}
              className={`group flex h-7 cursor-default items-center gap-1 pr-3 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50 ${sel ? "bg-[#2f6fed]/12 text-ink" : "text-ink-2 hover:bg-black/[0.04]"} ${hidden ? "opacity-55" : ""}`}
              style={{ paddingLeft: 8 + r.depth * 14 }}
            >
              {r.hasKids ? (
                <button type="button" tabIndex={-1} aria-hidden="true" className="grid size-4 place-items-center rounded text-ink-3 hover:bg-black/10" onClick={(e) => (e.stopPropagation(), toggle(r.id))}>
                  <ChevronRight size={12} className={`transition-transform motion-reduce:transition-none ${r.open ? "rotate-90" : ""}`} />
                </button>
              ) : (
                <span className="size-4" />
              )}
              {textOnly ? <Type size={12} className="shrink-0 text-ink-3" aria-hidden="true" /> : <Box size={12} className="shrink-0 text-ink-3" aria-hidden="true" />}
              <span className={sel ? "font-semibold text-[#1d4fd0]" : "text-[#7a3db8]"}>{tagOf(r.el)}</span>
              {textOnly && <span className="truncate font-sans text-[12.5px] text-ink-2">{squash(r.el.textContent ?? "")}</span>}
              {hidden && (
                <span className="ml-1 inline-flex items-center gap-1 font-sans text-[11px] text-ink-3">
                  <EyeOff size={11} aria-hidden="true" /> hidden
                </span>
              )}
            </div>
            {r.open &&
              r.texts.map((t, k) => (
                <div key={k} aria-hidden="true" className="flex h-6 items-center gap-1 truncate font-sans text-[12px] text-ink-3" style={{ paddingLeft: 8 + (r.depth + 1) * 14 + 20 }}>
                  <Type size={11} /> “{t.length > 80 ? `${t.slice(0, 80)}…` : t}”
                </div>
              ))}
          </li>
        );
      })}
    </ul>
  );
}
