"use client";

import { CanvasBlock, CanvasDeviceContext, CanvasStage } from "@courseforge/blocks/canvas";
import { RuntimeProvider } from "@courseforge/blocks";
import type { ThemeTokens } from "@courseforge/design";
import { MotionProvider } from "@courseforge/motion";
import {
  BLOCK_SCHEMAS, CANVAS_ASPECTS, CANVAS_PHONE_ASPECTS, analyzeCanvas, canvasRatio, elementName, frameOn, hiddenOn, initialCanvasState, stackedPhoneLayout,
  type BlockOf, type CanvasDevice, type CanvasElement, type CanvasTrigger,
} from "@courseforge/schema";
import {
  AlertTriangle, Monitor, Smartphone, Tablet, ArrowDown, AudioLines, Film, MoveRight, ArrowUp, ChevronsDown, ChevronsUp, Copy, Eye, EyeOff, Grid3x3, Image as ImageIcon, MousePointerClick, Pause, Play, RotateCcw, Shapes, Sparkles, Square, Trash2, Type, X,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { z } from "zod";
import { SchemaForm, type CanvasRefs, type FormOps, type JsonSchema } from "./SchemaForm";

type Content = BlockOf<"canvas">["content"];
type Frame = CanvasElement["frame"];
type Kind = CanvasElement["kind"];
type Handle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const uid = () => Math.random().toString(36).slice(2, 9);
const KIND_ICON: Record<Kind, LucideIcon> = { text: Type, image: ImageIcon, shape: Square, button: MousePointerClick, icon: Sparkles, line: MoveRight, audio: AudioLines, video: Film };
const KIND_LABEL: Record<Kind, string> = { text: "Text", image: "Image", shape: "Shape", button: "Button", icon: "Icon", line: "Line", audio: "Audio", video: "Video" };
const DEVICE_ICON: Record<CanvasDevice, LucideIcon> = { desktop: Monitor, tablet: Tablet, phone: Smartphone };
const DEVICE_LABEL: Record<CanvasDevice, string> = { desktop: "Desktop", tablet: "Tablet", phone: "Phone" };
/** How wide the stage is drawn for each device (the phone and tablet sizes people design for). */
const DEVICE_WIDTH: Record<CanvasDevice, number> = { desktop: 1040, tablet: 768, phone: 390 };
const STATE_LABEL = { hover: "Hover / focus", selected: "Selected", visited: "Visited" } as const;
const ON_LABEL: Record<CanvasTrigger["on"], string> = { click: "Click", hover: "Hover", "enter-view": "On view", time: "At", variable: "When" };
const round = (n: number, step: number) => Math.round(n / step) * step;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const tidy = (n: number) => Math.round(n * 100) / 100;

function newElement(kind: Kind, n: number): CanvasElement {
  const at = 8 + (n % 6) * 4;
  const base = {
    id: uid(), kind, text: "", textSize: "m", align: "start", valign: "start", fit: "cover", shape: "rect", surface: "none", outline: false, shadow: false, opacity: 1, hidden: false, states: {},
    entrance: { effect: "none", delay: 0, duration: 0.6 },
    line: { direction: "horizontal", dash: "solid", weight: 3, color: "text", start: "none", end: "arrow" },
    audio: "", video: "", captionsSrc: "", devices: {},
  } as const;
  switch (kind) {
    case "text":
      return { ...base, frame: { x: at, y: at, w: 40, h: 12 }, text: "<p>New text</p>" };
    case "image":
      return { ...base, frame: { x: at, y: at, w: 30, h: 40 }, image: { src: "/golden/valley.jpg", alt: "", decorative: false, focal: { x: 0.5, y: 0.5 } } };
    case "shape":
      return { ...base, frame: { x: at, y: at, w: 30, h: 26 }, surface: "raised", valign: "center" };
    case "button":
      return { ...base, frame: { x: at, y: at, w: 20, h: 11 }, text: "Button", surface: "brand", shape: "pill", align: "center", valign: "center", states: { hover: { scale: 1.04 } } };
    case "icon":
      return { ...base, frame: { x: at, y: at, w: 8, h: 14 }, icon: "star" };
    case "line":
      return { ...base, frame: { x: at, y: at + 10, w: 30, h: 6 } };
    case "audio":
      return { ...base, frame: { x: at, y: at, w: 40, h: 12 }, label: "Audio" };
    case "video":
      return { ...base, frame: { x: at, y: at, w: 48, h: 48 }, label: "Video" };
  }
}

/** What a trigger does, in a line (the triggers list). */
function describeTrigger(t: CanvasTrigger, name: (id?: string) => string): string {
  const when = t.on === "click" || t.on === "hover" ? `${ON_LABEL[t.on]} ${name(t.element)}` : t.on === "time" ? `At ${t.at ?? "?"} s` : t.on === "variable" ? "When conditions are met" : "On view";
  const what = t.actions.map((a) => a.do.replace(/-/g, " ")).join(", ");
  return `${when} → ${what}`;
}

/**
 * The custom canvas editor: the real canvas renderer with selection boxes on
 * top. Drag to move, drag the handles to resize (snapping to the grid; Alt
 * turns snapping off), arrows to nudge (Shift for bigger steps, Alt to
 * resize). Layers on the left, the selected element, triggers and canvas
 * settings on the right, and a live preview that runs the real thing.
 */
export function CanvasEditor({
  block, ops, readOnly, theme, lessons, onClose,
}: { block: BlockOf<"canvas">; ops: FormOps; readOnly: boolean; theme: ThemeTokens; lessons: { id: string; title: string }[]; onClose: () => void }) {
  const content = block.content;
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"element" | "triggers" | "canvas">("element");
  const [stateTab, setStateTab] = useState<keyof typeof STATE_LABEL>("hover");
  const [preview, setPreview] = useState(false);
  const [replay, setReplay] = useState(0);
  const [grid, setGrid] = useState(true);
  const [showProblems, setShowProblems] = useState(false);
  const [draft, setDraft] = useState<{ id: string; frame: Frame } | null>(null);
  const [device, setDevice] = useState<CanvasDevice>("desktop");
  const overlay = useRef<HTMLDivElement>(null);
  // A device without its own layout shows what learners get there today, and offers to make one.
  const hasLayout = device === "desktop" || !!content.devices?.[device];
  const ratio = canvasRatio(content, hasLayout ? device : "desktop");
  const frameOf = useCallback((e: CanvasElement) => frameOn(e, content, device), [content, device]);
  const cols = device === "phone" ? 12 : 24;
  const rows = Math.round(cols / ratio);
  const sx = 100 / cols;
  const sy = 100 / rows;

  const schemas = useMemo(() => {
    const s = z.toJSONSchema(BLOCK_SCHEMAS.canvas.shape.content, { io: "input", unrepresentable: "any" }) as JsonSchema;
    const { elements, triggers, devices: _devices, ...rest } = s.properties!;
    void _devices;
    const el = elements!.items!;
    const { frame: _f, states, entrance, id: _i, devices: _d, ...props } = el.properties!;
    void _f;
    void _i;
    void _d;
    return {
      element: { ...el, properties: props } as JsonSchema,
      look: states!.properties!.hover!,
      entrance: entrance!,
      triggers: triggers!,
      canvas: { ...s, properties: rest } as JsonSchema,
    };
  }, []);

  const index = content.elements.findIndex((e) => e.id === selected);
  const el = content.elements[index];
  // While dragging, the moving element uses the draft frame (written once, on release: one undo step).
  const shown = useMemo<Content>(
    () =>
      draft
        ? {
            ...content,
            elements: content.elements.map((e) =>
              e.id !== draft.id ? e : device === "desktop" ? { ...e, frame: draft.frame } : { ...e, devices: { ...e.devices, [device]: { ...e.devices?.[device], frame: draft.frame } } },
            ),
          }
        : content,
    [content, draft, device],
  );
  const stageState = useMemo(() => initialCanvasState(content), [content]);
  const refs: CanvasRefs = useMemo(
    () => ({ elements: content.elements.map((e, i) => ({ id: e.id, label: elementName(e, i) })), variables: content.variables.map((v) => ({ id: v.id, name: v.name })) }),
    [content],
  );
  const nameOf = useCallback((id?: string) => {
    const i = content.elements.findIndex((e) => e.id === id);
    return i < 0 ? "(no element)" : `“${elementName(content.elements[i]!, i)}”`;
  }, [content.elements]);
  const problems = useMemo(() => analyzeCanvas(content), [content]);
  /** Row titles in the triggers list: triggers, their actions and their conditions. */
  const summarize = useCallback(
    (item: unknown): string | undefined => {
      const o = item as Record<string, unknown>;
      if (!o || typeof o !== "object") return undefined;
      if ("on" in o && Array.isArray(o.actions)) return describeTrigger(o as unknown as CanvasTrigger, nameOf);
      const varName = (id: unknown) => content.variables.find((v) => v.id === id)?.name ?? "(no variable)";
      if ("do" in o) {
        const a = o as unknown as CanvasTrigger["actions"][number];
        const what = a.do.replace(/-/g, " ");
        if (a.target !== undefined || ["show", "hide", "toggle", "set-state", "toggle-selected"].includes(a.do)) return `${what} ${nameOf(a.target)}${a.state ? ` → ${a.state}` : ""}`;
        if (a.do === "set-variable" || a.do === "add-variable") return `${what}: ${varName(a.variableId)} ${a.do === "set-variable" ? "=" : "+"} ${a.value ?? 0}`;
        return what;
      }
      if ("op" in o && "variableId" in o) return `${varName(o.variableId)} ${({ gte: "≥", gt: ">", lte: "≤", lt: "<", eq: "=", neq: "≠" } as Record<string, string>)[o.op as string] ?? "="} ${o.value as number}`;
      return undefined;
    },
    [content.variables, nameOf],
  );

  const writeElements = useCallback((fn: (els: CanvasElement[]) => CanvasElement[] | void) => {
    const els = structuredClone(content.elements);
    ops.set(["content", "elements"], fn(els) ?? els);
  }, [content.elements, ops]);

  const add = (kind: Kind) => {
    const e = newElement(kind, content.elements.length);
    writeElements((els) => [...els, e]);
    setSelected(e.id);
    setTab("element");
  };
  const remove = (id: string) => {
    // Triggers that listen to it go too; actions that change it are dropped.
    ops.set(["content", "elements"], structuredClone(content.elements).filter((e) => e.id !== id));
    const triggers = structuredClone(content.triggers)
      .filter((t) => t.element !== id)
      .map((t) => ({ ...t, actions: t.actions.filter((a) => a.target !== id) }))
      .filter((t) => t.actions.length > 0);
    if (triggers.length !== content.triggers.length || triggers.some((t, i) => t.actions.length !== content.triggers[i]?.actions.length)) ops.set(["content", "triggers"], triggers);
    if (selected === id) setSelected(null);
  };
  const duplicate = (id: string) => {
    const src = content.elements.find((e) => e.id === id);
    if (!src) return;
    const copy = { ...structuredClone(src), id: uid(), name: src.name ? `${src.name} copy` : undefined, frame: { ...src.frame, x: clamp(src.frame.x + 3, 0, 100 - src.frame.w), y: clamp(src.frame.y + 3, 0, 100 - src.frame.h) } };
    // On a device layout the copy is offset there (where the author sees it).
    if (device !== "desktop" && content.devices?.[device]) {
      const f = frameOf(src);
      copy.devices = { ...copy.devices, [device]: { ...copy.devices?.[device], frame: { ...f, x: clamp(f.x + 3, 0, 100 - f.w), y: clamp(f.y + 3, 0, 100 - f.h) } } };
    }
    writeElements((els) => {
      els.splice(els.findIndex((e) => e.id === id) + 1, 0, copy);
    });
    setSelected(copy.id);
  };
  /** Layer order: +1 forward, -1 back, Infinity to the front, -Infinity to the back. */
  const restack = (id: string, by: number) => {
    const i = content.elements.findIndex((e) => e.id === id);
    const to = clamp(by === Infinity ? content.elements.length - 1 : by === -Infinity ? 0 : i + by, 0, content.elements.length - 1);
    if (i < 0 || to === i) return;
    ops.array(["content", "elements"], { move: i, to });
  };
  /** Writes the frame for the device being edited (desktop: the element's frame; others: its tweak there). */
  const setFrame = (id: string, f: Frame) => {
    const i = content.elements.findIndex((e) => e.id === id);
    if (i < 0) return;
    const frame = { x: tidy(f.x), y: tidy(f.y), w: tidy(f.w), h: tidy(f.h) };
    if (device === "desktop") return ops.set(["content", "elements", i, "frame"], frame);
    const e = content.elements[i]!;
    ops.set(["content", "elements", i, "devices"], { ...e.devices, [device]: { ...e.devices?.[device], frame } });
  };
  /** Changes this element's tweak on the device being edited (undefined values are dropped; an empty tweak goes). */
  const tweak = (i: number, patch: { frame?: Frame; hide?: boolean }) => {
    if (device === "desktop") return;
    const e = content.elements[i]!;
    const next = Object.fromEntries(Object.entries({ ...e.devices?.[device], ...patch }).filter(([, v]) => v !== undefined && v !== false));
    const devices = { ...e.devices };
    if (Object.keys(next).length) devices[device] = next;
    else delete devices[device];
    ops.set(["content", "elements", i, "devices"], devices);
  };
  /** Turns on a device layout: tablets start from the desktop layout, phones from a single stacked column. */
  const makeLayout = (d: "tablet" | "phone") => {
    if (d === "tablet") return ops.set(["content", "devices"], { ...content.devices, tablet: { aspect: content.aspect === "4:5" ? "1:1" : "4:3" } });
    const auto = stackedPhoneLayout(content);
    ops.set(["content"], {
      ...content,
      devices: { ...content.devices, phone: { aspect: auto.aspect } },
      elements: content.elements.map((e) => ({ ...e, devices: { ...e.devices, phone: auto.frames[e.id] ?? {} } })),
    });
  };
  const removeLayout = (d: "tablet" | "phone") => {
    const devices = { ...content.devices };
    delete devices[d];
    ops.set(["content"], {
      ...content,
      devices,
      elements: content.elements.map((e) => {
        const own = { ...e.devices };
        delete own[d];
        return { ...e, devices: own };
      }),
    });
  };

  /* ------------------------------------------------------- drag and resize */
  const startDrag = (e: ReactPointerEvent, id: string, handle: Handle) => {
    if (readOnly || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setSelected(id);
    setTab("element");
    const box = overlay.current!.getBoundingClientRect();
    const start = frameOf(content.elements.find((x) => x.id === id)!);
    const [x0, y0] = [e.clientX, e.clientY];
    let last = start;
    (e.target as HTMLElement).focus({ preventScroll: true });
    const move = (ev: PointerEvent) => {
      const dx = ((ev.clientX - x0) / box.width) * 100;
      const dy = ((ev.clientY - y0) / box.height) * 100;
      const snap = grid && !ev.altKey;
      const sX = (n: number) => (snap ? round(n, sx) : round(n, 0.5));
      const sY = (n: number) => (snap ? round(n, sy) : round(n, 0.5));
      let { x, y, w, h } = start;
      if (handle === "move") {
        x = clamp(sX(start.x + dx), 0, 100 - w);
        y = clamp(sY(start.y + dy), 0, 100 - h);
      } else {
        if (handle.includes("e")) w = clamp(sX(start.x + start.w + dx) - x, 2, 100 - x);
        if (handle.includes("s")) h = clamp(sY(start.y + start.h + dy) - y, 2, 100 - y);
        if (handle.includes("w")) {
          const right = start.x + start.w;
          x = clamp(sX(start.x + dx), 0, right - 2);
          w = right - x;
        }
        if (handle.includes("n")) {
          const bottom = start.y + start.h;
          y = clamp(sY(start.y + dy), 0, bottom - 2);
          h = bottom - y;
        }
      }
      last = { x, y, w, h };
      setDraft({ id, frame: last });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDraft(null);
      if (last !== start) setFrame(id, last);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onBoxKey = (e: React.KeyboardEvent, id: string) => {
    if (readOnly) return;
    const found = content.elements.find((x) => x.id === id);
    if (!found) return;
    const f = frameOf(found);
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = arrows[e.key];
    if (d) {
      e.preventDefault();
      const [kx, ky] = e.shiftKey ? [sx, sy] : [0.5, 0.5];
      if (e.altKey) setFrame(id, { ...f, w: clamp(f.w + d[0] * kx, 2, 100 - f.x), h: clamp(f.h + d[1] * ky, 2, 100 - f.y) });
      else setFrame(id, { ...f, x: clamp(f.x + d[0] * kx, 0, 100 - f.w), y: clamp(f.y + d[1] * ky, 0, 100 - f.h) });
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove(id);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
      e.preventDefault();
      duplicate(id);
    } else if (e.key === "]") restack(id, e.shiftKey ? Infinity : 1);
    else if (e.key === "[") restack(id, e.shiftKey ? -Infinity : -1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const btn = "btn-ghost h-8 border border-line px-2.5 text-[12.5px]";
  const icon = "grid size-7 place-items-center rounded text-ink-3 hover:bg-black/5 disabled:opacity-30";
  const tabBtn = (on: boolean) => `-mb-px border-b-2 px-2 pb-2 text-[13px] font-semibold ${on ? "border-accent text-ink" : "border-transparent text-ink-3"}`;
  const layers = [...content.elements].map((e, i) => ({ e, i })).reverse();
  const handles: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  const handlePos: Record<Handle, string> = { move: "", nw: "-left-1.5 -top-1.5 cursor-nwse-resize", n: "left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize", ne: "-right-1.5 -top-1.5 cursor-nesw-resize", e: "-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize", se: "-right-1.5 -bottom-1.5 cursor-nwse-resize", s: "left-1/2 -bottom-1.5 -translate-x-1/2 cursor-ns-resize", sw: "-left-1.5 -bottom-1.5 cursor-nesw-resize", w: "-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize" };

  return (
    <div role="dialog" aria-modal="true" aria-label="Canvas editor" className="fixed inset-0 z-40 grid grid-rows-[52px_1fr] bg-white">
      <header className="flex items-center gap-2 border-b border-line px-3">
        <Shapes size={17} className="text-ink-3" />
        <h2 className="mr-2 truncate text-[14px] font-bold">{content.title || "Custom canvas"}</h2>
        {!readOnly && !preview && (
          <div role="group" aria-label="Add an element" className="flex gap-1">
            {(Object.keys(KIND_LABEL) as Kind[]).map((k) => {
              const I = KIND_ICON[k];
              return (
                <button key={k} type="button" className={btn} onClick={() => add(k)} disabled={content.elements.length >= 40}>
                  <I size={14} /> {KIND_LABEL[k]}
                </button>
              );
            })}
          </div>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <div role="group" aria-label="Device layout" className="flex rounded-lg bg-black/[0.05] p-0.5">
            {(["desktop", "tablet", "phone"] as const).map((d) => {
              const I = DEVICE_ICON[d];
              const own = d === "desktop" || !!content.devices?.[d];
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={device === d}
                  title={own ? `${DEVICE_LABEL[d]} layout` : `${DEVICE_LABEL[d]}: no layout of its own yet`}
                  className={`flex h-7 items-center gap-1 rounded-md px-2 text-[12.5px] font-semibold ${device === d ? "bg-white text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
                  onClick={() => (setDevice(d), setDraft(null))}
                >
                  <I size={14} /> {DEVICE_LABEL[d]}
                  {d !== "desktop" && own && <span aria-hidden className="size-1.5 rounded-full bg-accent" />}
                </button>
              );
            })}
          </div>
          {!preview && (
            <button type="button" className={btn} aria-pressed={grid} onClick={() => setGrid((g) => !g)}>
              <Grid3x3 size={14} /> Snap to grid
            </button>
          )}
          <button type="button" className={`${btn} ${preview ? "border-accent text-accent" : ""}`} aria-pressed={preview} onClick={() => (setPreview((p) => !p), setReplay((n) => n + 1))}>
            {preview ? <Pause size={14} /> : <Play size={14} />} {preview ? "Back to editing" : "Preview"}
          </button>
          {preview && (
            <button type="button" className={btn} onClick={() => setReplay((n) => n + 1)}>
              <RotateCcw size={14} /> Restart
            </button>
          )}
          <div className="relative">
            <button type="button" className={`${btn} ${problems.length ? "border-red-300 text-red-700" : "text-emerald-700"}`} aria-expanded={showProblems} onClick={() => setShowProblems((v) => !v)}>
              <AlertTriangle size={14} /> {problems.length ? `${problems.length} problem${problems.length === 1 ? "" : "s"}` : "No problems"}
            </button>
            {showProblems && problems.length > 0 && (
              <ul className="absolute right-0 top-10 z-10 w-[360px] space-y-0.5 rounded-xl border border-line bg-white p-1.5 shadow-lg">
                {problems.map((p, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      className={`w-full rounded-md px-2 py-1.5 text-left text-[12.5px] ${p.severity === "error" ? "hover:bg-red-50" : "hover:bg-amber-50"}`}
                      onClick={() => (p.element ? (setSelected(p.element), setTab("element")) : setTab("triggers"), setPreview(false), setShowProblems(false), setDevice(p.device ?? "desktop"))}
                    >
                      {p.message}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className="btn-ghost h-8 px-2" aria-label="Close canvas editor" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
      </header>

      <div className="grid min-h-0 grid-cols-[230px_1fr_380px]">
        {/* ------------------------------------------------------------ layers */}
        <aside aria-label="Layers" className="flex min-h-0 flex-col border-r border-line">
          <h3 className="px-3 pb-1 pt-3 text-[11px] font-semibold tracking-wide text-ink-3">LAYERS · TOP FIRST</h3>
          <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1.5 pb-3">
            {layers.map(({ e, i }) => {
              const I = KIND_ICON[e.kind];
              const on = selected === e.id;
              return (
                <li key={e.id} className={`group flex items-center gap-0.5 rounded-md ${on ? "bg-accent/10" : "hover:bg-black/[0.03]"}`}>
                  <button type="button" aria-pressed={on} className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left text-[12.5px]" onClick={() => (setSelected(e.id), setTab("element"), setPreview(false))}>
                    <I size={13} className="shrink-0 text-ink-3" />
                    <span className={`truncate ${e.hidden || hiddenOn(e, content, device) ? "text-ink-3 italic" : ""}`}>{elementName(e, i)}</span>
                    {hiddenOn(e, content, device) && <span className="ml-auto shrink-0 text-[10.5px] text-ink-3">not on {device}</span>}
                  </button>
                  {!readOnly && (
                    <>
                      <button type="button" className={icon} aria-label={`${elementName(e, i)}: ${e.hidden ? "starts hidden" : "starts visible"}`} aria-pressed={e.hidden} title="Starts hidden" onClick={() => ops.set(["content", "elements", i, "hidden"], !e.hidden)}>
                        {e.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                      </button>
                      <button type="button" className={icon} aria-label={`Bring ${elementName(e, i)} forward`} disabled={i === content.elements.length - 1} onClick={() => restack(e.id, 1)}>
                        <ArrowUp size={13} />
                      </button>
                      <button type="button" className={icon} aria-label={`Send ${elementName(e, i)} back`} disabled={i === 0} onClick={() => restack(e.id, -1)}>
                        <ArrowDown size={13} />
                      </button>
                    </>
                  )}
                </li>
              );
            })}
            {content.elements.length === 0 && <li className="px-2 py-6 text-center text-[12.5px] text-ink-3">Nothing here yet: add an element from the toolbar.</li>}
          </ul>
        </aside>

        {/* ------------------------------------------------------------- stage */}
        <div className="min-h-0 overflow-auto bg-canvas px-8 py-8" onPointerDown={(e) => e.target === e.currentTarget && setSelected(null)}>
          <div className="mx-auto w-full" style={{ maxWidth: DEVICE_WIDTH[device] }}>
            {device !== "desktop" && (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] text-ink-2">
                {hasLayout ? (
                  <>
                    <span className="font-semibold text-ink">{DEVICE_LABEL[device]} layout</span>
                    <span className="text-ink-3">{device === "phone" ? "Canvases under 560 px wide" : "Screens 560 to 1024 px wide"}. Moving and resizing here changes only the {device}.</span>
                    <label className="ml-auto flex items-center gap-1.5 text-[12px] font-semibold text-ink-3">
                      Shape
                      <select
                        className="h-7 rounded-md border border-line bg-white px-1.5 text-[12.5px] text-ink"
                        value={content.devices?.[device]?.aspect}
                        disabled={readOnly}
                        onChange={(e) => ops.set(["content", "devices", device, "aspect"], e.target.value)}
                      >
                        {(device === "phone" ? CANVAS_PHONE_ASPECTS : CANVAS_ASPECTS).map((a) => (
                          <option key={a}>{a}</option>
                        ))}
                      </select>
                    </label>
                    {!readOnly && (
                      <button type="button" className={btn} onClick={() => (removeLayout(device), setPreview(false))}>
                        <Trash2 size={13} /> Remove the {device} layout
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <span>
                      {device === "phone"
                        ? content.small === "stack"
                          ? "On phones this canvas stacks its elements in reading order (shown below)."
                          : "On phones this canvas shrinks to fit (shown below)."
                        : "Tablets show the desktop layout."}{" "}
                      Make a {device} layout to place each element yourself.
                    </span>
                    {!readOnly && (
                      <button type="button" className={`${btn} ml-auto border-accent text-accent`} onClick={() => makeLayout(device)}>
                        {device === "phone" ? <Smartphone size={13} /> : <Tablet size={13} />} Make a {device} layout
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
            <div className="cf-theme overflow-hidden rounded-xl shadow-[0_1px_3px_rgb(0_0_0/0.06),0_20px_50px_-20px_rgb(0_0_0/0.18)]" data-mode={theme.mode} data-surface={block.style.surface}>
              {preview ? (
                <MotionProvider tokens={theme.motion}>
                  <RuntimeProvider courseId="canvas-preview" lessonIds={lessons.map((l) => l.id)}>
                    {/* Without a layout of its own, a phone falls back to stacking or scaling by width. */}
                    <CanvasDeviceContext.Provider value={hasLayout ? device : undefined}>
                      <CanvasBlock key={replay} block={block} />
                    </CanvasDeviceContext.Provider>
                  </RuntimeProvider>
                </MotionProvider>
              ) : !hasLayout ? (
                <CanvasStage content={content} state={stageState} edit device={device === "tablet" ? "desktop" : undefined} />
              ) : (
                <div className="relative" style={{ padding: 0 }}>
                  <CanvasStage content={shown} state={stageState} edit device={device} />
                  <div
                    ref={overlay}
                    className="absolute inset-0"
                    style={grid ? { backgroundImage: `linear-gradient(to right, rgb(61 85 232 / 0.09) 1px, transparent 1px), linear-gradient(to bottom, rgb(61 85 232 / 0.09) 1px, transparent 1px)`, backgroundSize: `${sx}% ${sy}%` } : undefined}
                    onPointerDown={(e) => e.target === e.currentTarget && setSelected(null)}
                  >
                    {shown.elements.map((e, i) => {
                      if (hiddenOn(e, shown, device)) return null;
                      const on = selected === e.id;
                      const f = frameOn(e, shown, device);
                      return (
                        <div key={e.id} className="absolute" style={{ left: `${f.x}%`, top: `${f.y}%`, width: `${f.w}%`, height: `${f.h}%`, zIndex: on ? 100 : i + 1 }}>
                          <button
                            type="button"
                            data-canvas-box={e.id}
                            aria-label={`${elementName(e, i)} (${KIND_LABEL[e.kind].toLowerCase()})`}
                            aria-pressed={on}
                            className={`absolute inset-0 rounded-[3px] outline-none ${on ? "ring-2 ring-accent" : "hover:ring-1 hover:ring-accent/60 focus-visible:ring-2 focus-visible:ring-accent/70"} ${readOnly ? "cursor-default" : "cursor-move"}`}
                            onPointerDown={(ev) => startDrag(ev, e.id, "move")}
                            onClick={() => (setSelected(e.id), setTab("element"))}
                            onKeyDown={(ev) => onBoxKey(ev, e.id)}
                          />
                          {on && !readOnly &&
                            handles.map((h) => (
                              <span key={h} aria-hidden data-handle={h} className={`absolute size-3 rounded-sm border-2 border-white bg-accent shadow ${handlePos[h]}`} onPointerDown={(ev) => startDrag(ev, e.id, h)} />
                            ))}
                          {on && draft && <span className="pointer-events-none absolute -top-6 left-0 whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-[11px] font-semibold text-white">{`${Math.round(f.x)}, ${Math.round(f.y)} · ${Math.round(f.w)} × ${Math.round(f.h)}`}</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            {!preview && hasLayout && (
              <p className="mt-3 text-center text-xs text-ink-3">
                Drag to move · drag a corner to resize · <kbd>Alt</kbd> ignores the grid · arrows nudge (<kbd>Shift</kbd> a grid step, <kbd>Alt</kbd> resizes) · <kbd>[</kbd> <kbd>]</kbd> layer order · <kbd>Del</kbd> delete
              </p>
            )}
          </div>
        </div>

        {/* -------------------------------------------------------- properties */}
        <aside aria-label="Canvas settings" className="flex min-h-0 flex-col border-l border-line">
          <div className="flex gap-1 border-b border-line px-4 pt-2" role="tablist">
            {(["element", "triggers", "canvas"] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={tabBtn(tab === t)}>
                {t === "element" ? "Element" : t === "triggers" ? `Triggers (${content.triggers.length})` : "Canvas"}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <fieldset disabled={readOnly} className="min-w-0 space-y-4">
              {tab === "element" &&
                (el ? (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className={btn} onClick={() => duplicate(el.id)}>
                        <Copy size={13} /> Duplicate
                      </button>
                      <button type="button" className={btn} onClick={() => restack(el.id, Infinity)} disabled={index === content.elements.length - 1}>
                        <ChevronsUp size={13} /> To front
                      </button>
                      <button type="button" className={btn} onClick={() => restack(el.id, -Infinity)} disabled={index === 0}>
                        <ChevronsDown size={13} /> To back
                      </button>
                      <button type="button" className={`${btn} text-red-700`} onClick={() => remove(el.id)}>
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                    {device !== "desktop" && hasLayout && (
                      <div className="space-y-1.5 rounded-lg border border-accent/30 bg-accent/[0.04] p-2.5 text-[12.5px]">
                        <p className="font-semibold text-ink">On {device}s</p>
                        <label className="flex items-center gap-2">
                          <input type="checkbox" checked={!!el.devices?.[device]?.hide} onChange={(e) => tweak(index, { hide: e.target.checked || undefined })} /> Hide on {device}s
                        </label>
                        {el.devices?.[device]?.frame && (
                          <button type="button" className={`${btn} w-full`} onClick={() => tweak(index, { frame: undefined })}>
                            <RotateCcw size={13} /> Reset to the desktop position
                          </button>
                        )}
                      </div>
                    )}
                    {!hasLayout && (
                      <p className="rounded-lg border border-dashed border-line px-3 py-2 text-[12px] text-ink-3">Make a {device} layout (above the canvas) to place this element on {device}s.</p>
                    )}
                    <fieldset className="grid grid-cols-4 gap-1.5" disabled={!hasLayout || hiddenOn(el, content, device)}>
                      <legend className="mb-1 text-[12px] font-semibold text-ink-2">Position and size{device === "desktop" ? "" : ` on ${device}s`} (% of the canvas)</legend>
                      {(["x", "y", "w", "h"] as const).map((k) => (
                        <label key={k} className="text-[11px] font-semibold text-ink-3">
                          {({ x: "Left", y: "Top", w: "Width", h: "Height" })[k]}
                          <input
                            type="number"
                            step={0.5}
                            min={k === "w" || k === "h" ? 1 : 0}
                            max={100}
                            className="mt-0.5 h-8 w-full rounded-md border border-line bg-white px-1.5 text-[13px] text-ink"
                            value={tidy(frameOf(el)[k])}
                            onChange={(e) => e.target.value !== "" && setFrame(el.id, { ...frameOf(el), [k]: clamp(Number(e.target.value), k === "w" || k === "h" ? 1 : 0, 100) })}
                          />
                        </label>
                      ))}
                    </fieldset>
                    <SchemaForm key={el.id} schema={schemas.element} value={el} path={["content", "elements", index]} ops={ops} lessons={lessons} canvas={refs} blockType="canvas" />
                    <section className="space-y-2 rounded-lg border border-line p-2.5">
                      <h3 className="text-[12px] font-semibold text-ink-2">States</h3>
                      <div role="tablist" aria-label="State" className="flex rounded-lg bg-black/[0.05] p-0.5">
                        {(Object.keys(STATE_LABEL) as (keyof typeof STATE_LABEL)[]).map((s) => (
                          <button key={s} type="button" role="tab" aria-selected={stateTab === s} onClick={() => setStateTab(s)} className={`h-7 flex-1 rounded-md text-[12px] font-semibold ${stateTab === s ? "bg-white text-ink shadow-sm" : "text-ink-2"}`}>
                            {STATE_LABEL[s]}
                            {el.states[s] ? " •" : ""}
                          </button>
                        ))}
                      </div>
                      <p className="text-[11.5px] text-ink-3">Only what you set here changes; everything else keeps the normal look.</p>
                      <SchemaForm key={`${el.id}:${stateTab}`} schema={schemas.look} value={el.states[stateTab] ?? {}} path={["content", "elements", index, "states", stateTab]} ops={ops} canvas={refs} blockType="canvas" />
                      {el.states[stateTab] && (
                        <button type="button" className={`${btn} w-full`} onClick={() => ops.set(["content", "elements", index, "states", stateTab], undefined)}>
                          Clear the {STATE_LABEL[stateTab].toLowerCase()} look
                        </button>
                      )}
                    </section>
                    <section className="space-y-2 rounded-lg border border-line p-2.5">
                      <h3 className="text-[12px] font-semibold text-ink-2">Entrance (timeline)</h3>
                      <SchemaForm key={`${el.id}:entrance`} schema={schemas.entrance} value={el.entrance} path={["content", "elements", index, "entrance"]} ops={ops} blockType="canvas" />
                    </section>
                    <TriggerShortcuts el={el} content={content} ops={ops} nameOf={nameOf} onOpen={() => setTab("triggers")} />
                  </>
                ) : (
                  <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-[13px] text-ink-3">Select an element on the canvas or in the layers list.</p>
                ))}
              {tab === "triggers" && (
                <>
                  <p className="text-[12px] leading-snug text-ink-3">
                    A trigger says <em>when</em> (a click, hover, the canvas coming into view, a moment on the timeline, or variables reaching a value) and <em>what happens</em>. Conditions are checked at the moment it fires.
                  </p>
                  <SchemaForm schema={{ type: "object", properties: { triggers: schemas.triggers } }} value={content} path={["content"]} ops={ops} lessons={lessons} canvas={refs} blockType="canvas" summarize={summarize} />
                </>
              )}
              {tab === "canvas" && <SchemaForm schema={schemas.canvas} value={content} path={["content"]} ops={ops} canvas={refs} blockType="canvas" />}
            </fieldset>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** The selected element's triggers, and a one-click way to add a click trigger for it. */
function TriggerShortcuts({ el, content, ops, nameOf, onOpen }: { el: CanvasElement; content: Content; ops: FormOps; nameOf: (id?: string) => string; onOpen: () => void }) {
  const mine = content.triggers.filter((t) => t.element === el.id || t.actions.some((a) => a.target === el.id));
  return (
    <section className="space-y-2 rounded-lg border border-line p-2.5">
      <h3 className="text-[12px] font-semibold text-ink-2">Triggers using this element</h3>
      {mine.length ? (
        <ul className="space-y-1 text-[12px] text-ink-2">
          {mine.map((t) => (
            <li key={t.id}>{describeTrigger(t, nameOf)}</li>
          ))}
        </ul>
      ) : (
        <p className="text-[12px] text-ink-3">None yet.</p>
      )}
      <div className="flex gap-1.5">
        <button
          type="button"
          className="btn-ghost h-8 flex-1 border border-line px-2 text-[12.5px]"
          onClick={() => {
            ops.array(["content", "triggers"], { insert: { id: uid(), on: "click", element: el.id, when: [], actions: [{ do: "show" }] } });
            onOpen();
          }}
        >
          <MousePointerClick size={13} /> Add a click trigger
        </button>
        <button type="button" className="btn-ghost h-8 border border-line px-2 text-[12.5px]" onClick={onOpen}>
          All triggers
        </button>
      </div>
    </section>
  );
}
