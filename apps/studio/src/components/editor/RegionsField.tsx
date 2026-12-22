"use client";

import { Check, Trash2 } from "lucide-react";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { FormOps, Path } from "./SchemaForm";

interface Region {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  correct?: boolean;
}

const MIN = 0.03;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const round = (v: number) => +v.toFixed(3);
const uid = () => Math.random().toString(36).slice(2, 9);
const input = "h-8 w-full rounded-md border border-control bg-white px-2.5 text-[13px] outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15";

type Drag = { kind: "draw"; x0: number; y0: number } | { kind: "move" | "resize"; i: number; x0: number; y0: number; start: Region };

/**
 * Hotspot regions drawn on the question's image: drag on empty space to add a
 * region, drag a region to move it, drag its corner to resize. Every value is
 * also editable in the list below (labels, correct, exact position).
 */
export function RegionsField({ image, value, path, ops, max }: { image?: { src?: string; alt?: string }; value: Region[]; path: Path; ops: FormOps; max: number }) {
  const stage = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [draft, setDraft] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // Live geometry while dragging, written to the document once on release (one undo step).
  const [live, setLive] = useState<{ i: number; r: Region } | null>(null);

  const point = (e: ReactPointerEvent) => {
    const b = stage.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) };
  };

  const down = (e: ReactPointerEvent, d: (p: { x: number; y: number }) => Drag | null) => {
    if (e.button !== 0) return;
    const next = d(point(e));
    if (!next) return;
    e.preventDefault();
    e.stopPropagation();
    stage.current!.setPointerCapture(e.pointerId);
    setDrag(next);
  };
  const move = (e: ReactPointerEvent) => {
    if (!drag) return;
    const p = point(e);
    if (drag.kind === "draw") return setDraft({ x: Math.min(drag.x0, p.x), y: Math.min(drag.y0, p.y), w: Math.abs(p.x - drag.x0), h: Math.abs(p.y - drag.y0) });
    const s = drag.start;
    const dx = p.x - drag.x0;
    const dy = p.y - drag.y0;
    const r = drag.kind === "move" ? { ...s, x: clamp(s.x + dx, 0, 1 - s.w), y: clamp(s.y + dy, 0, 1 - s.h) } : { ...s, w: clamp(s.w + dx, MIN, 1 - s.x), h: clamp(s.h + dy, MIN, 1 - s.y) };
    setLive({ i: drag.i, r });
  };
  const up = () => {
    if (drag?.kind === "draw" && draft && draft.w >= MIN && draft.h >= MIN && value.length < max) {
      ops.array(path, { insert: { id: uid(), label: `Region ${value.length + 1}`, x: round(draft.x), y: round(draft.y), w: round(draft.w), h: round(draft.h), correct: value.length === 0 } });
      setSelected(value.length);
    }
    if (live) {
      const { x, y, w, h } = live.r;
      ops.set([...path, live.i], { ...value[live.i], x: round(x), y: round(y), w: round(w), h: round(h) });
    }
    setDrag(null);
    setDraft(null);
    setLive(null);
  };

  const shown = value.map((r, i) => (live?.i === i ? live.r : r));

  return (
    <div className="space-y-1.5">
      <p className="text-[12px] font-semibold text-ink-2">
        Regions ({value.length}/{max})
      </p>
      {image?.src ? (
        <div
          ref={stage}
          className="relative touch-none select-none overflow-hidden rounded-md bg-canvas"
          style={{ cursor: value.length < max ? "crosshair" : "default" }}
          onPointerDown={(e) => down(e, (p) => (value.length < max ? { kind: "draw", x0: p.x, y0: p.y } : null))}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.src} alt="" className="pointer-events-none block w-full" draggable={false} />
          {shown.map((r, i) => (
            <div
              key={r.id}
              className={`absolute rounded-[3px] border-2 ${r.correct ? "border-emerald-500 bg-emerald-400/20" : "border-white bg-black/15"} ${selected === i ? "ring-2 ring-accent ring-offset-1" : ""}`}
              style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, cursor: "move", boxShadow: "0 0 0 1px rgb(0 0 0 / 0.5)" }}
              onPointerDown={(e) => (setSelected(i), down(e, (p) => ({ kind: "move", i, x0: p.x, y0: p.y, start: value[i]! })))}
            >
              <span className="pointer-events-none absolute left-1 top-1 rounded bg-black/65 px-1 text-[11px] font-semibold leading-4 text-white">
                {i + 1}
                {r.correct && <Check size={10} className="ml-0.5 inline" />}
              </span>
              <span
                aria-hidden
                className="absolute -bottom-1.5 -right-1.5 size-3 rounded-sm border border-black/50 bg-white"
                style={{ cursor: "nwse-resize" }}
                onPointerDown={(e) => (setSelected(i), down(e, (p) => ({ kind: "resize", i, x0: p.x, y0: p.y, start: value[i]! })))}
              />
            </div>
          ))}
          {draft && <div className="pointer-events-none absolute rounded-[3px] border-2 border-dashed border-accent bg-accent/10" style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }} />}
        </div>
      ) : (
        <p className="rounded-md border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-ink-3">Add an image above, then draw regions on it.</p>
      )}
      <p className="text-[11.5px] leading-snug text-ink-3">Drag on the image to add a region; drag a region to move it, or its corner to resize. Green regions are correct.</p>
      <ol className="space-y-1.5">
        {value.map((r, i) => (
          <li key={r.id} className={`rounded-lg border bg-white p-2 ${selected === i ? "border-accent" : "border-line"}`} onFocus={() => setSelected(i)}>
            <div className="flex items-center gap-1.5">
              <span className="w-5 shrink-0 text-center text-[12px] font-semibold text-ink-3">{i + 1}</span>
              <input aria-label={`Region ${i + 1} label`} className={input} value={r.label} placeholder="What this part is (read to screen readers)" onChange={(e) => ops.set([...path, i, "label"], e.target.value)} />
              <label className="flex shrink-0 items-center gap-1 text-[12px] text-ink-2">
                <input type="checkbox" checked={!!r.correct} onChange={(e) => ops.set([...path, i, "correct"], e.target.checked)} /> Correct
              </label>
              <button type="button" aria-label={`Remove region ${i + 1}`} className="grid size-7 shrink-0 place-items-center rounded text-ink-3 hover:bg-red-50 hover:text-red-600" onClick={() => (ops.array(path, { remove: i }), setSelected(null))}>
                <Trash2 size={13} />
              </button>
            </div>
            {selected === i && (
              <div className="mt-2 grid grid-cols-4 gap-1.5 pl-6">
                {(["x", "y", "w", "h"] as const).map((k) => (
                  <label key={k} className="text-[11px] text-ink-3">
                    {k === "x" ? "Left" : k === "y" ? "Top" : k === "w" ? "Width" : "Height"} %
                    <input
                      type="number"
                      className={input}
                      min={k === "w" || k === "h" ? 3 : 0}
                      max={100}
                      step={1}
                      value={Math.round(r[k] * 100)}
                      onChange={(e) => e.target.value !== "" && ops.set([...path, i, k], round(clamp(Number(e.target.value) / 100, k === "w" || k === "h" ? MIN : 0, 1)))}
                    />
                  </label>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      {!image?.src ? null : value.length < max && (
        <button
          type="button"
          className="btn-ghost h-8 w-full justify-start px-2 text-[13px] text-ink-3"
          onClick={() => (ops.array(path, { insert: { id: uid(), label: `Region ${value.length + 1}`, x: 0.35, y: 0.35, w: 0.3, h: 0.3, correct: value.length === 0 } }), setSelected(value.length))}
        >
          + Add region
        </button>
      )}
    </div>
  );
}
