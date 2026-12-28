"use client";

import { CanvasBlock, CanvasDeviceContext, CanvasStage } from "@carmia/blocks/canvas";
import { RuntimeProvider } from "@carmia/blocks";
import type { ThemeTokens } from "@carmia/design";
import { MotionProvider } from "@carmia/motion";
import { analyzeCanvas, canvasRatio, cleanFocusOrder, elementName, frameOn, hiddenOn, initialCanvasState, readingOrderInfo, stackedPhoneLayout, type BlockOf, type CanvasDevice, type CanvasElement } from "@carmia/schema";
import { AlertTriangle, ChevronLeft, ChevronRight, Grid3x3, Layers, Pause, Play, RotateCcw, Settings2, Shapes, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { SchemaForm, type CanvasRefs, type FormOps } from "./SchemaForm";
import { canvasFormSchemas, clamp, DEVICE_ICON, DEVICE_LABEL, DEVICE_WIDTH, KIND_ICON, KIND_LABEL, newElement, round, summarizeTriggerItem, tidy, uid, type Content, type Frame, type Handle, type Kind, type StateName } from "./canvas/canvas-model";
import { btn, DeviceLayoutBar, ElementPanel } from "./canvas/CanvasPanels";
import { CanvasSidePanel, type SideTab } from "./canvas/CanvasReadingOrder";
import { WIDE } from "./use-course-doc";
import { useDialog } from "../use-dialog";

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
  const [stateTab, setStateTab] = useState<StateName>("hover");
  const [preview, setPreview] = useState(false);
  const [replay, setReplay] = useState(0);
  const [grid, setGrid] = useState(true);
  const [showProblems, setShowProblems] = useState(false);
  const [draft, setDraft] = useState<{ id: string; frame: Frame } | null>(null);
  const [device, setDevice] = useState<CanvasDevice>("desktop");
  const [sideTab, setSideTab] = useState<SideTab>("layers");
  /** Under 1024 px the side panels are sheets over the canvas, opened one at a time. */
  const [sheet, setSheet] = useState<"layers" | "settings" | null>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const toolbar = useToolbarScroll();
  // A device without its own layout shows what learners get there today, and offers to make one.
  const hasLayout = device === "desktop" || !!content.devices?.[device];
  const ratio = canvasRatio(content, hasLayout ? device : "desktop");
  const frameOf = useCallback((e: CanvasElement) => frameOn(e, content, device), [content, device]);
  const cols = device === "phone" ? 12 : 24;
  const rows = Math.round(cols / ratio);
  const sx = 100 / cols;
  const sy = 100 / rows;

  const schemas = useMemo(canvasFormSchemas, []);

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
  /** Reading-order numbers, shown on the stage while the Reading order tab is open. */
  const readNumber = useMemo(() => (sideTab === "order" ? new Map(readingOrderInfo(content).items.map((x, i) => [x.element.id, i + 1])) : null), [content, sideTab]);
  /** Row titles in the triggers list: triggers, their actions and their conditions. */
  const summarize = useCallback((item: unknown) => summarizeTriggerItem(item, nameOf, content.variables), [content.variables, nameOf]);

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
    // A custom reading order forgets it too.
    if (content.focusOrder?.includes(id)) ops.set(["content", "focusOrder"], cleanFocusOrder(content.focusOrder.filter((x) => x !== id), content.elements));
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
    // In a custom reading order the copy is read right after the original.
    if (content.focusOrder?.length) {
      const order = readingOrderInfo(content).items.map((x) => x.element.id);
      const at = order.indexOf(id);
      if (at >= 0) ops.set(["content", "focusOrder"], [...order.slice(0, at + 1), copy.id, ...order.slice(at + 1)]);
    }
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

  const box = useDialog(undefined, { panel: true });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (sheet && !matchMedia(WIDE).matches) {
        setSheet(null);
        document.querySelector<HTMLElement>(`[data-sheet-toggle="${sheet}"]`)?.focus();
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, sheet]);
  // An opened sheet takes focus (its close button), so keyboard and screen reader users land in it.
  useEffect(() => {
    if (sheet) document.querySelector<HTMLElement>(`[data-canvas-sheet="${sheet}"] [data-sheet-close]`)?.focus({ preventScroll: true });
  }, [sheet]);

  const tabBtn = (on: boolean) => `-mb-px border-b-2 px-2 pb-2 text-[13px] font-semibold ${on ? "border-accent text-ink" : "border-transparent text-ink-3"}`;
  const handles: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  const handlePos: Record<Handle, string> = { move: "", nw: "-left-1.5 -top-1.5 cursor-nwse-resize", n: "left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize", ne: "-right-1.5 -top-1.5 cursor-nesw-resize", e: "-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize", se: "-right-1.5 -bottom-1.5 cursor-nwse-resize", s: "left-1/2 -bottom-1.5 -translate-x-1/2 cursor-ns-resize", sw: "-left-1.5 -bottom-1.5 cursor-nesw-resize", w: "-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize" };

  return (
    <div ref={box} role="dialog" aria-modal="true" aria-label="Canvas editor" className="outline-none fixed inset-0 z-40 grid grid-rows-[52px_auto_1fr] bg-panel lg:grid-rows-[52px_1fr]">
      <header className="relative flex min-w-0 items-center gap-2 border-b border-line pl-3 pr-2 lg:pr-3">
        <Shapes size={17} className="shrink-0 text-ink-3 max-sm:hidden" />
        <h2 className="mr-1 min-w-0 max-w-[34%] shrink-0 truncate text-[14px] font-bold lg:mr-2 lg:max-w-[40%]">{content.title || "Custom canvas"}</h2>
        {/* The toolbar scrolls sideways when it doesn't fit (phones, narrow windows), with fades and arrows that show there's more. */}
        <div className="relative flex min-w-0 flex-1 items-center self-stretch">
          {toolbar.left && (
            <button type="button" tabIndex={-1} aria-hidden className="absolute inset-y-0 left-0 z-10 flex w-9 items-center justify-start bg-gradient-to-r from-panel from-40% to-transparent text-ink-2" onClick={() => toolbar.by(-1)}>
              <ChevronLeft size={16} />
            </button>
          )}
          <div ref={toolbar.ref} data-toolbar-scroll className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overscroll-x-contain py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {!readOnly && !preview && (
              <div role="group" aria-label="Add an element" className="flex shrink-0 gap-1">
                {(Object.keys(KIND_LABEL) as Kind[]).map((k) => {
                  const I = KIND_ICON[k];
                  return (
                    <button key={k} type="button" className={`${btn} shrink-0`} title={`Add ${KIND_LABEL[k].toLowerCase()}`} onClick={() => add(k)} disabled={content.elements.length >= 40}>
                      <I size={14} /> <span className="max-lg:sr-only">{KIND_LABEL[k]}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-1.5 pl-1.5">
              <div role="group" aria-label="Device layout" className="flex shrink-0 rounded-lg bg-shade/[0.05] p-0.5">
                {(["desktop", "tablet", "phone"] as const).map((d) => {
                  const I = DEVICE_ICON[d];
                  const own = d === "desktop" || !!content.devices?.[d];
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={device === d}
                      title={own ? `${DEVICE_LABEL[d]} layout` : `${DEVICE_LABEL[d]}: no layout of its own yet`}
                      className={`flex h-7 items-center gap-1 rounded-md px-2 text-[12.5px] font-semibold ${device === d ? "bg-raised text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
                      onClick={() => (setDevice(d), setDraft(null))}
                    >
                      <I size={14} /> <span className="max-lg:sr-only">{DEVICE_LABEL[d]}</span>
                      {d !== "desktop" && own && <span aria-hidden className="size-1.5 rounded-full bg-accent" />}
                    </button>
                  );
                })}
              </div>
              {!preview && (
                <button type="button" className={`${btn} shrink-0 whitespace-nowrap`} aria-pressed={grid} onClick={() => setGrid((g) => !g)}>
                  <Grid3x3 size={14} /> Snap to grid
                </button>
              )}
              <button type="button" className={`${btn} shrink-0 whitespace-nowrap ${preview ? "border-accent text-accent" : ""}`} aria-pressed={preview} onClick={() => (setPreview((p) => !p), setReplay((n) => n + 1))}>
                {preview ? <Pause size={14} /> : <Play size={14} />} {preview ? "Back to editing" : "Preview"}
              </button>
              {preview && (
                <button type="button" className={`${btn} shrink-0`} onClick={() => setReplay((n) => n + 1)}>
                  <RotateCcw size={14} /> Restart
                </button>
              )}
              <button type="button" className={`${btn} shrink-0 whitespace-nowrap ${problems.length ? "border-red-300 text-red-700" : "text-emerald-700"}`} aria-expanded={showProblems} onClick={() => setShowProblems((v) => !v)}>
                <AlertTriangle size={14} /> {problems.length ? `${problems.length} problem${problems.length === 1 ? "" : "s"}` : "No problems"}
              </button>
            </div>
          </div>
          {toolbar.right && (
            <button type="button" tabIndex={-1} aria-hidden className="absolute inset-y-0 right-0 z-10 flex w-9 items-center justify-end bg-gradient-to-l from-panel from-40% to-transparent text-ink-2" onClick={() => toolbar.by(1)}>
              <ChevronRight size={16} />
            </button>
          )}
        </div>
        {/* Outside the scrolling toolbar, so it isn't clipped by it. */}
        {showProblems && problems.length > 0 && (
          <ul className="absolute right-2 top-full z-30 mt-1 w-[min(360px,calc(100vw-16px))] space-y-0.5 rounded-xl border border-line bg-panel p-1.5 shadow-lg">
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
        <button type="button" className="btn-ghost h-8 shrink-0 px-2" aria-label="Close canvas editor" onClick={onClose}>
          <X size={17} />
        </button>
      </header>

      {/* Under 1024 px: the side panels open as sheets from here. */}
      <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 lg:hidden">
        <button type="button" data-sheet-toggle="layers" className={btn} aria-expanded={sheet === "layers"} aria-controls="canvas-sheet-layers" onClick={() => setSheet((v) => (v === "layers" ? null : "layers"))}>
          <Layers size={14} /> Layers
        </button>
        <button type="button" data-sheet-toggle="settings" className={`${btn} min-w-0`} aria-expanded={sheet === "settings"} aria-controls="canvas-sheet-settings" onClick={() => setSheet((v) => (v === "settings" ? null : "settings"))}>
          <Settings2 size={14} className="shrink-0" /> <span className="truncate">{el ? `Settings: ${elementName(el, index)}` : "Settings"}</span>
        </button>
      </div>

      <div className="grid min-h-0 grid-cols-1 lg:grid-cols-[230px_1fr_380px]">
        {sheet && <div aria-hidden className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setSheet(null)} />}
        {/* ------------------------------------------------------------ layers */}
        <div id="canvas-sheet-layers" data-canvas-sheet="layers" className={`flex min-h-0 flex-col *:min-h-0 *:flex-1 max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 max-lg:w-[min(320px,86vw)] max-lg:bg-panel max-lg:shadow-2xl ${sheet === "layers" ? "" : "max-lg:hidden"}`}>
          <div className="flex flex-none! items-center justify-between border-b border-line py-1 pl-3 pr-1.5 lg:hidden">
            <span className="text-[13px] font-semibold">Layers and reading order</span>
            <button type="button" data-sheet-close className="btn-ghost h-8 w-8 p-0" aria-label="Close layers" onClick={() => setSheet(null)}>
              <X size={16} />
            </button>
          </div>
          <CanvasSidePanel tab={sideTab} setTab={setSideTab} content={content} device={device} selected={selected} readOnly={readOnly} ops={ops} onSelect={(id) => (setSelected(id), setTab("element"), setPreview(false), setSheet(null))} restack={restack} />
        </div>

        {/* ------------------------------------------------------------- stage */}
        <div className="isolate min-h-0 overflow-auto bg-canvas px-3 py-4 sm:px-8 sm:py-8" onPointerDown={(e) => e.target === e.currentTarget && setSelected(null)}>
          <div className="mx-auto w-full" style={{ maxWidth: DEVICE_WIDTH[device] }}>
            {device !== "desktop" && <DeviceLayoutBar content={content} device={device} hasLayout={hasLayout} readOnly={readOnly} ops={ops} makeLayout={() => makeLayout(device)} removeLayout={() => (removeLayout(device), setPreview(false))} />}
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
                            className={`absolute inset-0 rounded-[3px] outline-none ${on ? "touch-none ring-2 ring-accent" : "hover:ring-1 hover:ring-accent/60 focus-visible:ring-2 focus-visible:ring-accent/70"} ${readOnly ? "cursor-default" : "cursor-move"}`}
                            onPointerDown={(ev) => startDrag(ev, e.id, "move")}
                            onClick={() => (setSelected(e.id), setTab("element"))}
                            onKeyDown={(ev) => onBoxKey(ev, e.id)}
                          />
                          {on && !readOnly &&
                            handles.map((h) => (
                              <span key={h} aria-hidden data-handle={h} className={`absolute size-3 touch-none rounded-sm border-2 border-white bg-accent shadow before:absolute before:-inset-2 before:content-[''] ${handlePos[h]}`} onPointerDown={(ev) => startDrag(ev, e.id, h)} />
                            ))}
                          {readNumber?.has(e.id) && (
                            // Just outside the element's corner so it doesn't cover its first words; inside it at the stage's edge, where outside would be cut off.
                            <span aria-hidden data-read-number className={`pointer-events-none absolute ${f.x < 3 || f.y < 4 ? "left-1 top-1" : "-left-4 -top-4"} grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[10.5px] font-bold tabular-nums text-panel shadow`}>
                              {readNumber.get(e.id)}
                            </span>
                          )}
                          {on && draft && <span className="pointer-events-none absolute -top-6 left-0 whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-[11px] font-semibold text-panel">{`${Math.round(f.x)}, ${Math.round(f.y)} · ${Math.round(f.w)} × ${Math.round(f.h)}`}</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            {!preview && hasLayout && (
              <p className="mt-3 text-center text-xs text-ink-3 lg:hidden">Tap an element to select it, then drag it or its corners. Its settings are under Settings.</p>
            )}
            {!preview && hasLayout && (
              <p className="mt-3 text-center text-xs text-ink-3 max-lg:hidden">
                Drag to move · drag a corner to resize · <kbd>Alt</kbd> ignores the grid · arrows nudge (<kbd>Shift</kbd> a grid step, <kbd>Alt</kbd> resizes) · <kbd>[</kbd> <kbd>]</kbd> layer order · <kbd>Del</kbd> delete
              </p>
            )}
          </div>
        </div>

        {/* -------------------------------------------------------- properties */}
        <aside
          id="canvas-sheet-settings"
          data-canvas-sheet="settings"
          aria-label="Canvas settings"
          className={`flex min-h-0 flex-col border-l border-line max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-50 max-lg:max-h-[72dvh] max-lg:min-h-[45dvh] max-lg:rounded-t-2xl max-lg:border-l-0 max-lg:bg-panel max-lg:shadow-[0_-20px_50px_-12px_rgb(0_0_0/0.3)] ${sheet === "settings" ? "" : "max-lg:hidden"}`}
        >
          <div className="flex items-center gap-1 border-b border-line pl-4 pr-1.5 pt-2" role="tablist">
            {(["element", "triggers", "canvas"] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={tabBtn(tab === t)}>
                {t === "element" ? "Element" : t === "triggers" ? `Triggers (${content.triggers.length})` : "Canvas"}
              </button>
            ))}
            <button type="button" data-sheet-close className="btn-ghost -mt-1.5 ml-auto h-8 w-8 p-0 lg:hidden" aria-label="Close settings" onClick={() => setSheet(null)}>
              <X size={16} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <fieldset disabled={readOnly} className="min-w-0 space-y-4">
              {tab === "element" &&
                (el ? (
                  <ElementPanel
                    el={el}
                    index={index}
                    content={content}
                    device={device}
                    hasLayout={hasLayout}
                    schemas={schemas}
                    ops={ops}
                    lessons={lessons}
                    refs={refs}
                    stateTab={stateTab}
                    setStateTab={setStateTab}
                    nameOf={nameOf}
                    frameOf={frameOf}
                    setFrame={setFrame}
                    tweak={tweak}
                    duplicate={duplicate}
                    restack={restack}
                    remove={remove}
                    onOpenTriggers={() => setTab("triggers")}
                  />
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

/** A sideways-scrolling toolbar: whether there's more to either side, and a way to scroll there. */
function useToolbarScroll() {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setMore((m) => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      return m.left === left && m.right === right ? m : { left, right };
    });
    check();
    el.addEventListener("scroll", check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    return () => (el.removeEventListener("scroll", check), ro.disconnect());
  }, []);
  const by = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.7, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return { ref, ...more, by };
}
