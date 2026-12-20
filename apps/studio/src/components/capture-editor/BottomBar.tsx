"use client";

import { useEffect, useRef } from "react";
import { Box, ChevronDown, ChevronRight, ChevronUp, ListTree, Search, Type } from "lucide-react";
import { cfAncestors, cfChildren, cfId, cfParent, isTextOnly, shortLabel } from "./dom";
import { Kbd } from "./ui";

/**
 * The bar under the canvas. Nothing selected: Find and replace. Something selected: the breadcrumb of every
 * ancestor (each one selects it), parent and child, and Show elements either way.
 */
export function BottomBar({ selected, onSelect, onHover, onFind, treeOpen, onToggleTree, mod }: { selected: HTMLElement | null; onSelect: (el: HTMLElement) => void; onHover: (el: HTMLElement | null) => void; onFind: () => void; treeOpen: boolean; onToggleTree: () => void; mod: string }) {
  const crumbs = selected ? cfAncestors(selected) : [];
  const scroller = useRef<HTMLOListElement>(null);
  // The selection is at the end: keep it in view.
  useEffect(() => {
    const s = scroller.current;
    if (s) s.scrollLeft = s.scrollWidth;
  }, [selected]);
  const parent = selected && cfParent(selected);
  const child = selected && !isTextOnly(selected) ? cfChildren(selected)[0] : undefined;

  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-t border-line bg-white px-3 text-[13px]">
      {selected ? (
        <>
          <nav aria-label="Selected element and its ancestors" className="min-w-0 flex-1">
            <ol ref={scroller} className="flex items-center overflow-x-auto [scrollbar-width:none]">
              {crumbs.map((el, i) => {
                const last = i === crumbs.length - 1;
                const text = isTextOnly(el);
                return (
                  <li key={cfId(el)} className="flex shrink-0 items-center">
                    {i > 0 && <ChevronRight size={12} className="mx-0.5 text-ink-3/60" aria-hidden="true" />}
                    <button
                      type="button"
                      aria-current={last ? "true" : undefined}
                      onClick={() => onSelect(el)}
                      onMouseEnter={() => onHover(el)}
                      onMouseLeave={() => onHover(null)}
                      className={`flex h-7 max-w-[180px] items-center gap-1 rounded-md px-1.5 font-mono text-[12px] ${last ? "bg-[#2f6fed]/10 font-semibold text-[#1d4fd0]" : "text-ink-2 hover:bg-black/[0.05]"}`}
                    >
                      {text ? <Type size={12} aria-hidden="true" className="shrink-0" /> : <Box size={12} aria-hidden="true" className="shrink-0" />}
                      <span className={`truncate ${text ? "font-sans" : ""}`}>{shortLabel(el)}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
          <div className="flex shrink-0 items-center border-l border-line pl-2">
            <button type="button" className="btn-ghost h-8 px-2" aria-label="Select parent" title="Select parent (↑)" disabled={!parent} onClick={() => parent && onSelect(parent)}>
              <ChevronUp size={16} />
            </button>
            <button type="button" className="btn-ghost h-8 px-2" aria-label="Select first child" title="Select first child (↓)" disabled={!child} onClick={() => child && onSelect(child)}>
              <ChevronDown size={16} />
            </button>
          </div>
        </>
      ) : (
        <div className="flex-1">
          <button type="button" className="btn-ghost h-8 px-2.5 text-[13px] font-medium" onClick={onFind}>
            <Search size={15} /> Find and replace <Kbd>{mod} F</Kbd>
          </button>
        </div>
      )}
      <button type="button" className="btn-ghost h-8 shrink-0 px-2.5 text-[13px] font-medium" aria-pressed={treeOpen} onClick={onToggleTree}>
        <ListTree size={15} /> {treeOpen ? "Hide elements" : "Show elements"}
      </button>
    </div>
  );
}
