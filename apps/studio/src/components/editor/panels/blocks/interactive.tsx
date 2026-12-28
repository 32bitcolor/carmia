"use client";

import { MARKER_ICONS } from "@carmia/schema";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { nextTime } from "../next-time";
import { ColorField } from "../../form-fields";
import { OpensIn } from "../../OpensIn";
import { ColorInput, FileInput, useAt } from "../extras";
import { Auto, AutoAt, Field, HeadingLevelSelect, ImagePicker, InlineInput, inputCls, ItemList, ItemVideo, More, newId, plain, RichInput, Section, Seg, Select, Slider, StepSeg, Switch, TextArea, TextInput, useField, usePanel } from "../kit";
import { CaptionTracks } from "./media";
import { QuestionEditor } from "./questions";
import { TABLE_MAX, type TableEdit } from "@carmia/collab";
import { cellHtml, parseCells } from "@/lib/table-cells";
import { useEditTable } from "../../TableTools";

/* --------------------------------------------------------- labeled graphic */

type Marker = { id: string; x: number; y: number; title: string; body: string; icon?: string; mark?: string; side?: "left" | "right"; media?: { src?: string } };
const MARKER_LABEL: Record<string, string> = { number: "Number", dot: "Dot", plus: "Plus", info: "Info", question: "Question mark", check: "Check", close: "Cross", heart: "Heart", pin: "Pin", star: "Star", search: "Magnifier", arrow: "Arrow right", "arrow-left": "Arrow left", "arrow-up": "Arrow up", "arrow-down": "Arrow down", "arrow-up-left": "Arrow up left", "arrow-up-right": "Arrow up right", "arrow-down-left": "Arrow down left", "arrow-down-right": "Arrow down right", alert: "Warning", lightbulb: "Light bulb", flag: "Flag" };

