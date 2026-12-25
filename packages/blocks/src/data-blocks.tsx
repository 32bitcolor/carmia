import { plainWords } from "@carmia/schema/text-style";
import "@carmia/schema/labels/blocks";
import type { BlockOf } from "@carmia/schema";
import { motion, useMotionTokens } from "@carmia/motion";
import { ArrowDown, ArrowUp, ArrowUpDown, Table2 } from "lucide-react";
import { useInView } from "motion/react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Frame, Rich, Txt, useEditing, useT, type BlockProps, Said, WithTableTools } from "./core.tsx";

/* ------------------------------------------------------------------ table */

const cellText = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();
const asNumber = (s: string) => {
  const n = Number(s.replace(/[,%$€£\s]/g, ""));
  return s.trim() !== "" && Number.isFinite(n) ? n : null;
};

export function TableBlock({ block }: BlockProps<BlockOf<"table">>) {
  const { caption, header, sortable, rows, rowHeaders, headerStyle, headerColor, cellPadding, align } = block.content;
  const editing = useEditing();
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const cols = Math.max(...rows.map((r) => r.cells.length));
  const head = header ? rows[0] : undefined;
  const body = useMemo(() => {
    const list = rows.map((r, i) => ({ r, i })).slice(header ? 1 : 0);
    if (!sort || editing) return list;
    return [...list].sort((a, b) => {
      const x = cellText(a.r.cells[sort.col] ?? "");
      const y = cellText(b.r.cells[sort.col] ?? "");
      const nx = asNumber(x);
      const ny = asNumber(y);
      return (nx !== null && ny !== null ? nx - ny : x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" })) * sort.dir;
    });
  }, [rows, header, sort, editing]);
  const label = plainWords(caption) || "Table";
  // A column whose body cells are all numbers is right-aligned, heading included.
  const numeric = Array.from({ length: cols }, (_, c) => {
    const vals = rows.slice(header ? 1 : 0).map((r) => cellText(r.cells[c] ?? ""));
    return vals.length > 0 && vals.every((v) => v === "" || asNumber(v) !== null) && vals.some((v) => v !== "");
  });
  return (
    <Frame block={block}>
      <WithTableTools block={block}>
      {/* Wide tables scroll inside a focusable region so keyboard users can reach every column. */}
      <div className="cf-table__scroll" role="region" aria-label={label} tabIndex={0}>
        <table className="cf-datatable" data-align={align === "center" ? "center" : undefined} data-pad={cellPadding}>
          {(caption || editing) && <Txt format as="caption" className="cf-table__caption" value={caption} field={["content", "caption"]} placeholder="Table caption" />}
          {head && (
            <thead data-surface={!headerColor && headerStyle === "brand" ? "brand" : undefined} data-bg={headerColor?.toLowerCase()}>
              <tr>
                {Array.from({ length: cols }, (_, c) => {
                  const html = head.cells[c] ?? "";
                  const state = sort?.col === c ? (sort.dir === 1 ? "ascending" : "descending") : undefined;
                  return (
                    <th key={c} scope="col" data-numeric={numeric[c] || undefined} aria-sort={sortable && !editing ? (state ?? "none") : undefined}>
                      {sortable && !editing ? (
                        <button className="cf-table__sort" onClick={() => setSort((s) => (s?.col === c ? (s.dir === 1 ? { col: c, dir: -1 } : null) : { col: c, dir: 1 }))}>
                          <Rich html={html} as="span" />
                          <span className="cf-table__sorticon" aria-hidden>
                            {state === "ascending" ? <ArrowUp size="0.9em" /> : state === "descending" ? <ArrowDown size="0.9em" /> : <ArrowUpDown size="0.9em" />}
                          </span>
                        </button>
                      ) : (
                        <Rich html={html} as="span" field={["content", "rows", 0, "cells", c]} label={`Heading of column ${c + 1}`} />
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
          )}
          <tbody>
            {body.map(({ r, i }) => (
              <tr key={r.id}>
                {Array.from({ length: cols }, (_, c) =>
                  c === 0 && header && rowHeaders !== false ? (
                    <th key={c} scope="row">
                      <Rich html={r.cells[c] ?? ""} as="span" field={["content", "rows", i, "cells", c]} label={`Row ${i + 1}, column ${c + 1}`} />
                    </th>
                  ) : (
                    <td key={c} data-numeric={numeric[c] || undefined}>
                      <Rich html={r.cells[c] ?? ""} as="span" field={["content", "rows", i, "cells", c]} label={`Row ${i + 1}, column ${c + 1}`} />
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </WithTableTools>
    </Frame>
  );
}

/* ------------------------------------------------------------------ chart */

/** The widest a chart is drawn; past this it scales up with its column. */
const FULL = 640;
/** Below this a bar chart puts each label above its bars, so the bars keep the width. */
const NARROW = 440;

/**
 * The width to draw a chart at, in real pixels up to FULL. A drawing that only
 * scaled down would shrink its words with it: 12px labels were under 7px on a phone.
 */
function useDrawWidth(ref: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(FULL);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => el.clientWidth && setWidth(Math.round(Math.min(FULL, Math.max(240, el.clientWidth))));
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, [ref]);
  return width;
}
/** About how wide a label is drawn (13px text; full-width scripts take a whole em). */
const textWidth = (s: string) => [...s].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e80 ? 13 : 7), 0);
const shorten = (s: string, width: number) => {
  if (textWidth(s) <= width) return s;
  let out = "";
  for (const ch of s) {
    if (textWidth(out + ch) > width - 9) break;
    out += ch;
  }
  return `${out.trimEnd()}…`;
};

/** Round a maximum up to a "nice" axis end (1, 2, 2.5, 5 × 10ⁿ). */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}
const fmt = (n: number, unit = "") => `${Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 1 })}${unit}`;

/**
 * A smooth line through every point (monotone cubic, Fritsch–Carlson): it never
 * overshoots, so the curve doesn't suggest values the data doesn't have.
 */
function smoothPath(pts: readonly (readonly [number, number])[]): string {
  const n = pts.length;
  const f = (v: number) => v.toFixed(1);
  if (n < 3) return pts.map(([x, y], i) => `${i ? "L" : "M"}${f(x)},${f(y)}`).join(" ");
  const dx = pts.slice(1).map(([x], i) => x - pts[i]![0]);
  const slope = pts.slice(1).map(([, y], i) => (y - pts[i]![1]) / dx[i]!);
  const m = pts.map((_, i) => (i === 0 ? slope[0]! : i === n - 1 ? slope[n - 2]! : slope[i - 1]! * slope[i]! <= 0 ? 0 : (slope[i - 1]! + slope[i]!) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) (m[i] = 0), (m[i + 1] = 0);
    else {
      const a = m[i]! / slope[i]!, b = m[i + 1]! / slope[i]!, h = a * a + b * b;
      if (h > 9) (m[i] = (3 * a * slope[i]!) / Math.sqrt(h)), (m[i + 1] = (3 * b * slope[i]!) / Math.sqrt(h));
    }
  }
  let d = `M${f(pts[0]![0])},${f(pts[0]![1])}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!, [x1, y1] = pts[i + 1]!, h = dx[i]! / 3;
    d += ` C${f(x0 + h)},${f(y0 + m[i]! * h)} ${f(x1 - h)},${f(y1 - m[i + 1]! * h)} ${f(x1)},${f(y1)}`;
  }
  return d;
}

export function ChartBlock({ block }: BlockProps<BlockOf<"chart">>) {
  const t = useT();
  const { title, labels, series, unit, source, colors, categoryLabel, valueLabel, sliceValues } = block.content;
  const editing = useEditing();
  // Author colors win; otherwise the theme's contrast-checked series palette.
  const seriesColor = (j: number) => series[j]?.color ?? `var(--cf-series-${(j % 6) + 1})`;
  /** Bar, column, point or slice color: per-label colors apply to single-series charts (and every donut). */
  const pointColor = (i: number, j: number) => (series.length === 1 && colors?.[i]) || seriesColor(j);
  const sliceColor = (i: number) => colors?.[i] || `var(--cf-series-${(i % 6) + 1})`;
  const { tokens, reduced } = useMotionTokens();
  const ref = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const W = useDrawWidth(plot);
  const inView = useInView(ref, { once: true, amount: 0.35 });
  const show = inView || editing || reduced;
  const kind = block.variant;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const dur = reduced ? 0 : tokens.durationBase * 2;
  const ease = [0.16, 1, 0.3, 1] as const;
  const axes = kind === "pie" || kind === "donut" ? "" : [categoryLabel, valueLabel].filter(Boolean).join(", ");
  const desc = `${plainWords(title) || "Chart"}${axes && ` (${axes})`}: ${series.map((s) => `${s.name}: ${labels.map((l, i) => `${l} ${fmt(s.values[i] ?? 0, unit)}`).join(", ")}`).join("; ")}`;

  let chart: React.ReactNode = null;
  // Axis names: one above the drawing (the upright axis), one under it.
  const upright = kind === "bar" ? categoryLabel : valueLabel;
  const flat = kind === "bar" ? valueLabel : categoryLabel;
  const over = upright ? 22 : 0;
  const axisNames = (h: number, left: number) => (
    <>
      {upright && <text x={0} y={-10} className="cf-chart__axisname">{upright}</text>}
      {flat && <text x={left + (W - left) / 2} y={h + 14} textAnchor="middle" className="cf-chart__axisname">{flat}</text>}
    </>
  );
  if (kind === "donut" || kind === "pie") {
    const s = series[0]!;
    const total = s.values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    // A pie is a ring as thick as its radius: one stroke-dash technique draws both.
    const pie = kind === "pie";
    const r = pie ? 50 : 80;
    const sw = pie ? 100 : undefined;
    const c = 2 * Math.PI * r;
    let offset = 0;
    chart = (
      <div className="cf-chart__donut">
        <svg viewBox="0 0 220 220" aria-hidden>
          <circle cx="110" cy="110" r={r} className="cf-chart__track" style={sw ? { strokeWidth: sw } : undefined} />
          {labels.map((l, i) => {
            const share = Math.max(0, s.values[i] ?? 0) / total;
            const el = (
              <motion.circle
                key={l + i}
                cx="110"
                cy="110"
                r={r}
                className="cf-chart__slice"
                style={{ stroke: sliceColor(i), ...(sw && { strokeWidth: sw }) }}
                strokeDasharray={`${share * c} ${c}`}
                initial={{ strokeDashoffset: -offset * c + share * c, opacity: 0 }}
                animate={show ? { strokeDashoffset: -offset * c, opacity: 1 } : undefined}
                transition={{ duration: dur, ease, delay: reduced ? 0 : i * 0.08 }}
              />
            );
            offset += share;
            return el;
          })}
          {!pie && (
            <>
              <text x="110" y="104" textAnchor="middle" className="cf-chart__total">
                {fmt(total, unit)}
              </text>
              <text x="110" y="128" textAnchor="middle" className="cf-chart__totallabel">
                {s.name}
              </text>
            </>
          )}
        </svg>
        <ul className="cf-chart__legend cf-chart__legend--donut">
          {labels.map((l, i) => (
            <li key={l + i}>
              <span className="cf-chart__swatch" style={{ background: sliceColor(i) }} />
              {l} <strong>{sliceValues === "number" ? fmt(s.values[i] ?? 0, unit) : `${Math.round((Math.max(0, s.values[i] ?? 0) / total) * 100)}%`}</strong>
            </li>
          ))}
        </ul>
      </div>
    );
  } else if (kind === "bar") {
    const narrow = W < NARROW;
    const head = narrow ? 20 : 0;
    const rowH = 18 * series.length + 22 + head;
    const H = labels.length * rowH + 30;
    const left = narrow ? 8 : 120;
    // Fewer numbers under the axis when five would run into each other.
    const marks = Math.max(...ticks.map((v) => textWidth(fmt(v, unit)))) + 8 > (W - left - 60) / 4 ? ticks.filter((_, i) => i % 2 === 0) : ticks;
    const x = (v: number) => (Math.max(0, v) / max) * (W - left - 60);
    chart = (
      <svg viewBox={`0 ${-over} ${W} ${H + over + (flat ? 22 : 0)}`} aria-hidden className="cf-chart__svg">
        {axisNames(H, left)}
        {marks.map((t) => (
          <g key={t}>
            <line x1={left + x(t)} x2={left + x(t)} y1={0} y2={H - 24} className="cf-chart__grid" />
            <text x={left + x(t)} y={H - 6} textAnchor="middle" className="cf-chart__tick">
              {fmt(t, unit)}
            </text>
          </g>
        ))}
        {labels.map((l, i) => (
          <g key={l + i} transform={`translate(0 ${i * rowH + 8})`}>
            <text x={narrow ? left : left - 10} y={narrow ? 10 : (18 * series.length) / 2 + 4} textAnchor={narrow ? "start" : "end"} className="cf-chart__label">
              {narrow ? shorten(l, W - left) : l}
            </text>
            {series.map((s, j) => (
              <g key={s.id}>
                <motion.rect
                  x={left}
                  y={head + j * 18}
                  height={14}
                  rx={3}
                  width={x(s.values[i] ?? 0)}
                  style={{ fill: pointColor(i, j), originX: 0 }}
                  initial={{ scaleX: 0 }}
                  animate={show ? { scaleX: 1 } : undefined}
                  transition={{ duration: dur, ease, delay: reduced ? 0 : i * 0.06 + j * 0.04 }}
                />
                <motion.text x={left + x(s.values[i] ?? 0) + 6} y={head + j * 18 + 11} className="cf-chart__value" initial={{ opacity: 0 }} animate={show ? { opacity: 1 } : undefined} transition={{ delay: reduced ? 0 : dur * 0.7 + i * 0.06 }}>
                  {fmt(s.values[i] ?? 0, unit)}
                </motion.text>
              </g>
            ))}
          </g>
        ))}
      </svg>
    );
  } else {
    const top = 16;
    const tickW = Math.max(...ticks.map((v) => textWidth(fmt(v, unit)))) + 12;
    const left = Math.max(W < NARROW ? 28 : 52, tickW);
    const plotW = W - left - 12;
    const band = plotW / labels.length;
    // Names too long for their column are tilted, and cut only where the drawing itself ends.
    const longest = Math.max(...labels.map(textWidth));
    const tilted = longest > band - 4;
    const room = Math.min(longest, Math.max(70, (left + band / 2 + 12) / Math.cos(Math.PI / 4)));
    const bottom = tilted ? 26 + Math.ceil(room * Math.sin(Math.PI / 4)) : 34;
    const H = 266 + bottom;
    const y = (v: number) => top + (1 - Math.max(0, v) / max) * (H - top - bottom);
    chart = (
      <svg viewBox={`0 ${-over} ${W} ${H + over + (flat ? 22 : 0)}`} aria-hidden className="cf-chart__svg">
        {axisNames(H, left)}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W - 12} y1={y(t)} y2={y(t)} className="cf-chart__grid" />
            <text x={left - 8} y={y(t) + 4} textAnchor="end" className="cf-chart__tick">
              {fmt(t, unit)}
            </text>
          </g>
        ))}
        {labels.map((l, i) => (
          tilted ? (
            <text key={l + i} transform={`translate(${left + band * i + band / 2 + 4} ${H - bottom + 16}) rotate(-45)`} textAnchor="end" className="cf-chart__label">
              {shorten(l, room)}
            </text>
          ) : (
            <text key={l + i} x={left + band * i + band / 2} y={H - 12} textAnchor="middle" className="cf-chart__label">
              {l}
            </text>
          )
        ))}
        {kind === "column"
          ? labels.map((l, i) => {
              const gw = Math.min(band * 0.72, 26 * series.length + 8);
              const bw = gw / series.length - 4;
              return series.map((s, j) => {
                const v = s.values[i] ?? 0;
                const bx = left + band * i + (band - gw) / 2 + j * (bw + 4) + 2;
                return (
                  <g key={l + i + s.id}>
                    <motion.rect
                      x={bx}
                      width={bw}
                      y={y(v)}
                      height={H - bottom - y(v)}
                      rx={3}
                      style={{ fill: pointColor(i, j), originY: 1 }}
                      initial={{ scaleY: 0 }}
                      animate={show ? { scaleY: 1 } : undefined}
                      transition={{ duration: dur, ease, delay: reduced ? 0 : i * 0.06 + j * 0.04 }}
                    />
                    {series.length === 1 && textWidth(fmt(v, unit)) <= band && (
                      <motion.text x={bx + bw / 2} y={y(v) - 6} textAnchor="middle" className="cf-chart__value" initial={{ opacity: 0 }} animate={show ? { opacity: 1 } : undefined} transition={{ delay: reduced ? 0 : dur * 0.7 + i * 0.06 }}>
                        {fmt(v, unit)}
                      </motion.text>
                    )}
                  </g>
                );
              });
            })
          : series.map((s, j) => {
              const pts = labels.map((_, i) => [left + band * i + band / 2, y(s.values[i] ?? 0)] as const);
              const d = block.content.curve === "smooth" ? smoothPath(pts) : pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
              return (
                <g key={s.id} style={{ color: seriesColor(j) }}>
                  <motion.path d={d} className="cf-chart__line" initial={{ pathLength: 0 }} animate={show ? { pathLength: 1 } : undefined} transition={{ duration: dur * 1.2, ease, delay: reduced ? 0 : j * 0.15 }} />
                  {pts.map(([px, py], i) => (
                    <motion.circle key={i} cx={px} cy={py} r={4.5} className="cf-chart__point" style={{ color: pointColor(i, j) }} initial={{ scale: 0 }} animate={show ? { scale: 1 } : undefined} transition={{ delay: reduced ? 0 : (dur * 1.2 * i) / Math.max(1, pts.length - 1) + j * 0.15 }} />
                  ))}
                </g>
              );
            })}
        <line x1={left} x2={W - 12} y1={H - bottom} y2={H - bottom} className="cf-chart__axis" />
      </svg>
    );
  }

  return (
    <Frame block={block}>
      <figure className="cf-chart__figure" ref={ref} data-kind={kind}>
        {(title || editing) &&
          (block.content.headingLevel ? (
            <figcaption>
              <Txt format as={block.content.headingLevel} className="cf-chart__title" value={title} field={["content", "title"]} placeholder="Chart title" />
            </figcaption>
          ) : (
            <Txt format as="figcaption" className="cf-chart__title" value={title} field={["content", "title"]} placeholder="Chart title" />
          ))}
        <div role="img" aria-label={desc} ref={plot}>
          {chart}
        </div>
        {series.length > 1 && kind !== "donut" && kind !== "pie" && (
          <ul className="cf-chart__legend">
            {series.map((s, j) => (
              <li key={s.id}>
                <span className="cf-chart__swatch" style={{ background: seriesColor(j) }} />
                <Said text={s.name} />
              </li>
            ))}
          </ul>
        )}
        <details className="cf-transcript cf-chart__data">
          <summary>
            <Table2 size="1em" aria-hidden /> {t("dataTable")}
          </summary>
          {/* Like the table block: a wide table scrolls inside its own focusable region, never the page. */}
          <div className="cf-table__scroll" role="region" aria-label={title ? `${plainWords(title)}: ${t("dataTable")}` : t("dataTable")} tabIndex={0}>
            <table className="cf-datatable">
              <thead>
                <tr>
                  <th scope="col">
                    {categoryLabel ? <Said text={categoryLabel} /> : <span className="cf-sr">{t("category")}</span>}
                  </th>
                  {series.map((s) => (
                    <th key={s.id} scope="col" data-numeric>
                      <Said text={s.name} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {labels.map((l, i) => (
                  <tr key={l + i}>
                    <th scope="row"><Said text={l} /></th>
                    {series.map((s) => (
                      <td key={s.id} data-numeric>
                        {fmt(s.values[i] ?? 0, unit)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        {(source || editing) && <Txt format as="p" className="cf-chart__source" value={source} field={["content", "source"]} placeholder="Source (optional)" />}
      </figure>
    </Frame>
  );
}
