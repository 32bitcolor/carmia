"use client";

import { CanvasStage } from "@courseforge/blocks/canvas";
import { Block, initialCanvasState, type BlockOf } from "@courseforge/schema";
import { Plus, Shapes, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CANVAS_CATEGORIES, CANVAS_TEMPLATES, type CanvasCategory } from "@/lib/canvas-templates";

type Content = BlockOf<"canvas">["content"];

/** The built-in layouts, parsed once (schema defaults filled in) for the live thumbnails. */
let parsed: { id: string; name: string; description: string; category: CanvasCategory; content: Content }[] | null = null;
function layouts() {
  parsed ??= CANVAS_TEMPLATES.flatMap((t) => {
    const b = Block.parse(t.blocks()[0]);
    return b.type === "canvas" ? [{ id: t.id, name: t.name.replace(/^Canvas · /, ""), description: t.description.replace(/^[^:]+: (.)/, (_, c: string) => c.toUpperCase()), category: t.category, content: b.content }] : [];
  }).sort((a, b) => CANVAS_CATEGORIES.indexOf(a.category) - CANVAS_CATEGORIES.indexOf(b.category));
  return parsed;
}

/**
 * Rise's custom-block template gallery: every built-in canvas layout as a live thumbnail (the real
 * renderer, in the course's theme), filtered by category. Picking one inserts it; "Blank canvas"
 * inserts an empty one.
 */
export function CanvasGallery({ onPick, onClose }: { onPick: (id: "blank" | string) => void; onClose: () => void }) {
  const [category, setCategory] = useState<CanvasCategory | "All">("All");
  const ref = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const all = useMemo(layouts, []);
  const shown = category === "All" ? all : all.filter((l) => l.category === category);
  // Thumbnails use the course's theme and mode (light or dark), like the canvas they'll be inserted into.
  const mode = typeof document === "undefined" ? undefined : (document.querySelector(".ed-canvas")?.getAttribute("data-mode") ?? undefined);

  useEffect(() => {
    opener.current = document.activeElement;
    ref.current?.querySelector<HTMLElement>("[data-first]")?.focus();
    return () => (opener.current as HTMLElement | null)?.focus?.();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      onClose();
    } else if (e.key === "Tab") {
      // Keep focus in the dialog.
      const f = [...ref.current!.querySelectorAll<HTMLElement>("button:not([disabled])")];
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) (e.preventDefault(), f.at(-1)?.focus());
      else if (!e.shiftKey && i === f.length - 1) (e.preventDefault(), f[0]?.focus());
    }
  };

  return createPortal(
    <div data-canvas-gallery className="fixed inset-0 z-50 grid place-items-center bg-[rgb(10_12_18/0.45)] p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="cg-title" onKeyDown={onKeyDown} className="grid h-[min(820px,100%)] w-[min(1180px,100%)] grid-rows-[56px_1fr] overflow-hidden rounded-2xl bg-white text-ink shadow-2xl">
        <header className="flex items-center gap-2 border-b border-line px-5">
          <Shapes size={18} className="text-ink-3" />
          <h2 id="cg-title" className="text-[15px] font-bold">
            Canvas layouts
          </h2>
          <p className="ml-2 text-[12.5px] text-ink-3">{all.length} layouts to start from. Everything in them can be changed.</p>
          <button type="button" className="btn-ghost ml-auto h-8 px-2" aria-label="Close canvas layouts" onClick={onClose}>
            <X size={17} />
          </button>
        </header>
        <div className="grid min-h-0 grid-cols-[190px_1fr]">
          <nav aria-label="Categories" className="space-y-0.5 overflow-y-auto border-r border-line p-3">
            {(["All", ...CANVAS_CATEGORIES] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
                className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[13px] ${category === c ? "bg-accent/10 font-semibold text-ink" : "text-ink-2 hover:bg-black/[0.04]"}`}
              >
                {c}
                <span className="text-[11.5px] text-ink-3">{c === "All" ? all.length : all.filter((l) => l.category === c).length}</span>
              </button>
            ))}
          </nav>
          <ul aria-label={`${category} layouts`} className="grid min-h-0 auto-rows-min grid-cols-3 gap-4 overflow-y-auto bg-canvas p-5">
            {category === "All" && (
              <li>
                <button type="button" data-first className="group flex w-full flex-col overflow-hidden rounded-xl border border-line bg-white text-left hover:border-accent focus-visible:outline-2 focus-visible:outline-accent" onClick={() => onPick("blank")}>
                  <span className="grid aspect-video w-full place-items-center border-b border-dashed border-line text-ink-3">
                    <Plus size={28} />
                  </span>
                  <span className="px-3 py-2.5">
                    <span className="block text-[13.5px] font-semibold">Blank canvas</span>
                    <span className="block text-[12px] text-ink-3">Start from nothing.</span>
                  </span>
                </button>
              </li>
            )}
            {shown.map((l, i) => (
              <li key={l.id}>
                <button
                  type="button"
                  data-first={category !== "All" && i === 0 ? true : undefined}
                  data-layout={l.id}
                  className="group flex w-full flex-col overflow-hidden rounded-xl border border-line bg-white text-left hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
                  onClick={() => onPick(l.id)}
                >
                  {/* A live, inert thumbnail: the real renderer in the course theme. */}
                  <span className="cf-theme pointer-events-none block border-b border-line" data-mode={mode} data-surface="page" aria-hidden inert>
                    <CanvasStage content={l.content} state={initialCanvasState(l.content)} device="desktop" />
                  </span>
                  <span className="px-3 py-2.5">
                    <span className="block text-[13.5px] font-semibold">{l.name}</span>
                    <span className="block text-[12px] text-ink-3">
                      <span className="font-semibold text-ink-2">{l.category}.</span> {l.description}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>,
    document.body,
  );
}
