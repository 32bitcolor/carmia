import type { CanvasElement } from "@courseforge/schema";
import { useId } from "react";

/** Star / burst outlines in a 0–100 box. */
function star(points: number, inner: number): string {
  const d: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : 50;
    const a = (Math.PI * i) / points - Math.PI / 2;
    d.push(`${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${d.join(" L")}Z`;
}

/** Drawn outlines (viewBox 0 0 100 100, stretched to the element's box). rect, pill and circle stay CSS boxes. */
export const SHAPE_PATHS: Partial<Record<CanvasElement["shape"], string>> = {
  triangle: "M50 0 L100 100 L0 100Z",
  diamond: "M50 0 L100 50 L50 100 L0 50Z",
  chevron: "M0 0 L75 0 L100 50 L75 100 L0 100 L25 50Z",
  octagon: "M30 0 L70 0 L100 30 L100 70 L70 100 L30 100 L0 70 L0 30Z",
  hexagon: "M25 0 L75 0 L100 50 L75 100 L25 100 L0 50Z",
  star: star(5, 21),
  burst: star(12, 38),
  cloud: "M24 88 C8 88 0 76 3 63 C-3 48 10 34 25 37 C28 19 50 9 65 22 C80 13 99 26 95 45 C104 55 99 88 78 88Z",
  bookmark: "M0 0 L100 0 L100 100 L50 78 L0 100Z",
  plus: "M35 0 H65 V35 H100 V65 H65 V100 H35 V65 H0 V35 H35Z",
  parallelogram: "M25 0 L100 0 L75 100 L0 100Z",
  speech: "M8 0 H92 Q100 0 100 8 V68 Q100 76 92 76 H42 L22 100 L27 76 H8 Q0 76 0 68 V8 Q0 0 8 0Z",
  shield: "M50 0 L100 14 V48 C100 78 76 94 50 100 C24 94 0 78 0 48 V14Z",
  arrow: "M0 30 H62 V0 L100 50 L62 100 V70 H0Z",
};

/** A drawn shape: filled with the element's theme surface (or its gradient), outlined in the accent. */
export function ShapeArt({ e, filled, outline, gradient }: { e: CanvasElement; filled: boolean; outline: boolean; gradient: boolean }) {
  const id = useId().replace(/:/g, "");
  const d = SHAPE_PATHS[e.shape];
  if (!d) return null;
  const g = gradient ? e.gradient : undefined;
  return (
    <svg className="cf-cv__art" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden focusable="false">
      {g && (
        <defs>
          <linearGradient id={`g${id}`} gradientTransform={`rotate(${g.angle - 90} 0.5 0.5)`}>
            <stop offset="0" stopColor={g.from} />
            <stop offset="1" stopColor={g.to} />
          </linearGradient>
        </defs>
      )}
      <path d={d} fill={g ? `url(#g${id})` : filled ? "var(--cf-bg)" : "none"} stroke={outline ? "var(--cf-accent)" : "none"} strokeWidth={outline ? 2 : 0} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

const LINE_COLOR = { text: "var(--cf-fg)", accent: "var(--cf-accent)", muted: "var(--cf-fg-muted)" } as const;

/** A line or arrow across the element's box, in a theme colour (contrast-solved). */
export function LineArt({ e, label }: { e: CanvasElement; label?: string }) {
  const id = useId().replace(/:/g, "");
  const l = e.line;
  const [x1, y1, x2, y2] = l.direction === "vertical" ? ["50%", "0%", "50%", "100%"] : l.direction === "down" ? ["0%", "0%", "100%", "100%"] : l.direction === "up" ? ["0%", "100%", "100%", "0%"] : ["0%", "50%", "100%", "50%"];
  const w = l.weight;
  const dash = l.dash === "dashed" ? `${w * 3} ${w * 2}` : l.dash === "dotted" ? `0 ${w * 2}` : undefined;
  const marker = (end: "start" | "end") => {
    const kind = l[end];
    if (kind === "none") return null;
    const shape =
      kind === "arrow" ? <path d="M0 0 L10 5 L0 10 Z" /> : kind === "dot" ? <circle cx="5" cy="5" r="4" /> : kind === "bar" ? <rect x="4" y="0" width="2.5" height="10" /> : <path d="M5 0 L10 5 L5 10 L0 5Z" />;
    return (
      <marker id={`${end}${id}`} viewBox="0 0 10 10" refX={kind === "arrow" ? 9 : 5} refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse" fill={LINE_COLOR[l.color]}>
        {shape}
      </marker>
    );
  };
  return (
    <svg className="cf-cv__line" role={label ? "img" : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true} focusable="false">
      <defs>
        {marker("start")}
        {marker("end")}
      </defs>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke={LINE_COLOR[l.color]}
        strokeWidth={w}
        strokeDasharray={dash}
        strokeLinecap={l.dash === "dotted" ? "round" : "butt"}
        markerStart={l.start !== "none" ? `url(#start${id})` : undefined}
        markerEnd={l.end !== "none" ? `url(#end${id})` : undefined}
      />
    </svg>
  );
}
