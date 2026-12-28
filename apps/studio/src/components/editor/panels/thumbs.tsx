import type { ReactNode } from "react";

/* Small drawings of each layout (120 × 72), in the panel's own colors. */
const line = (x: number, y: number, w: number, k = "") => <rect key={`l${x}-${y}-${w}${k}`} x={x} y={y} width={w} height={3.5} rx={1.75} className="fill-current opacity-30" />;
const head = (x: number, y: number, w: number) => <rect key={`h${x}-${y}`} x={x} y={y} width={w} height={5.5} rx={2} className="fill-current opacity-60" />;
const img = (x: number, y: number, w: number, h: number, r = 3) => (
  <g key={`i${x}-${y}-${w}`}>
    <rect x={x} y={y} width={w} height={h} rx={r} className="fill-[var(--thumb-img)]" />
    <path d={`M${x + w * 0.12} ${y + h * 0.82} l${w * 0.25} ${-h * 0.36} l${w * 0.18} ${h * 0.2} l${w * 0.14} ${-h * 0.14} l${w * 0.22} ${h * 0.3} z`} className="fill-panel/70" />
  </g>
);
const card = (x: number, y: number, w: number, h: number, k = "") => <rect key={`c${x}-${y}${k}`} x={x} y={y} width={w} height={h} rx={4} className="fill-panel stroke-current opacity-90" strokeOpacity={0.25} />;
const dot = (cx: number, cy: number, r = 3, on = false) => <circle key={`d${cx}-${cy}`} cx={cx} cy={cy} r={r} className={on ? "fill-[var(--thumb-accent)]" : "fill-current opacity-30"} />;

