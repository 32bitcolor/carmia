"use client";

import type { ReactNode } from "react";

/* Small drawings of each layout (120 × 72), in the panel's own colors. */
const line = (x: number, y: number, w: number, k = "") => <rect key={`l${x}-${y}-${w}${k}`} x={x} y={y} width={w} height={3.5} rx={1.75} className="fill-current opacity-30" />;
const head = (x: number, y: number, w: number) => <rect key={`h${x}-${y}`} x={x} y={y} width={w} height={5.5} rx={2} className="fill-current opacity-60" />;
const img = (x: number, y: number, w: number, h: number, r = 3) => (
  <g key={`i${x}-${y}-${w}`}>
    <rect x={x} y={y} width={w} height={h} rx={r} className="fill-[var(--thumb-img)]" />
    <path d={`M${x + w * 0.12} ${y + h * 0.82} l${w * 0.25} ${-h * 0.36} l${w * 0.18} ${h * 0.2} l${w * 0.14} ${-h * 0.14} l${w * 0.22} ${h * 0.3} z`} className="fill-white/70" />
  </g>
);
const card = (x: number, y: number, w: number, h: number, k = "") => <rect key={`c${x}-${y}${k}`} x={x} y={y} width={w} height={h} rx={4} className="fill-white stroke-current opacity-90" strokeOpacity={0.25} />;
const dot = (cx: number, cy: number, r = 3, on = false) => <circle key={`d${cx}-${cy}`} cx={cx} cy={cy} r={r} className={on ? "fill-[var(--thumb-accent)]" : "fill-current opacity-30"} />;

export const THUMBS: Record<string, ReactNode> = {
  "image:centered": [img(28, 10, 64, 40), line(42, 56, 36)],
  "image:full": [img(0, 12, 120, 48, 0)],
  "image:banner": [img(0, 24, 120, 24, 0)],
  "image:hero": [img(0, 0, 120, 72, 0), <rect key="h" x={14} y={30} width={62} height={7} rx={2} className="fill-white" />, <rect key="s" x={14} y={42} width={40} height={4} rx={2} className="fill-white/80" />],
  "image:image-text": [img(8, 14, 50, 44), head(66, 20, 40), line(66, 32, 46), line(66, 39, 42), line(66, 46, 30)],
  "image:text-on-image": [img(0, 6, 120, 60, 0), <rect key="h" x={34} y={28} width={52} height={6} rx={2} className="fill-white" />, <rect key="s" x={42} y={39} width={36} height={4} rx={2} className="fill-white/80" />],

  "flashcards:grid": [card(6, 14, 32, 44), card(44, 14, 32, 44), card(82, 14, 32, 44), img(6, 14, 32, 18, 4), line(11, 38, 20), line(49, 34, 22), line(87, 34, 18)],
  "flashcards:stack": [card(46, 8, 40, 50, "b"), card(40, 12, 40, 50, "m"), card(34, 16, 40, 50, "f"), line(41, 36, 26), line(44, 43, 20), dot(48, 69, 2), dot(54, 69, 2, true), dot(60, 69, 2), dot(66, 69, 2)],

  "process:steps": [0, 1, 2].flatMap((i) => [<circle key={`n${i}`} cx={18} cy={16 + i * 20} r={6} className="fill-[var(--thumb-accent)]" />, head(30, 12 + i * 20, 34), line(30, 21 + i * 20, 70, `s${i}`)]),
  "process:timeline": [<rect key="v" x={33} y={8} width={2} height={58} className="fill-current opacity-25" />, ...[0, 1, 2].flatMap((i) => [line(6, 12 + i * 21, 18, `d${i}`), dot(34, 14 + i * 21, 3.5, true), head(44, 10 + i * 21, 36), line(44, 19 + i * 21, 60, `t${i}`)])],
  "process:slides": [card(20, 8, 80, 50), head(30, 18, 40), line(30, 30, 60), line(30, 37, 52), <path key="l" d="M10 33 l-5 0 m0 0 l3 -3 m-3 3 l3 3" className="stroke-current opacity-50" fill="none" strokeWidth={1.6} />, <path key="r" d="M110 33 l5 0 m0 0 l-3 -3 m3 3 l-3 3" className="stroke-current opacity-50" fill="none" strokeWidth={1.6} />, dot(52, 66, 2.2, true), dot(60, 66, 2.2), dot(68, 66, 2.2)],
};

import type { LayoutOption } from "./layout-types";
export type { LayoutOption };

/** The block's layouts as pictures: what each looks like matters more than its name. */
export function LayoutPicker({ type, value, options, onChange }: { type: string; value: string; options: LayoutOption[]; onChange: (id: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Layout" className="grid grid-cols-2 gap-2 [--thumb-accent:var(--color-accent)] [--thumb-img:color-mix(in_oklab,var(--color-accent)_38%,#c9d6d4)]">
      {options.map((o) => {
        const on = o.id === value;
        const art = THUMBS[`${type}:${o.id}`];
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.id)}
            className={`group rounded-xl border p-1.5 text-left transition ${on ? "border-accent ring-2 ring-accent/25" : "border-line hover:border-ink-3"}`}
          >
            {art && (
              <svg viewBox="0 0 120 72" aria-hidden="true" className={`block w-full rounded-lg bg-canvas text-ink ${on ? "" : "opacity-90"}`}>
                {art}
              </svg>
            )}
            <span className="block px-1 pt-1.5 text-[12.5px] font-semibold text-ink">{o.label}</span>
            <span className="block px-1 pb-0.5 text-[11px] leading-snug text-ink-3">{o.hint}</span>
          </button>
        );
      })}
    </div>
  );
}