/** The picture with its markers: click an empty spot to add one, drag (or arrow-key) a marker to move it. */
function MarkerBoard({ src, markers, onAdd, onMove }: { src: string; markers: Marker[]; onAdd: (x: number, y: number) => void; onMove: (i: number, x: number, y: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ i: number; x: number; y: number } | null>(null);
  const pos = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    const c = (v: number) => Math.min(0.98, Math.max(0.02, +v.toFixed(3)));
    return { x: c((e.clientX - r.left) / r.width), y: c((e.clientY - r.top) / r.height) };
  };
  return (
    <div>
      <div ref={box} className="relative cursor-crosshair overflow-hidden rounded-xl ring-1 ring-line" onClick={(e) => e.target === e.currentTarget.querySelector("img") && (({ x, y }) => onAdd(x, y))(pos(e))}>
        <img src={src} alt="" className="block w-full select-none" draggable={false} />
        {markers.map((m, i) => {
          const at = drag?.i === i ? drag : m;
          return (
            <button
              key={m.id}
              type="button"
              aria-label={`Marker ${i + 1}: ${m.title || "untitled"}. Arrow keys move it.`}
              className="absolute grid size-6 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none place-items-center rounded-full bg-accent text-[11px] font-bold text-accent-ink shadow-[0_0_0_2px_white,0_2px_6px_rgb(0_0_0/0.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:cursor-grabbing"
              style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
              onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), setDrag({ i, ...pos(e) }))}
              onPointerMove={(e) => drag?.i === i && setDrag({ i, ...pos(e) })}
              onPointerUp={() => drag && (onMove(drag.i, drag.x, drag.y), setDrag(null))}
              onKeyDown={(e) => {
                const d = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
                if (d) (e.preventDefault(), onMove(i, Math.min(0.98, Math.max(0.02, +(m.x + d[0]!).toFixed(3))), Math.min(0.98, Math.max(0.02, +(m.y + d[1]!).toFixed(3)))));
              }}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[11.5px] text-ink-3">Click the picture to add a marker. Drag markers to move them.</p>
    </div>
  );
}

export function LabeledGraphicPanel() {
  const { block, ops } = usePanel();
  const c = block.content as { image: { src?: string }; markers: Marker[] };
  const [zoom, setZoom] = useField<boolean>("zoom");
  const add = (x: number, y: number) => ops.array(["content", "markers"], { insert: { id: newId(), x, y, title: "", body: "" } });
  return (
    <>
      <Section>
        <ImagePicker label="Picture" path={["content", "image"]} aspect="16 / 10" />
      </Section>
      <Section title="Markers" count={c.markers.length}>
        {c.image?.src && <MarkerBoard src={c.image.src} markers={c.markers} onAdd={add} onMove={(i, x, y) => (ops.set(["content", "markers", i, "x"], x), ops.set(["content", "markers", i, "y"], y))} />}
        <ItemList<Marker> label="Markers" field="markers" noun="marker" max={20} make={() => ({ id: newId(), x: 0.5, y: 0.5, title: "", body: "" })} describe={(m) => ({ title: m.title, subtitle: plain(m.body) })}>
          {(m, i, path) => (
            <>
              <TextInput label="Title" value={m.title} onChange={(v) => ops.set([...path, "title"], v ?? "")} />
              <RichInput label="Text" value={m.body} onChange={(h) => ops.set([...path, "body"], h ?? "")} />
              <ImagePicker label="Picture in the popup" path={[...path, "media"]} optional />
              <Select label="Marker shows" value={m.icon} empty={block.variant === "dots" ? "A dot" : "Its number"} options={MARKER_ICONS.filter((x) => x !== "number" && x !== "dot").map((x) => ({ id: x, label: MARKER_LABEL[x] ?? x }))} onChange={(v) => ops.set([...path, "icon"], v)} />
              <TextInput label="Or your own letters" value={m.mark} onChange={(v) => ops.set([...path, "mark"], v?.trim() ? v : undefined)} maxLength={3} placeholder="A, 12…" hint="Up to three characters, instead of the icon." />
              <Seg label="Card opens" value={m.side ?? "auto"} onChange={(v) => ops.set([...path, "side"], v === "auto" ? undefined : v)} options={[{ id: "auto", label: "Auto" }, { id: "left", label: "Left" }, { id: "right", label: "Right" }]} hint="Above or below the marker instead when there's no room." />
              <ItemVideo at={["markers", i]} />
              <More label="Narration">
                <AutoAt at={["markers", i, "narration"]} label="Audio" />
              </More>
            </>
          )}
        </ItemList>
      </Section>
      <Section title="Look">
        <ColorInput label="Marker color" path={["content", "markerColor"]} placeholder="Theme color" />
        <Switch label="Zoom popup pictures to full screen" on={zoom !== false} onChange={setZoom} />
        <HeadingLevelSelect usual="plain text" />
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------- chart */

type Series = { id: string; name: string; values: number[]; color?: string };
export function ChartPanel() {
  const { block, ops } = usePanel();
  const c = block.content as { labels: string[]; series: Series[]; colors?: string[] };
  const v = block.variant;
  const [title, setTitle] = useField<string | undefined>("title");
  const [unit, setUnit] = useField<string | undefined>("unit");
  const [curve, setCurve] = useField<"linear" | "smooth">("curve");
  const [source, setSource] = useField<string | undefined>("source");
  const [catName, setCatName] = useField<string | undefined>("categoryLabel");
  const [valName, setValName] = useField<string | undefined>("valueLabel");
  const [slices, setSlices] = useField<"percent" | "number">("sliceValues");
  const round = v === "pie" || v === "donut";
  const series = round ? c.series.slice(0, 1) : c.series;
  const addRow = () => {
    ops.array(["content", "labels"], { insert: "" });
    c.series.forEach((_, s) => ops.array(["content", "series", s, "values"], { insert: 0 }));
  };
  const removeRow = (r: number) => {
    ops.array(["content", "labels"], { remove: r });
    c.series.forEach((s, j) => r < s.values.length && ops.array(["content", "series", j, "values"], { remove: r }));
    if (c.colors && r < c.colors.length) ops.array(["content", "colors"], { remove: r });
  };
  // The list has no holes: labels without a color of their own hold "".
  const setColor = (r: number, x: string | undefined) => {
    const next = c.labels.map((_, i) => (i === r ? (x ?? "") : (c.colors?.[i] ?? "")));
    ops.set(["content", "colors"], next.some(Boolean) ? next : undefined);
  };
  const cell = "h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 text-[13px] outline-none hover:border-control focus:border-accent focus:bg-panel";
  return (
    <>
      <Section>
        <InlineInput label="Title" value={title} onChange={setTitle} placeholder="Optional" />
        <HeadingLevelSelect usual="plain text" />
      </Section>
      <Section title="Data">
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="bg-canvas">
                <th scope="col" className="w-[38%] px-2 py-1.5 text-left text-[11.5px] font-semibold text-ink-3">{round ? "Slice" : v === "line" ? "Point" : "Category"}</th>
                {series.map((s, j) => (
                  <th key={s.id} scope="col" className="min-w-[76px] px-0.5 py-0.5">
                    <div className="flex items-center">
                      <input aria-label={`Series ${j + 1} name`} className={`${cell} font-semibold`} value={s.name} placeholder={`Series ${j + 1}`} onChange={(e) => ops.set(["content", "series", j, "name"], e.target.value)} />
                      {series.length > 1 && (
                        <button type="button" aria-label={`Remove series ${s.name || j + 1}`} className="grid size-6 shrink-0 place-items-center rounded text-ink-3 hover:text-red-700" onClick={() => ops.array(["content", "series"], { remove: j })}>
                          <Minus size={12} />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
                <th className="w-7" />
              </tr>
            </thead>
            <tbody>
              {c.labels.map((l, r) => (
                <tr key={r} className="border-t border-line">
                  <td className="px-0.5 py-0.5">
                    <input aria-label={`Label ${r + 1}`} className={cell} value={l} placeholder={`Label ${r + 1}`} onChange={(e) => ops.set(["content", "labels", r], e.target.value)} />
                  </td>
                  {series.map((s, j) => (
                    <td key={s.id} className="px-0.5 py-0.5">
                      <input aria-label={`${s.name || `Series ${j + 1}`}, ${l || `label ${r + 1}`}`} type="number" inputMode="decimal" className={`${cell} text-right tabular-nums`} value={s.values[r] ?? ""} onChange={(e) => ops.set(["content", "series", j, "values", r], e.target.value === "" ? 0 : Number(e.target.value))} />
                    </td>
                  ))}
                  <td>
                    {c.labels.length > 1 && (
                      <button type="button" aria-label={`Remove ${l || `row ${r + 1}`}`} className="grid size-7 place-items-center rounded text-ink-3 hover:text-red-700" onClick={() => removeRow(r)}>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex gap-3">
          <button type="button" disabled={c.labels.length >= 24} className="flex items-center gap-1 text-[12.5px] font-semibold text-accent disabled:opacity-40" onClick={addRow}>
            <Plus size={14} /> Add {round ? "slice" : "row"}
          </button>
          {!round && (
            <button type="button" disabled={c.series.length >= 6} className="flex items-center gap-1 text-[12.5px] font-semibold text-accent disabled:opacity-40" onClick={() => ops.array(["content", "series"], { insert: { id: newId(), name: "", values: c.labels.map(() => 0) } })}>
              <Plus size={14} /> Add series
            </button>
          )}
        </div>
        {round && c.series.length > 1 && <p className="text-[11.5px] text-ink-3">Pie and donut charts show the first series only.</p>}
        <TextInput label="Unit" value={unit} onChange={setUnit} placeholder="%, k, hours…" hint="Shown after every value." />
      </Section>
      <Section title="Look">
        {round ? (
          <Seg label="Show each slice's" value={slices ?? "percent"} onChange={setSlices} options={[{ id: "percent", label: "Percentage" }, { id: "number", label: "Value" }]} />
        ) : (
          <>
            <TextInput label={v === "bar" ? "Name of the upright axis" : "Name of the bottom axis"} value={catName} onChange={setCatName} placeholder="Optional, e.g. Month" maxLength={80} />
            <TextInput label={v === "bar" ? "Name of the bottom axis" : "Name of the upright axis"} value={valName} onChange={setValName} placeholder="Optional, e.g. Tickets closed" maxLength={80} />
          </>
        )}
        {v === "line" && <Seg label="Lines" value={curve ?? "linear"} onChange={setCurve} options={[{ id: "linear", label: "Straight" }, { id: "smooth", label: "Smooth" }]} />}
        <More label="Colors">
          {series.length > 1 || !round
            ? series.map((s, j) => <ColorInput key={s.id} label={s.name || `Series ${j + 1}`} path={["content", "series", j, "color"]} placeholder="Theme color" />)
            : null}
          {series.length === 1 && (
            <>
              <p className="text-[11.5px] text-ink-3">Or a color for each {round ? "slice" : "bar"}:</p>
              {c.labels.map((l, r) => (
                <ColorField key={r} label={l || `Label ${r + 1}`} value={c.colors?.[r] || undefined} path={["content", "colors"]} ops={{ ...ops, set: (_, x) => setColor(r, x as string | undefined) }} placeholder="Theme color" />
              ))}
            </>
          )}
        </More>
      </Section>
      <Section>
        <InlineInput label="Source" value={source} onChange={setSource} placeholder="Optional" />
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------- table */

type Row = { id: string; cells: string[] };
export function TablePanel() {
  const { block, ops } = usePanel();
  const rows = (block.content as { rows: Row[] }).rows;
  const cols = Math.max(1, ...rows.map((r) => r.cells.length));
  const [caption, setCaption] = useField<string | undefined>("caption");
  const [header, setHeader] = useField<boolean>("header");
  const [rowHeaders, setRowHeaders] = useField<boolean>("rowHeaders");
  const [hs, setHs] = useField<"plain" | "brand">("headerStyle");
  const [align, setAlign] = useField<"start" | "center">("align");
  const [sortable, setSortable] = useField<boolean>("sortable");
  const [paste, setPaste] = useState("");
  const [cut, setCut] = useState(false);
  const table = useEditTable();
  const change = (edit: TableEdit) => table?.(block.id, edit);
  const replace = () => {
    const grid = parseCells(paste);
    const w = Math.max(1, ...grid.map((g) => g.length));
    const fits = grid.length <= TABLE_MAX.row && w <= TABLE_MAX.col;
    ops.set(["content", "rows"], grid.slice(0, TABLE_MAX.row).map((g) => ({ id: newId(), cells: Array.from({ length: Math.min(w, TABLE_MAX.col) }, (_, i) => cellHtml(g[i] ?? "")) })));
    setPaste("");
    setCut(!fits);
  };
  return (
    <>
      <Section>
        <InlineInput label="Caption" value={caption} onChange={setCaption} placeholder="What the table shows" hint="Read first by screen readers." />
      </Section>
      <Section title="Rows and columns">
        <div className="grid grid-cols-2 gap-2">
          <Stepper label="Rows" value={rows.length} min={1} max={TABLE_MAX.row} onDec={() => change({ on: "row", do: "remove", at: rows.length - 1 })} onInc={() => change({ on: "row", do: "insert", at: rows.length })} />
          <Stepper label="Columns" value={cols} min={1} max={TABLE_MAX.col} onDec={() => change({ on: "col", do: "remove", at: cols - 1 })} onInc={() => change({ on: "col", do: "insert", at: cols })} />
        </div>
        <p className="text-[11.5px] text-ink-3">These add and remove at the end. To change the table anywhere, point at a cell on the page (or press Alt+F10 in it) and use the buttons on the table’s edges. Cells copied from Excel or Sheets can be pasted straight into the table.</p>
        <More label="Paste from a spreadsheet">
          <TextArea label="Cells" value={paste} onChange={(v) => setPaste(v ?? "")} rows={5} mono placeholder={"Copy cells in Excel or Sheets and paste here"} />
          <button type="button" disabled={!paste.trim()} className="btn-primary h-8 px-3 text-[12.5px] disabled:opacity-40" onClick={replace}>
            Replace the table
          </button>
          {cut && <p role="status" className="text-[12px] text-ink-2">A table holds up to {TABLE_MAX.row} rows and {TABLE_MAX.col} columns; the rest was left out.</p>}
        </More>
      </Section>
      <Section title="Look">
        <Switch label="Header row" hint="The first row labels the columns." on={header !== false} onChange={setHeader} />
        {header !== false && <Seg label="Header style" value={hs ?? "plain"} onChange={setHs} options={[{ id: "plain", label: "Plain" }, { id: "brand", label: "Brand color" }]} />}
        {header !== false && <ColorInput label="Header color" path={["content", "headerColor"]} placeholder="As above" />}
        <StepSeg label="Space in the cells" field="cellPadding" usual="M" />
        <Switch label="Row labels" hint="The first column labels each row, in bold." on={rowHeaders !== false} onChange={setRowHeaders} />
        <Seg label="Text" value={align ?? "start"} onChange={setAlign} options={[{ id: "start", label: "Left" }, { id: "center", label: "Centered" }]} hint="Numbers stay right-aligned." />
        <Switch label="Sortable columns" hint="Learners sort by clicking a column heading." on={!!sortable} onChange={setSortable} />
      </Section>
    </>
  );
}
function Stepper({ label, value, min, max, onDec, onInc }: { label: string; value: number; min: number; max: number; onDec: () => void; onInc: () => void }) {
  return (
    <Field label={label}>
      <div className="flex h-9 items-center rounded-lg border border-line bg-panel">
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} className="grid h-full w-9 place-items-center text-ink-2 hover:text-ink disabled:opacity-30" onClick={onDec}>
          <Minus size={14} />
        </button>
        <span className="flex-1 text-center text-[13.5px] font-semibold tabular-nums" aria-live="polite">
          {value}
        </span>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} className="grid h-full w-9 place-items-center text-ink-2 hover:text-ink disabled:opacity-30" onClick={onInc}>
          <Plus size={14} />
        </button>
      </div>
    </Field>
  );
}

/* ------------------------------------------------------- interactive video */

const fmt = (s?: number) => (s === undefined ? "" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}${s % 1 ? (s % 1).toFixed(1).slice(1) : ""}`);
const parse = (t: string) => {
  const m = t.trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : undefined;
};
/** How long an uploaded video is, once the browser knows; undefined until then. */
function useVideoLength(src: string | undefined) {
  const [known, setKnown] = useState<{ src: string; length: number } | null>(null);
  useEffect(() => {
    if (!src) return;
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => Number.isFinite(v.duration) && setKnown({ src, length: v.duration });
    v.src = src;
    return () => {
      v.onloadedmetadata = null;
      v.removeAttribute("src");
      v.load();
    };
  }, [src]);
  return known?.src === src ? known?.length : undefined;
}
/** A moment in the video, typed as m:ss. `late` says what happens to one past the video's end. */
function TimeInput({ label, value, onChange, late }: { label: string; value?: number; onChange: (s: number) => void; late?: { length?: number; note: string } }) {
  const [text, setText] = useState<string | null>(null);
  const over = late?.length !== undefined && value !== undefined && value > late.length;
  return (
    <Field label={label} hint={over ? `The video ends at ${fmt(Math.floor(late.length!))}. ${late.note}` : undefined}>
      <input
        aria-label={label}
        className={`${inputCls} tabular-nums ${text !== null && parse(text) === undefined ? "border-red-400" : ""}`}
        value={text ?? fmt(value)}
        placeholder="0:00"
        onChange={(e) => {
          setText(e.target.value);
          const s = parse(e.target.value);
          if (s !== undefined) onChange(s);
        }}
        onBlur={() => setText(null)}
      />
    </Field>
  );
}

type Chapter = { id: string; time: number; title: string };
type IVQ = { id: string; time: number; question: string; requireCorrect: boolean; kind: string };
type Hotspot = { id: string; start: number; end: number; x: number; y: number; label: string; body: string };
type End = { id: string; label: string; action: { kind: "seek" | "lesson" | "url"; time?: number; lessonId?: string; url?: string; opens?: string } };

export function InteractiveVideoPanel() {
  const { block, ops, lessons } = usePanel();
  const c = block.content as { chapters: Chapter[]; questions: IVQ[]; hotspots: Hotspot[]; endChoices: End[]; captions: unknown[] };
  const [title, setTitle] = useField<string>("title");
  const [transcript, setTranscript] = useField<string | undefined>("transcript");
  const [skip, setSkip] = useField<boolean>("preventSkip");
  const length = useVideoLength((block.content as { src?: string }).src);
  return (
    <>
      <Section>
        <FileInput label="Video file" path={["content", "src"]} accept="video/mp4,video/webm" allowUrl={false} hint="Interactions need an uploaded MP4 or WebM, not a YouTube link." />
        <TextInput label="Title" value={title} onChange={(v) => setTitle(v ?? "")} placeholder="What the video is about" />
        <ImagePicker label="Cover picture" path={["content", "poster"]} optional />
      </Section>
      <Section title="Chapters" count={c.chapters.length}>
        <ItemList<Chapter> label="Chapters" field="chapters" noun="chapter" max={30} make={(p) => ({ id: newId(), time: p ? nextTime(p.time, 30, length) : 0, title: "" })} describe={(x) => ({ title: x.title, subtitle: fmt(x.time) })}>
          {(x, _i, path) => (
            <div className="grid grid-cols-[1fr_2fr] gap-2">
              <TimeInput label="Starts at" late={{ length, note: "This chapter is never reached." }} value={x.time} onChange={(s) => ops.set([...path, "time"], s)} />
              <TextInput label="Title" value={x.title} onChange={(v) => ops.set([...path, "title"], v ?? "")} />
            </div>
          )}
        </ItemList>
      </Section>
      <Section title="Questions" count={c.questions.length}>
        <ItemList<IVQ>
          label="Questions"
          field="questions"
          noun="question"
          max={20}
          make={(p) => ({ id: newId(), time: nextTime(p?.time ?? 0, 30, length), kind: "single", question: "", choices: [{ id: newId(), text: "", correct: true }, { id: newId(), text: "", correct: false }], answers: [], pairs: [], sequence: [], regions: [], requireCorrect: false }) as unknown as IVQ}
          describe={(q) => ({ title: plain(q.question), subtitle: `Pauses at ${fmt(q.time)}${q.requireCorrect ? " · Must answer correctly" : ""}` })}
        >
          {(q, i, path) => (
            <>
              <TimeInput label="Pause the video at" late={{ length, note: "Learners get this question when it's over." }} value={q.time} onChange={(s) => ops.set([...path, "time"], s)} />
              <Switch label="Must answer correctly to continue" on={q.requireCorrect} onChange={(v) => ops.set([...path, "requireCorrect"], v)} />
              <div className="-mx-3 border-t border-line">
                <QuestionEditor at={["questions", i]} title="Question" />
              </div>
            </>
          )}
        </ItemList>
      </Section>
      <Section title="Hotspots" count={c.hotspots.length}>
        <ItemList<Hotspot> label="Hotspots" field="hotspots" noun="hotspot" max={20} make={(p) => {
            const start = p ? nextTime(p.end, 0, length) : 0;
            return { id: newId(), start, end: Math.min(start + 5, length ?? Infinity), x: 0.5, y: 0.5, label: "", body: "" };
          }} describe={(h) => ({ title: h.label, subtitle: `${fmt(h.start)}–${fmt(h.end)}` })}>
          {(h, _i, path) => (
            <>
              <TextInput label="Label" value={h.label} onChange={(v) => ops.set([...path, "label"], v ?? "")} hint="What it points at; also its name for screen readers." />
              <RichInput label="Explanation" value={h.body} onChange={(v) => ops.set([...path, "body"], v ?? "")} />
              <div className="grid grid-cols-2 gap-2">
                <TimeInput label="Appears at" late={{ length, note: "This hotspot never appears." }} value={h.start} onChange={(s) => ops.set([...path, "start"], s)} />
                <TimeInput label="Disappears at" value={h.end} onChange={(s) => ops.set([...path, "end"], s)} />
              </div>
              <Slider label="Across" value={h.x} min={0} max={1} step={0.01} onChange={(v) => ops.set([...path, "x"], v)} format={(v) => `${Math.round(v * 100)}%`} />
              <Slider label="Down" value={h.y} min={0} max={1} step={0.01} onChange={(v) => ops.set([...path, "y"], v)} format={(v) => `${Math.round(v * 100)}%`} />
            </>
          )}
        </ItemList>
      </Section>
      <Section title="When it ends" count={c.endChoices.length}>
        <ItemList<End> label="End choices" field="endChoices" noun="choice" max={4} make={() => ({ id: newId(), label: "", action: { kind: "seek", time: 0 } })} describe={(e) => ({ title: e.label, subtitle: e.action.kind === "seek" ? `Replays from ${fmt(e.action.time ?? 0)}` : e.action.kind === "lesson" ? "Goes to a lesson" : "Opens a web page" })}>
          {(e, _i, path) => (
            <>
              <TextInput label="Button label" value={e.label} onChange={(v) => ops.set([...path, "label"], v ?? "")} />
              <Seg label="Goes to" value={e.action.kind} onChange={(k) => ops.set([...path, "action", "kind"], k)} options={[{ id: "seek", label: "A moment" }, { id: "lesson", label: "Lesson" }, { id: "url", label: "Web page" }]} />
              {e.action.kind === "seek" && <TimeInput label="Jump to" value={e.action.time ?? 0} onChange={(s) => ops.set([...path, "action", "time"], s)} />}
              {e.action.kind === "lesson" && <Select label="Lesson" value={e.action.lessonId} empty="Choose a lesson…" options={lessons.map((l, j) => ({ id: l.id, label: `${j + 1}. ${l.title}` }))} onChange={(v) => ops.set([...path, "action", "lessonId"], v)} />}
              {e.action.kind === "url" && (
                <>
                  <TextInput label="Web address" value={e.action.url} onChange={(v) => ops.set([...path, "action", "url"], v)} placeholder="https://" />
                  <OpensIn value={e.action.opens} onChange={(v) => ops.set([...path, "action", "opens"], v === "tab" ? undefined : v)} />
                </>
              )}
            </>
          )}
        </ItemList>
        {c.endChoices.length === 0 && <p className="text-[11.5px] text-ink-3">Add choices to let learners branch when the video ends.</p>}
      </Section>
      <Section title="Accessibility">
        <CaptionTracks at={["captions"]} />
        <RichInput label="Transcript" value={transcript} onChange={setTranscript} />
        <Switch label="No skipping ahead" hint="Chapters then only jump back." on={skip} onChange={setSkip} />
      </Section>
    </>
  );
}

/* ---------------------------------------------------------------- scenario */

export function ScenarioPanel() {
  const { block, ops } = usePanel();
  const c = block.content as { scenes: { id: string; label?: string }[]; characters: unknown[]; variables: unknown[]; intro?: { heading?: string; body?: string; startLabel?: string } };
  const [title, setTitle] = useField<string | undefined>("title");
  const [start, setStart] = useField<string | undefined>("start");
  const intro = useAt<{ heading?: string; body?: string; startLabel?: string } | undefined>(["content", "intro"]);
  return (
    <>
      <Section>
        <TextInput label="Title" value={title} onChange={setTitle} placeholder="Optional" />
        <HeadingLevelSelect usual="plain text" />
        <Select label="First scene" value={start} empty="The first scene in the list" options={c.scenes.map((s, i) => ({ id: s.id, label: `${i + 1}. ${s.label?.trim() || `Scene ${i + 1}`}` }))} onChange={setStart} />
        <p className="text-[12px] text-ink-3">
          {c.scenes.length} scenes · {c.characters.length} characters · {c.variables.length} variables. Build the branches in the scenario map.
        </p>
      </Section>
      <Section title="Start screen">
        {intro ? (
          <>
            <TextInput label="Heading" value={intro.heading} onChange={(v) => ops.set(["content", "intro", "heading"], v)} />
            <RichInput label="Text" value={intro.body} onChange={(v) => ops.set(["content", "intro", "body"], v)} placeholder="Set the scene: who learners are and what's at stake." />
            <ImagePicker label="Picture" path={["content", "intro", "image"]} optional />
            <TextInput label="Start button" value={intro.startLabel} onChange={(v) => ops.set(["content", "intro", "startLabel"], v)} placeholder="Begin" />
            <button type="button" className="text-[12px] font-semibold text-ink-3 hover:text-red-700" onClick={() => ops.set(["content", "intro"], undefined)}>
              Remove the start screen
            </button>
          </>
        ) : (
          <button type="button" className="text-[12.5px] font-semibold text-accent" onClick={() => ops.set(["content", "intro"], { heading: "", body: "", startLabel: "" })}>
            + Add a start screen
          </button>
        )}
      </Section>
      <Section title="Edit as lists">
        <More label="Scenes">
          <Auto field="scenes" />
        </More>
        <More label="Cast">
          <Auto field="characters" />
        </More>
        <More label="Variables">
          <Auto field="variables" />
        </More>
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ canvas */

export function CanvasPanel() {
  const { block } = usePanel();
  const c = block.content as { elements: unknown[]; triggers: unknown[]; variables: unknown[]; focusOrder?: string[] };
  const [title, setTitle] = useField<string>("title");
  const [aspect, setAspect] = useField<"16:9" | "3:2" | "4:3" | "1:1" | "4:5">("aspect");
  const [small, setSmall] = useField<"stack" | "scale">("small");
  return (
    <>
      <Section>
        <TextInput label="Title" value={title} onChange={(v) => setTitle(v ?? "")} hint="What the canvas is, for screen-reader users." />
        <p className="text-[12px] text-ink-3">
          {c.elements.length} elements · {c.triggers.length} triggers · {c.variables.length} variables. Design them in the canvas editor.
        </p>
        <p className="text-[12px] text-ink-3">
          Reading order: {c.focusOrder?.length ? "custom" : "top to bottom, left to right"}. Change it on the canvas editor&rsquo;s Reading order tab.
        </p>
      </Section>
      <Section title="Size">
        <Seg label="Shape" value={aspect ?? "16:9"} onChange={setAspect} options={[{ id: "16:9", label: "16:9" }, { id: "3:2", label: "3:2" }, { id: "4:3", label: "4:3" }, { id: "1:1", label: "1:1" }, { id: "4:5", label: "4:5" }]} />
        <Seg label="On phones" value={small ?? "stack"} onChange={setSmall} options={[{ id: "stack", label: "Stack elements" }, { id: "scale", label: "Shrink to fit" }]} />
        <More label="Tablet and phone layouts">
          <Auto field="devices" />
        </More>
      </Section>
    </>
  );
}