export const THUMBS: Record<string, ReactNode> = {
  "image:centered": [img(28, 10, 64, 40), line(42, 56, 36)],
  "image:full": [img(0, 12, 120, 48, 0)],
  "image:banner": [img(0, 24, 120, 24, 0)],
  "image:hero": [img(0, 0, 120, 72, 0), <rect key="h" x={14} y={30} width={62} height={7} rx={2} className="fill-panel" />, <rect key="s" x={14} y={42} width={40} height={4} rx={2} className="fill-panel/80" />],
  "image:image-text": [img(8, 14, 50, 44), head(66, 20, 40), line(66, 32, 46), line(66, 39, 42), line(66, 46, 30)],
  "image:text-on-image": [img(0, 6, 120, 60, 0), <rect key="h" x={34} y={28} width={52} height={6} rx={2} className="fill-panel" />, <rect key="s" x={42} y={39} width={36} height={4} rx={2} className="fill-panel/80" />],

  "flashcards:grid": [card(6, 14, 32, 44), card(44, 14, 32, 44), card(82, 14, 32, 44), img(6, 14, 32, 18, 4), line(11, 38, 20), line(49, 34, 22), line(87, 34, 18)],
  "flashcards:stack": [card(46, 8, 40, 50, "b"), card(40, 12, 40, 50, "m"), card(34, 16, 40, 50, "f"), line(41, 36, 26), line(44, 43, 20), dot(48, 69, 2), dot(54, 69, 2, true), dot(60, 69, 2), dot(66, 69, 2)],

  "text:paragraph": [line(14, 18, 92), line(14, 27, 88), line(14, 36, 92), line(14, 45, 70), line(14, 54, 84)],
  "text:heading-paragraph": [<rect key="h" x={14} y={12} width={56} height={8} rx={2} className="fill-current opacity-70" />, line(14, 30, 92), line(14, 39, 88), line(14, 48, 92), line(14, 57, 60)],
  "text:subheading-paragraph": [head(14, 14, 44), line(14, 28, 92), line(14, 37, 88), line(14, 46, 92), line(14, 55, 60)],
  "text:heading": [<rect key="h" x={14} y={30} width={72} height={11} rx={3} className="fill-current opacity-70" />],
  "text:subheading": [<rect key="h" x={14} y={32} width={56} height={7} rx={2} className="fill-current opacity-60" />],
  "text:columns": [0, 1, 2].flatMap((c) => [head(10 + c * 36, 14, 22), line(10 + c * 36, 26, 30, `a${c}`), line(10 + c * 36, 34, 28, `b${c}`), line(10 + c * 36, 42, 30, `c${c}`), line(10 + c * 36, 50, 20, `d${c}`)]),

  "statement:bold": [<rect key="a" x={14} y={24} width={92} height={9} rx={2} className="fill-current opacity-75" />, <rect key="b" x={14} y={38} width={64} height={9} rx={2} className="fill-current opacity-75" />],
  "statement:rule": [<rect key="t" x={14} y={14} width={92} height={1.5} className="fill-current opacity-40" />, head(22, 28, 76), head(30, 38, 60), <rect key="b" x={14} y={56} width={92} height={1.5} className="fill-current opacity-40" />],
  "statement:band": [<rect key="bg" x={0} y={12} width={120} height={48} className="fill-[var(--thumb-accent)]" />, <rect key="a" x={18} y={28} width={84} height={7} rx={2} className="fill-panel" />, <rect key="b" x={30} y={39} width={60} height={7} rx={2} className="fill-panel/80" />],
  "statement:marker": [<rect key="m" x={14} y={20} width={4} height={32} rx={2} className="fill-[var(--thumb-accent)]" />, head(26, 24, 80), head(26, 34, 70), line(26, 46, 40)],
  "statement:framed": [<rect key="t" x={30} y={20} width={60} height={1.5} className="fill-current opacity-40" />, head(34, 31, 52), <rect key="b" x={30} y={46} width={60} height={1.5} className="fill-current opacity-40" />],
  "statement:accent": [<rect key="a" x={14} y={18} width={18} height={3} rx={1.5} className="fill-[var(--thumb-accent)]" />, <rect key="t1" x={14} y={28} width={88} height={7} rx={2} className="fill-current opacity-35" />, <rect key="t2" x={14} y={40} width={62} height={7} rx={2} className="fill-current opacity-35" />],
  "statement:shaded": [<rect key="bg" x={0} y={8} width={120} height={56} className="fill-current opacity-[0.07]" />, <rect key="t1" x={14} y={22} width={92} height={10} rx={2} className="fill-current opacity-35" />, <rect key="t2" x={14} y={37} width={66} height={10} rx={2} className="fill-current opacity-35" />],
  "statement:shaded-accent": [<rect key="bg" x={0} y={8} width={120} height={56} className="fill-current opacity-[0.07]" />, <rect key="a" x={14} y={20} width={18} height={3} rx={1.5} className="fill-[var(--thumb-accent)]" />, head(14, 30, 84), head(14, 40, 60)],

  ...Object.fromEntries((["info", "tip", "warning", "success", "accent"] as const).map((k) => [`note:${k}`, [
    <rect key="bg" x={8} y={14} width={104} height={44} rx={6} className={{ info: "fill-sky-100", tip: "fill-violet-100", warning: "fill-amber-100", success: "fill-emerald-100", accent: "fill-[var(--thumb-accent)] opacity-20" }[k]} />,
    <rect key="bar" x={8} y={14} width={4} height={44} rx={2} className={{ info: "fill-sky-500", tip: "fill-violet-500", warning: "fill-amber-500", success: "fill-emerald-500", accent: "fill-[var(--thumb-accent)]" }[k]} />,
    <circle key="i" cx={26} cy={28} r={6} className={{ info: "fill-sky-500", tip: "fill-violet-500", warning: "fill-amber-500", success: "fill-emerald-500", accent: "fill-[var(--thumb-accent)]" }[k]} />,
    head(38, 24, 44), line(38, 36, 64), line(38, 44, 52),
  ]])),

  "quote:classic": [<text key="q" x={12} y={34} className="fill-[var(--thumb-accent)] text-[30px] font-bold">“</text>, head(30, 22, 76), head(30, 32, 62), line(30, 46, 30)],
  "quote:large": [<text key="q" x={8} y={40} className="fill-[var(--thumb-accent)] text-[44px] font-bold">“</text>, <rect key="a" x={32} y={20} width={78} height={9} rx={2} className="fill-current opacity-60" />, <rect key="b" x={32} y={33} width={60} height={9} rx={2} className="fill-current opacity-60" />, line(32, 52, 28)],
  "quote:card": [card(10, 10, 100, 52), dot(26, 26, 7, true), head(40, 20, 60), line(40, 31, 54), line(40, 44, 30)],
  "quote:on-image": [img(0, 4, 120, 64, 0), <rect key="s" x={0} y={4} width={120} height={64} className="fill-black/35" />, <rect key="a" x={24} y={28} width={72} height={6} rx={2} className="fill-panel" />, <rect key="b" x={40} y={40} width={40} height={4} rx={2} className="fill-panel/80" />],
  "quote:carousel": [card(18, 10, 84, 46), head(28, 22, 64), line(28, 34, 52), line(28, 44, 26), dot(52, 66, 2.2, true), dot(60, 66, 2.2), dot(68, 66, 2.2)],
  "quote:centered": [dot(60, 14, 7, true), <rect key="t" x={22} y={26} width={76} height={1.5} className="fill-current opacity-35" />, head(30, 33, 60), line(36, 44, 48), <rect key="b" x={22} y={54} width={76} height={1.5} className="fill-current opacity-35" />, line(48, 61, 24)],
  "quote:centered-large": [dot(60, 14, 7, true), <rect key="a" x={18} y={28} width={84} height={8} rx={2} className="fill-current opacity-35" />, <rect key="b" x={30} y={40} width={60} height={8} rx={2} className="fill-current opacity-35" />, line(46, 56, 28)],
  "quote:portrait": [img(8, 10, 46, 52), head(62, 20, 50), line(62, 31, 48), line(62, 39, 40), line(62, 52, 26)],
  "quote:shaded": [<rect key="bg" x={0} y={8} width={120} height={56} className="fill-current opacity-[0.07]" />, dot(26, 36, 12, true), head(46, 24, 60), line(46, 35, 54), line(46, 47, 28)],

  "list:bulleted": [0, 1, 2, 3].flatMap((i) => [dot(18, 16 + i * 13, 2.5, true), line(26, 14 + i * 13, 70 - (i % 2) * 18, `b${i}`)]),
  "list:numbered": [0, 1, 2, 3].flatMap((i) => [<text key={`n${i}`} x={13} y={19 + i * 13} className="fill-[var(--thumb-accent)] text-[8px] font-bold">{i + 1}.</text>, line(26, 14 + i * 13, 70 - (i % 2) * 18, `n${i}`)]),
  "list:checklist": [0, 1, 2, 3].flatMap((i) => [<rect key={`c${i}`} x={13} y={11 + i * 13} width={8} height={8} rx={2} className={i < 2 ? "fill-[var(--thumb-accent)]" : "fill-panel stroke-current opacity-50"} />, line(28, 13 + i * 13, 66 - (i % 2) * 16, `k${i}`)]),
  "list:cards": [0, 1, 2].flatMap((i) => [card(8 + i * 36, 16, 32, 40, `${i}`), <text key={`n${i}`} x={13 + i * 36} y={28} className="fill-[var(--thumb-accent)] text-[9px] font-bold">{i + 1}</text>, line(13 + i * 36, 34, 22, `x${i}`), line(13 + i * 36, 42, 18, `y${i}`)]),

  "divider:line": [<rect key="l" x={10} y={35} width={100} height={1.5} className="fill-current opacity-45" />],
  "divider:numbered": [<rect key="l" x={10} y={35} width={38} height={1.5} className="fill-current opacity-45" />, dot(60, 36, 8, true), <text key="n" x={57} y={39} className="fill-panel text-[9px] font-bold">2</text>, <rect key="r" x={72} y={35} width={38} height={1.5} className="fill-current opacity-45" />],
  "divider:ornament": [<rect key="l" x={14} y={35} width={34} height={1.5} className="fill-current opacity-35" />, <path key="o" d="M60 29 l6 7 l-6 7 l-6 -7 z" className="fill-[var(--thumb-accent)]" />, <rect key="r" x={72} y={35} width={34} height={1.5} className="fill-current opacity-35" />],
  "divider:spacer": [<rect key="s" x={10} y={18} width={100} height={36} rx={4} fill="none" className="stroke-current opacity-30" strokeDasharray="3 3" />],

  "accordion:default": [0, 1, 2].flatMap((i) => [head(12, 14 + i * 16, 50), <path key={`p${i}`} d={`M102 ${15 + i * 16} l4 4 l4 -4`} fill="none" className="stroke-current opacity-50" strokeWidth={1.4} />, <rect key={`r${i}`} x={10} y={26 + i * 16} width={100} height={1} className="fill-current opacity-20" />]),
  "accordion:cards": [0, 1, 2].flatMap((i) => [card(8, 8 + i * 20, 104, 16, `${i}`), head(14, 14 + i * 20, 46), <path key={`p${i}`} d={`M100 ${14 + i * 20} l4 4 l4 -4`} fill="none" className="stroke-current opacity-50" strokeWidth={1.4} />]),
  "tabs:underline": [head(12, 14, 22), line(42, 15, 22), line(72, 15, 22), <rect key="u" x={12} y={24} width={22} height={2} className="fill-[var(--thumb-accent)]" />, <rect key="b" x={10} y={26} width={100} height={1} className="fill-current opacity-20" />, line(12, 36, 90), line(12, 44, 84), line(12, 52, 60)],
  "tabs:pills": [<rect key="bg" x={10} y={10} width={100} height={14} rx={7} className="fill-current opacity-10" />, <rect key="on" x={12} y={12} width={32} height={10} rx={5} className="fill-[var(--thumb-accent)]" />, line(52, 15, 20), line(80, 15, 20), line(12, 36, 90), line(12, 44, 84), line(12, 52, 60)],

  "stats:row": [0, 1, 2].flatMap((i) => [<rect key={`v${i}`} x={10 + i * 36} y={22} width={26} height={11} rx={2} className="fill-[var(--thumb-accent)]" />, line(10 + i * 36, 40, 30, `l${i}`), line(10 + i * 36, 47, 22, `m${i}`)]),
  "stats:cards": [0, 1, 2].flatMap((i) => [card(6 + i * 37, 14, 34, 44, `${i}`), <rect key={`v${i}`} x={11 + i * 37} y={22} width={22} height={10} rx={2} className="fill-[var(--thumb-accent)]" />, line(11 + i * 37, 40, 24, `l${i}`)]),

  "gallery:carousel": [img(18, 8, 84, 50), <path key="l" d="M10 33 l-4 0 m0 0 l3 -3 m-3 3 l3 3" className="stroke-current opacity-50" fill="none" strokeWidth={1.6} />, <path key="r" d="M110 33 l4 0 m0 0 l-3 -3 m3 3 l-3 3" className="stroke-current opacity-50" fill="none" strokeWidth={1.6} />, dot(52, 66, 2.2, true), dot(60, 66, 2.2), dot(68, 66, 2.2)],
  "gallery:grid-2": [img(10, 8, 48, 26), img(62, 8, 48, 26), img(10, 38, 48, 26), img(62, 38, 48, 26)],
  "gallery:grid-3": [0, 1, 2].flatMap((c) => [img(8 + c * 36, 8, 32, 26), img(8 + c * 36, 38, 32, 26)]),
  "gallery:grid-4": [0, 1, 2, 3].flatMap((c) => [img(6 + c * 27, 12, 24, 22), img(6 + c * 27, 38, 24, 22)]),

  "button:single": [head(10, 22, 50), line(10, 33, 58), line(10, 41, 44), <rect key="b" x={78} y={28} width={32} height={12} rx={6} className="fill-[var(--thumb-accent)]" />],
  "button:stack": [card(8, 8, 104, 56), head(16, 16, 50), line(16, 27, 80), <rect key="b1" x={16} y={40} width={30} height={11} rx={5.5} className="fill-[var(--thumb-accent)]" />, <rect key="b2" x={50} y={40} width={30} height={11} rx={5.5} fill="none" className="stroke-[var(--thumb-accent)]" />],
  "button:list": [0, 1, 2].flatMap((i) => [head(10, 12 + i * 18, 40), line(10, 20 + i * 18, 54, `s${i}`), <rect key={`b${i}`} x={84} y={12 + i * 18} width={26} height={10} rx={5} className="fill-[var(--thumb-accent)]" />]),

  "video:default": [<rect key="v" x={20} y={12} width={80} height={46} rx={3} className="fill-ink dark:fill-raised opacity-80" />, <path key="p" d="M55 28 l12 7 l-12 7 z" className="fill-panel dark:fill-ink" />],
  "video:wide": [<rect key="v" x={4} y={8} width={112} height={56} rx={3} className="fill-ink dark:fill-raised opacity-80" />, <path key="p" d="M55 28 l12 7 l-12 7 z" className="fill-panel dark:fill-ink" />],
  "interactive-video:default": [<rect key="v" x={20} y={8} width={80} height={46} rx={3} className="fill-ink dark:fill-raised opacity-80" />, <path key="p" d="M55 24 l12 7 l-12 7 z" className="fill-panel dark:fill-ink" />, <rect key="t" x={20} y={60} width={80} height={2} rx={1} className="fill-current opacity-25" />, dot(44, 61, 3, true), dot(72, 61, 3, true)],
  "interactive-video:wide": [<rect key="v" x={4} y={6} width={112} height={50} rx={3} className="fill-ink dark:fill-raised opacity-80" />, <path key="p" d="M55 24 l12 7 l-12 7 z" className="fill-panel dark:fill-ink" />, <rect key="t" x={4} y={62} width={112} height={2} rx={1} className="fill-current opacity-25" />, dot(40, 63, 3, true), dot(80, 63, 3, true)],
  "audio:default": [card(10, 16, 100, 40), dot(26, 36, 8, true), <path key="p" d="M24 32 l6 4 l-6 4 z" className="fill-panel" />, head(40, 26, 50), <rect key="t" x={40} y={40} width={60} height={2.5} rx={1.25} className="fill-current opacity-25" />, <rect key="t2" x={40} y={40} width={24} height={2.5} rx={1.25} className="fill-[var(--thumb-accent)]" />],
  "audio:compact": [<rect key="bg" x={10} y={28} width={100} height={16} rx={8} className="fill-current opacity-10" />, dot(20, 36, 5, true), <rect key="t" x={32} y={35} width={68} height={2.5} rx={1.25} className="fill-current opacity-30" />],
  "embed:default": [<rect key="f" x={20} y={10} width={80} height={52} rx={3} className="fill-panel stroke-current opacity-60" strokeOpacity={0.3} />, <rect key="bar" x={20} y={10} width={80} height={8} rx={3} className="fill-current opacity-10" />, line(28, 28, 50), line(28, 36, 60), line(28, 44, 40)],
  "embed:wide": [<rect key="f" x={4} y={8} width={112} height={56} rx={3} className="fill-panel stroke-current opacity-60" strokeOpacity={0.3} />, <rect key="bar" x={4} y={8} width={112} height={8} rx={3} className="fill-current opacity-10" />, line(14, 26, 70), line(14, 34, 84), line(14, 42, 56)],
  "storyline:default": [<rect key="f" x={20} y={10} width={80} height={52} rx={3} className="fill-[var(--thumb-img)]" />, card(30, 22, 40, 28), <rect key="b" x={74} y={46} width={20} height={8} rx={4} className="fill-[var(--thumb-accent)]" />],
  "storyline:wide": [<rect key="f" x={4} y={8} width={112} height={56} rx={3} className="fill-[var(--thumb-img)]" />, card(16, 20, 52, 32), <rect key="b" x={88} y={48} width={22} height={9} rx={4.5} className="fill-[var(--thumb-accent)]" />],

  "table:default": [0, 1, 2, 3].flatMap((r) => [0, 1, 2].map((c) => (r === 0 ? head(12 + c * 34, 12, 26) : line(12 + c * 34, 14 + r * 14, 24, `${r}${c}`)))).concat([0, 1, 2].map((r) => <rect key={`h${r}`} x={10} y={22 + r * 14} width={100} height={1} className="fill-current opacity-20" />)),
  "table:striped": [0, 1, 2, 3].flatMap((r) => [<rect key={`s${r}`} x={10} y={8 + r * 14} width={100} height={14} className={r % 2 ? "fill-current opacity-[0.07]" : "fill-transparent"} />, ...[0, 1, 2].map((c) => (r === 0 ? head(12 + c * 34, 12, 26) : line(12 + c * 34, 13 + r * 14, 24, `${r}${c}`)))]),
  "table:bordered": [<rect key="o" x={10} y={8} width={100} height={56} fill="none" className="stroke-current opacity-35" />, ...[1, 2, 3].map((r) => <rect key={`r${r}`} x={10} y={8 + r * 14} width={100} height={1} className="fill-current opacity-35" />), ...[1, 2].map((c) => <rect key={`c${c}`} x={10 + c * 33.3} y={8} width={1} height={56} className="fill-current opacity-35" />), ...[0, 1, 2].map((c) => head(14 + c * 33, 13, 22))],

  "labeled-graphic:numbered": [img(8, 6, 104, 60), ...[[34, 26], [74, 40], [56, 54]].flatMap(([x, y], i) => [dot(x!, y!, 6, true), <text key={`t${i}`} x={x! - 2.5} y={y! + 3} className="fill-panel text-[8px] font-bold">{i + 1}</text>])],
  "labeled-graphic:dots": [img(8, 6, 104, 60), ...[[34, 26], [74, 40], [56, 54]].flatMap(([x, y], i) => [<circle key={`h${i}`} cx={x} cy={y} r={7} className="fill-panel/50" />, dot(x!, y!, 3.5, true)])],

  "scenario:default": [img(0, 0, 120, 72, 0), <rect key="c" x={10} y={18} width={22} height={44} rx={11} className="fill-current opacity-40" />, card(40, 16, 72, 20), line(46, 23, 56), <rect key="a" x={40} y={42} width={72} height={9} rx={4.5} className="fill-panel" />, <rect key="b" x={40} y={54} width={72} height={9} rx={4.5} className="fill-panel" />],
  "scenario:chat": [dot(18, 20, 8, true), <rect key="m1" x={32} y={12} width={60} height={14} rx={7} className="fill-current opacity-15" />, <rect key="m2" x={48} y={32} width={62} height={12} rx={6} className="fill-[var(--thumb-accent)]" />, <rect key="m3" x={32} y={50} width={52} height={14} rx={7} className="fill-current opacity-15" />],

  "chart:column": [[16, 30], [36, 18], [56, 38], [76, 26], [96, 44]].map(([x, h], i) => <rect key={i} x={x} y={62 - h!} width={12} height={h} rx={1.5} className={i === 4 ? "fill-[var(--thumb-accent)]" : "fill-[var(--thumb-accent)] opacity-60"} />).concat(<rect key="ax" x={10} y={62} width={102} height={1} className="fill-current opacity-40" />),
  "chart:bar": [[60], [86], [44], [72]].map(([w], i) => <rect key={i} x={14} y={12 + i * 13} width={w} height={8} rx={1.5} className="fill-[var(--thumb-accent)] opacity-70" />).concat(<rect key="ax" x={13} y={8} width={1} height={56} className="fill-current opacity-40" />),
  "chart:line": [<path key="l" d="M12 52 L34 40 L56 46 L78 24 L106 16" fill="none" className="stroke-[var(--thumb-accent)]" strokeWidth={2.4} strokeLinejoin="round" />, ...[[12, 52], [34, 40], [56, 46], [78, 24], [106, 16]].map(([x, y]) => dot(x!, y!, 2.6, true)), <rect key="ax" x={10} y={62} width={100} height={1} className="fill-current opacity-40" />],
  "chart:donut": [<circle key="r" cx={60} cy={36} r={22} fill="none" strokeWidth={10} className="stroke-current opacity-20" />, <circle key="a" cx={60} cy={36} r={22} fill="none" strokeWidth={10} strokeDasharray="80 140" transform="rotate(-90 60 36)" className="stroke-[var(--thumb-accent)]" />, <rect key="t" x={52} y={33} width={16} height={6} rx={2} className="fill-current opacity-60" />],
  "chart:pie": [<circle key="r" cx={60} cy={36} r={26} className="fill-current opacity-20" />, <path key="a" d="M60 36 L60 10 A26 26 0 0 1 84.7 44 Z" className="fill-[var(--thumb-accent)]" />, <path key="b" d="M60 36 L84.7 44 A26 26 0 0 1 48 59 Z" className="fill-[var(--thumb-accent)] opacity-55" />],

  "before-after:slider": [img(8, 8, 104, 56), <rect key="m" x={60} y={8} width={52} height={56} className="fill-black/25" />, <rect key="d" x={59} y={8} width={2} height={56} className="fill-panel" />, <circle key="h" cx={60} cy={36} r={7} className="fill-panel" />],
  "before-after:toggle": [img(8, 8, 104, 48), <rect key="bg" x={36} y={60} width={48} height={10} rx={5} className="fill-current opacity-12" />, <rect key="on" x={37} y={61} width={23} height={8} rx={4} className="fill-[var(--thumb-accent)]" />],

  "cards:image": [0, 1, 2].flatMap((i) => [card(6 + i * 37, 10, 34, 52, `${i}`), img(6 + i * 37, 10, 34, 20, 4), head(10 + i * 37, 35, 22), line(10 + i * 37, 45, 26, `a${i}`), line(10 + i * 37, 52, 20, `b${i}`)]),
  "cards:icon": [0, 1, 2].flatMap((i) => [card(6 + i * 37, 10, 34, 52, `${i}`), dot(17 + i * 37, 22, 6, true), head(10 + i * 37, 34, 22), line(10 + i * 37, 44, 26, `a${i}`), line(10 + i * 37, 51, 20, `b${i}`)]),
  "cards:overlay": [0, 1, 2].flatMap((i) => [img(6 + i * 37, 10, 34, 52, 4), <rect key={`s${i}`} x={6 + i * 37} y={36} width={34} height={26} rx={4} className="fill-black/30" />, <rect key={`t${i}`} x={10 + i * 37} y={46} width={22} height={5} rx={2} className="fill-panel" />]),

  "hero:full-bleed": [img(0, 0, 120, 72, 0), <rect key="s" x={0} y={0} width={120} height={72} className="fill-black/25" />, <rect key="e" x={12} y={26} width={20} height={3} rx={1.5} className="fill-panel/80" />, <rect key="h" x={12} y={33} width={64} height={8} rx={2} className="fill-panel" />, <rect key="b" x={12} y={47} width={28} height={9} rx={4.5} className="fill-[var(--thumb-accent)]" />],
  "hero:split": [line(10, 22, 20), <rect key="h" x={10} y={30} width={44} height={8} rx={2} className="fill-current opacity-70" />, line(10, 43, 40), <rect key="b" x={10} y={52} width={26} height={9} rx={4.5} className="fill-[var(--thumb-accent)]" />, img(64, 6, 52, 60)],
  "hero:centered": [<rect key="bg" x={0} y={0} width={120} height={72} className="fill-[var(--thumb-accent)]" />, <rect key="h" x={26} y={24} width={68} height={8} rx={2} className="fill-panel" />, <rect key="s" x={36} y={37} width={48} height={4} rx={2} className="fill-panel/75" />, <rect key="b" x={46} y={48} width={28} height={9} rx={4.5} className="fill-panel" />],

  "scrollytelling:side": [card(8, 10, 44, 22, "a"), line(14, 18, 30), card(8, 40, 44, 22, "b"), line(14, 48, 30), img(60, 10, 52, 52)],
  "scrollytelling:overlay": [img(0, 0, 120, 72, 0), card(14, 14, 48, 20, "a"), line(20, 22, 34), card(14, 42, 48, 20, "b"), line(20, 50, 30)],

  "process:steps": [0, 1, 2].flatMap((i) => [<circle key={`n${i}`} cx={18} cy={16 + i * 20} r={6} className="fill-[var(--thumb-accent)]" />, head(30, 12 + i * 20, 34), line(30, 21 + i * 20, 70, `s${i}`)]),
  "process:timeline": [<rect key="v" x={33} y={8} width={2} height={58} className="fill-current opacity-25" />, ...[0, 1, 2].flatMap((i) => [line(6, 12 + i * 21, 18, `d${i}`), dot(34, 14 + i * 21, 3.5, true), head(44, 10 + i * 21, 36), line(44, 19 + i * 21, 60, `t${i}`)])],
  "process:slides": [card(20, 8, 80, 50), head(30, 18, 40), line(30, 30, 60), line(30, 37, 52), <path key="l" d="M10 33 l-5 0 m0 0 l3 -3 m-3 3 l3 3" className="stroke-current opacity-50" fill="none" strokeWidth={1.6} />, <path key="r" d="M110 33 l5 0 m0 0 l-3 -3 m3 3 l-3 3" className="stroke-current opacity-50" fill="none" strokeWidth={1.6} />, dot(52, 66, 2.2, true), dot(60, 66, 2.2), dot(68, 66, 2.2)],
  "survey:default": [card(12, 8, 96, 56), head(20, 16, 50), ...[0, 1, 2, 3, 4].map((i) => <circle key={`o${i}`} cx={28 + i * 16} cy={36} r={5} className={i === 3 ? "fill-[var(--thumb-accent)]" : "fill-panel stroke-current opacity-50"} />), <rect key="b" x={20} y={50} width={26} height={8} rx={4} className="fill-[var(--thumb-accent)]" />],
  "continue:default": [line(14, 10, 92), line(14, 18, 70), <rect key="b" x={32} y={30} width={56} height={14} rx={7} className="fill-[var(--thumb-accent)]" />, <path key="a" d="M56 35 l4 4 l4 -4" fill="none" className="stroke-panel" strokeWidth={1.8} />, ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <rect key={`d${i}`} x={12 + i * 12.4} y={52} width={7} height={1.5} className="fill-current opacity-30" />), <rect key="f" x={14} y={60} width={92} height={3.5} rx={1.75} className="fill-current opacity-10" />],
  "knowledge-check:default": [card(10, 6, 100, 60), head(18, 13, 64), ...[0, 1, 2].flatMap((i) => [<rect key={`r${i}`} x={18} y={24 + i * 13} width={84} height={10} rx={3} className={i === 1 ? "fill-[var(--thumb-accent)] opacity-20" : "fill-current opacity-[0.06]"} />, dot(25, 29 + i * 13, 2.6, i === 1), line(32, 27.5 + i * 13, 46 - i * 6, `q${i}`)])],
  "attachment:default": [card(8, 18, 104, 36), <rect key="f" x={16} y={25} width={18} height={22} rx={3} className="fill-[var(--thumb-accent)] opacity-25" />, line(20, 32, 10, "a"), line(20, 38, 10, "b"), head(42, 27, 40), line(42, 38, 32), <path key="d" d="M98 28 v10 m-4 -4 l4 4 l4 -4 m-9 8 h10" fill="none" className="stroke-[var(--thumb-accent)]" strokeWidth={1.8} />],
  "code-snippet:default": [<rect key="bg" x={8} y={8} width={104} height={56} rx={5} className="fill-ink dark:fill-raised opacity-85" />, ...[[16, 18, 22, 1], [42, 18, 34, 0], [24, 28, 44, 0], [72, 28, 20, 2], [24, 38, 30, 2], [16, 48, 14, 1]].map(([x, y, w, k]) => <rect key={`${x}-${y}`} x={x} y={y} width={w} height={4} rx={2} className={k === 1 ? "fill-sky-300" : k === 2 ? "fill-emerald-300" : "fill-panel/70 dark:fill-ink/70"} />)],
  "sorting:default": [...[0, 1, 2].map((i) => <rect key={`p${i}`} x={20 + i * 28} y={8} width={24} height={10} rx={5} className={i === 0 ? "fill-[var(--thumb-accent)]" : "fill-panel stroke-current opacity-60"} />), ...[0, 1].flatMap((i) => [<rect key={`b${i}`} x={10 + i * 52} y={26} width={48} height={38} rx={4} className="fill-current opacity-[0.07]" />, head(16 + i * 52, 31, 24)]), <rect key="in" x={16} y={42} width={24} height={10} rx={5} className="fill-[var(--thumb-accent)] opacity-60" />],
  "code-block:default": [<rect key="f" x={14} y={8} width={92} height={56} rx={4} className="fill-panel stroke-current opacity-70" strokeOpacity={0.3} />, <path key="l" d="M46 26 l-10 10 l10 10 M74 26 l10 10 l-10 10 M64 22 l-8 28" fill="none" className="stroke-[var(--thumb-accent)]" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />],
  // Shapes, not letters: words in a picture would become part of its button's name.
  "math:default": [<path key="x" d="M20 29 l11 15 M31 29 l-11 15" className="stroke-current opacity-70" strokeWidth={2.4} strokeLinecap="round" />, <path key="e" d="M39 34 h9 M39 40 h9" className="stroke-current opacity-70" strokeWidth={2} strokeLinecap="round" />, <path key="r" d="M56 40 l4 -2 l6 13 l8 -32 h30" fill="none" className="stroke-[var(--thumb-accent)]" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />, head(78, 26, 22), <path key="p" d="M89 37 v8 M85 41 h8" className="stroke-current opacity-60" strokeWidth={1.8} strokeLinecap="round" />, line(78, 49, 22)],
  "canvas:default": [img(8, 10, 60, 44), <rect key="b1" x={76} y={14} width={34} height={11} rx={5.5} className="fill-[var(--thumb-accent)]" />, <rect key="b2" x={76} y={30} width={34} height={11} rx={5.5} className="fill-[var(--thumb-accent)] opacity-50" />, <circle key="c" cx={92} cy={56} r={8} className="fill-amber-300" />, <rect key="s" x={24} y={40} width={36} height={22} rx={3} className="fill-panel stroke-[var(--thumb-accent)]" strokeDasharray="3 2" />, line(29, 47, 24)],
};

/** A drawing of a block in one of its layouts (nothing if there is none). */
export function Thumb({ type, variant, className = "" }: { type: string; variant: string; className?: string }) {
  const art = THUMBS[`${type}:${variant}`] ?? THUMBS[`${type}:default`];
  if (!art) return null;
  return (
    <svg viewBox="0 0 120 72" aria-hidden="true" className={`block w-full rounded-lg bg-canvas text-ink [--thumb-accent:var(--color-accent)] [--thumb-img:color-mix(in_oklab,var(--color-accent)_38%,var(--color-thumb))] ${className}`}>
      {art}
    </svg>
  );
}
