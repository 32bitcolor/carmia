"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, BringToFront, Copy, Crop, Droplets, EyeOff, Highlighter, ListOrdered, Loader2, MessageSquare, Minus, MousePointer2, Move, MoveUpRight, Pencil, Redo2, Square, Circle, Focus, Trash2, Type, Undo2, type LucideIcon } from "lucide-react";
import { DEFAULT_FONT, fontFaces, frameOf, LINE, markupInner, renumber, textOn, unit, type Markup, type Shape } from "@/lib/image-markup";
import type { EditKit } from "@/lib/image-edit";
import { handles, hasText, isBox, isLine, make, moveBy, newId, pull, resizeBox, strokeOf, textOf, type Style, type Tool, growBy, makeInMiddle } from "./tools";

const TOOLS: { id: Tool; label: string; key: string; icon: LucideIcon; hint: string }[] = [
  { id: "select", label: "Select", key: "V", icon: MousePointer2, hint: "Click something to change or move it" },
  { id: "arrow", label: "Arrow", key: "A", icon: MoveUpRight, hint: "Drag from the tail to the point, or click each. Shift keeps it straight" },
  { id: "callout", label: "Callout", key: "C", icon: MessageSquare, hint: "Drag from what it points at to where the words go" },
  { id: "text", label: "Text", key: "T", icon: Type, hint: "Click where the words go, and type" },
  { id: "step", label: "Step number", key: "N", icon: ListOrdered, hint: "Click to place 1, then 2, 3…" },
  { id: "rect", label: "Box", key: "R", icon: Square, hint: "Drag around something. Shift makes a square" },
  { id: "ellipse", label: "Circle", key: "O", icon: Circle, hint: "Drag around something. Shift makes a circle" },
  { id: "highlight", label: "Highlight", key: "H", icon: Highlighter, hint: "Drag over words to highlight them" },
  { id: "spotlight", label: "Spotlight", key: "S", icon: Focus, hint: "Drag over what matters: everything else dims" },
  { id: "line", label: "Line", key: "L", icon: Minus, hint: "Drag from end to end, or click each. Shift keeps it straight" },
  { id: "pen", label: "Pen", key: "P", icon: Pencil, hint: "Draw freehand" },
  { id: "blur", label: "Blur", key: "B", icon: Droplets, hint: "Drag over something to soften it. For private details, use Redact" },
  { id: "redact", label: "Redact", key: "X", icon: EyeOff, hint: "Drag over private details to cover them completely" },
  { id: "crop", label: "Crop", key: "K", icon: Crop, hint: "Drag an edge to what you want to keep, or click it and then where it goes" },
];
const NEUTRALS = ["#e11d48", "#f59e0b", "#fde047", "#111827", "#ffffff"];
/** Neutral colors when there's no brand kit. */
const PLAIN = ["#e11d48", "#2563eb", "#16a34a", "#f59e0b", "#fde047", "#111827", "#ffffff"];

type Pt = [number, number];
type Drag =
  | { kind: "draw"; from: Pt; to: Pt; even: boolean }
  | { kind: "pen"; points: Pt[] }
  | { kind: "move"; id: string; from: Pt; shape: Shape; moved: boolean }
  | { kind: "pull"; id: string; handle: string; from: Pt; shape: Shape; moved: boolean }
  | { kind: "crop"; handle: string; start: { x: number; y: number; w: number; h: number }; from: Pt; moved: boolean }
  | { kind: "place" };
/** What the next click places: dragging is never the only way (WCAG 2.5.7). */
type Placing = { what: "line"; from: Pt } | { what: "handle"; handle: string } | { what: "move"; from: Pt };

export function ImageEditor({ imageKey, name, baseSrc, initial, courses, kits }: { imageKey: string; name: string; baseSrc: string; initial: Markup; courses: number; kits: EditKit[] }) {
  const router = useRouter();
  const first = kits.find((k) => k.id === initial.kitId) ?? kits.find((k) => k.isDefault) ?? kits[0] ?? null;
  const [kitId, setKitId] = useState(first?.id ?? "");
  const kit = kits.find((k) => k.id === kitId) ?? null;
  const [hist, setHist] = useState<{ past: Markup[]; now: Markup; next: Markup[] }>(() => ({ past: [], now: initial.font || !first ? initial : { ...initial, font: first.font, kitId: first.id }, next: [] }));
  const doc = hist.now;
  const [tool, setTool] = useState<Tool>(initial.shapes.length ? "select" : "arrow");
  const [sel, setSel] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [live, setLive] = useState<Markup | null>(null); // while dragging or placing
  const [placing, setPlacing] = useState<Placing | null>(null);
  const [style, setStyle] = useState<Style>({ color: first?.colors[0] ?? PLAIN[0]!, weight: 1, textSize: 1, bold: true, fill: false });
  const [busy, setBusy] = useState<"replace" | "copy" | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ key: string; src: string; name: string; courses: number; skipped: number; mode: string } | null>(null);
  const [say, setSay] = useState("");
  const area = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);

  const shown = live ?? doc;
  const dirty = hist.past.length > 0;
  const settle = useCallback(() => (setPlacing(null), setLive(null)), []);
  const commit = useCallback((m: Markup) => (settle(), setHist((h) => ({ past: [...h.past.slice(-199), h.now], now: m, next: [] }))), [settle]);
  const undo = () => (settle(), setEditing(null), setHist((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, next: [h.now, ...h.next] } : h)));
  const redo = () => (settle(), setEditing(null), setHist((h) => (h.next.length ? { past: [...h.past, h.now], now: h.next[0]!, next: h.next.slice(1) } : h)));
  const selected = doc.shapes.find((s) => s.id === sel) ?? null;
  const change = (s: Shape) => commit({ ...doc, shapes: doc.shapes.map((x) => (x.id === s.id ? s : x)) });
  const remove = (id: string) => {
    commit({ ...doc, shapes: renumber(doc.shapes.filter((s) => s.id !== id)) });
    setSel(null);
    setSay("Deleted");
  };
  const duplicate = (s: Shape) => {
    const d = unit(doc) * 20;
    const copy = { ...moveBy(s, d, d), id: newId(), ...(s.type === "step" ? { n: Math.max(...doc.shapes.map((x) => (x.type === "step" ? x.n : 0))) + 1 } : {}) } as Shape;
    commit({ ...doc, shapes: [...doc.shapes, copy] });
    setSel(copy.id);
  };

  /* ---- layout: the picture fitted to the space; while cropping, all of it shows */
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoom({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cropping = tool === "crop";
  const frame = cropping ? { x: 0, y: 0, w: doc.width, h: doc.height } : frameOf(shown);
  const scale = room.w ? Math.min(2, (room.w - 48) / frame.w, (room.h - 48) / frame.h) : 0;
  const at = (e: { clientX: number; clientY: number }): Pt => {
    const r = svg.current!.getBoundingClientRect();
    return [frame.x + ((e.clientX - r.left) * frame.w) / r.width, frame.y + ((e.clientY - r.top) * frame.h) / r.height];
  };

  /* ---- what's drawn */
  const drawn = useMemo(() => (editing ? { ...shown, shapes: shown.shapes.map((s) => (s.id === editing && s.type === "text" ? { ...s, text: "" } : s)) } : shown), [shown, editing]);
  const inner = useMemo(() => markupInner(drawn, baseSrc), [drawn, baseSrc]);
  const faces = useMemo(() => [...kits.map((k) => k.font), ...(doc.font ? [doc.font] : []), DEFAULT_FONT].map((f) => fontFaces(f)).join(""), [kits, doc.font]);

  // Done typing: the keyboard goes back to the picture.
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing && (document.activeElement === document.body || !document.activeElement)) svg.current?.focus({ preventScroll: true });
    wasEditing.current = !!editing;
  }, [editing]);

  /* ---- the selection's box, measured (text is as tall as its words) */
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const shownSel = shown.shapes.find((s) => s.id === sel) ?? null;
  useLayoutEffect(() => {
    if (!shownSel || !svg.current) return setBox(null);
    if (isBox(shownSel)) return setBox({ x: shownSel.x, y: shownSel.y, w: shownSel.w, h: shownSel.h });
    if (shownSel.type === "step") return setBox({ x: shownSel.x - shownSel.size / 2, y: shownSel.y - shownSel.size / 2, w: shownSel.size, h: shownSel.size });
    if (hasText(shownSel)) {
      const el = svg.current.querySelector(`[data-id="${shownSel.id}"] [data-text]`);
      const h = el ? el.getBoundingClientRect().height / (scale || 1) : shownSel.size * LINE;
      return setBox({ x: shownSel.x, y: shownSel.y, w: shownSel.w, h });
    }
    const pts: Pt[] = isLine(shownSel) ? [[shownSel.x1, shownSel.y1], [shownSel.x2, shownSel.y2]] : shownSel.type === "pen" ? shownSel.points : [];
    const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
    setBox({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
  }, [shownSel, scale, inner]);

  // Choosing something else, or typing, drops what was being placed.
  useEffect(settle, [sel, tool, editing, settle]);

  /* ---- pointer */
  const pick = (e: React.PointerEvent) => (e.target as Element).closest?.("[data-id]")?.getAttribute("data-id") ?? null;
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || busy) return;
    if (editing) return setEditing(null);
    e.preventDefault();
    svg.current!.focus({ preventScroll: true });
    svg.current!.setPointerCapture(e.pointerId);
    const p = at(e);
    const handle = (e.target as Element).getAttribute?.("data-handle");
    if (placing) return (setDrag({ kind: "place" }), setLive(placed(placing, p, e.shiftKey)));
    if (cropping) return setDrag({ kind: "crop", handle: handle ?? "move", start: frameOf(doc), from: p, moved: false });
    if (handle && selected) return setDrag({ kind: "pull", id: selected.id, handle, from: p, shape: selected, moved: false });
    if (tool === "select") {
      const id = pick(e);
      setSel(id);
      const s = doc.shapes.find((x) => x.id === id);
      if (s) setDrag({ kind: "move", id: s.id, from: p, shape: s, moved: false });
      return;
    }
    setSel(null);
    setDrag(tool === "pen" ? { kind: "pen", points: [p] } : { kind: "draw", from: p, to: p, even: e.shiftKey });
  };
  /** The crop with one of its handles, or all of it, at a point. */
  const cropAt = (s: { x: number; y: number; w: number; h: number }, handle: string, p: Pt, from: Pt): Markup => {
    const c =
      handle === "move"
        ? { ...s, x: Math.max(0, Math.min(doc.width - s.w, s.x + p[0] - from[0])), y: Math.max(0, Math.min(doc.height - s.h, s.y + p[1] - from[1])) }
        : resizeBox(s, handle, Math.max(0, Math.min(doc.width, p[0])), Math.max(0, Math.min(doc.height, p[1])));
    return { ...doc, crop: { x: Math.round(c.x), y: Math.round(c.y), w: Math.max(16, Math.round(c.w)), h: Math.max(16, Math.round(c.h)) } };
  };
  const whole = (m: Markup): Markup => (m.crop && m.crop.w >= doc.width && m.crop.h >= doc.height ? { ...m, crop: null } : m);
  /** The picture once what's being placed is put at a point; null when that makes nothing (both ends in one place). */
  const placed = (w: Placing, p: Pt, even: boolean): Markup | null => {
    if (w.what === "line") {
      const s = make(tool, doc, styleFor(tool), w.from, p, { even });
      return s && { ...doc, shapes: [...doc.shapes, s] };
    }
    if (cropping) {
      const c = frameOf(doc);
      return cropAt(c, w.what === "move" ? "move" : w.handle, p, w.what === "move" ? w.from : p);
    }
    if (!selected) return null;
    const s = w.what === "handle" ? pull(selected, w.handle, p[0], p[1], even) : moveBy(selected, p[0] - w.from[0], p[1] - w.from[1], false);
    return { ...doc, shapes: doc.shapes.map((x) => (x.id === selected.id ? s : x)) };
  };
  /** The picture with a mark or the crop dragged to a point. */
  const dragged = (d: Extract<Drag, { kind: "move" | "pull" | "crop" }>, p: Pt, even: boolean): Markup => {
    if (d.kind === "crop") return cropAt(d.start, d.handle, p, d.from);
    const s = d.kind === "move" ? moveBy(d.shape, p[0] - d.from[0], p[1] - d.from[1], false) : pull(d.shape, d.handle, p[0], p[1], even);
    return { ...doc, shapes: doc.shapes.map((x) => (x.id === d.id ? s : x)) };
  };
  const place = (what: Placing) => {
    setPlacing(what);
    setSay(what.what === "line" ? "One end is placed. Click where the other goes." : "Click where it goes, or use the arrow keys.");
  };
  const preview = (d: Drag, e: { shiftKey: boolean }): Markup | null => {
    if (d.kind === "draw") {
      const s = make(tool, doc, styleFor(tool), d.from, d.to, { even: d.even });
      return s ? { ...doc, shapes: [...doc.shapes, { ...s, id: "draft" }] } : null;
    }
    if (d.kind === "pen") return { ...doc, shapes: [...doc.shapes, { type: "pen", id: "draft", points: d.points, color: style.color, width: strokeOf(doc, style) }] };
    void e;
    return null;
  };
  const move = (e: React.PointerEvent) => {
    if (placing && (!drag || drag.kind === "place")) return setLive(placed(placing, at(e), e.shiftKey));
    if (!drag || drag.kind === "place") return;
    const p = at(e);
    // A press that hasn't gone anywhere is a click.
    if ((drag.kind === "pull" || drag.kind === "crop") && !drag.moved) {
      if (Math.hypot(p[0] - drag.from[0], p[1] - drag.from[1]) * scale < 3) return;
      setDrag({ ...drag, moved: true });
    }
    if (drag.kind === "draw") {
      const d = { ...drag, to: p, even: e.shiftKey };
      setDrag(d);
      setLive(preview(d, e));
    } else if (drag.kind === "pen") {
      const last = drag.points.at(-1)!;
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 2 / (scale || 1)) return;
      const d = { ...drag, points: [...drag.points, p] };
      setDrag(d);
      setLive(preview(d, e));
    } else if (drag.kind === "move") {
      const [dx, dy] = [p[0] - drag.from[0], p[1] - drag.from[1]];
      if (!drag.moved && Math.hypot(dx, dy) * scale < 3) return;
      if (!drag.moved) setDrag({ ...drag, moved: true });
      setLive(dragged(drag, p, e.shiftKey));
    } else {
      setLive(dragged(drag, p, e.shiftKey));
    }
  };
  const up = (e: React.PointerEvent) => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    setLive(null);
    if (d.kind === "place") {
      const next = placing && placed(placing, at(e), e.shiftKey);
      if (!next) return;
      commit(whole(next));
      if (placing.what === "line") {
        setSel(next.shapes.at(-1)!.id);
        setTool("select");
      }
      return setSay(placing.what === "line" ? `Added ${tool}` : "Placed");
    }
    if ((d.kind === "pull" || (d.kind === "crop" && d.handle !== "move")) && !d.moved) return place({ what: "handle", handle: d.handle });
    if (d.kind === "draw") {
      const s = make(tool, doc, styleFor(tool), d.from, at(e), { even: e.shiftKey });
      // A line takes two clicks; everything else is there after one.
      if (!s) return place({ what: "line", from: d.from });
      commit({ ...doc, shapes: [...doc.shapes, s] });
      setSel(s.id);
      setSay(`Added ${TOOLS.find((t) => t.id === tool)!.label.toLowerCase()}`);
      if (hasText(s)) setEditing(s.id);
      // Steps are placed one after another; anything else goes back to Select, ready to adjust.
      if (tool !== "step") setTool("select");
    } else if (d.kind === "pen") {
      commit({ ...doc, shapes: [...doc.shapes, { type: "pen", id: newId(), points: d.points, color: style.color, width: strokeOf(doc, style) }] });
    } else if (d.moved) commit(whole(dragged(d, at(e), e.shiftKey))); // where it was let go: the last move seen can be short of it
  };

  /* ---- keyboard */
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const t = e.target as HTMLElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || saved) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && k === "z") return (e.preventDefault(), e.shiftKey ? redo() : undo());
    if (mod && k === "y") return (e.preventDefault(), redo());
    if (mod && k === "d" && selected) return (e.preventDefault(), duplicate(selected));
    if (mod || (e.altKey && !e.key.startsWith("Arrow"))) return;
    if (e.key === "Escape") return placing ? (settle(), setDrag(null), setSay("Not placed")) : drag ? (setDrag(null), setLive(null)) : sel ? setSel(null) : setTool("select");
    if (selected && (e.key === "Delete" || e.key === "Backspace")) return (e.preventDefault(), remove(selected.id));
    if (selected && e.key === "Enter" && hasText(selected) && !t.closest("button")) return (e.preventDefault(), setEditing(selected.id));
    // On the picture itself: everything a mouse can do there. (Letters only here, so dictation can't set them off.)
    const onPicture = document.activeElement === svg.current;
    if (onPicture && e.key === "Enter" && !selected) {
      const s = makeInMiddle(tool, doc, styleFor(tool), frame);
      if (!s) return;
      e.preventDefault();
      commit({ ...doc, shapes: [...doc.shapes, s] });
      setSel(s.id);
      setSay(`Added ${TOOLS.find((x) => x.id === tool)!.label.toLowerCase()} in the middle. Arrow keys move it, Alt and arrow keys resize it.`);
      if (hasText(s)) setEditing(s.id);
      setTool("select");
      return;
    }
    if (onPicture && (e.key === "PageDown" || e.key === "PageUp") && doc.shapes.length) {
      e.preventDefault();
      const n = doc.shapes.length;
      const i = doc.shapes.findIndex((x) => x.id === sel);
      const to = e.key === "PageDown" ? (i + 1) % n : i < 0 ? n - 1 : (i - 1 + n) % n;
      const s = doc.shapes[to]!;
      setTool("select");
      setSel(s.id);
      setSay(`${TOOLS.find((x) => x.id === s.type)?.label ?? s.type}${hasText(s) && s.text ? `, ${s.text}` : ""}, mark ${to + 1} of ${n}`);
      return;
    }
    const step = (e.shiftKey ? 10 : 1) * unit(doc);
    const by = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, Pt>)[e.key];
    if (onPicture && cropping && by) {
      e.preventDefault();
      const c = frameOf(doc);
      const [x, y] = e.altKey ? [c.x, c.y] : [Math.max(0, Math.min(doc.width - c.w, c.x + by[0])), Math.max(0, Math.min(doc.height - c.h, c.y + by[1]))];
      const [w, h] = e.altKey ? [Math.max(16, Math.min(doc.width - c.x, c.w + by[0])), Math.max(16, Math.min(doc.height - c.y, c.h + by[1]))] : [c.w, c.h];
      const next = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
      commit({ ...doc, crop: next.w >= doc.width && next.h >= doc.height ? null : next });
      return setSay(`${next.w} by ${next.h} pixels`);
    }
    if (selected && by) return (e.preventDefault(), change(e.altKey ? growBy(selected, by[0], by[1]) : moveBy(selected, by[0], by[1])));
    if (!onPicture || e.altKey) return;
    const to = TOOLS.find((x) => x.key.toLowerCase() === k);
    if (to) (e.preventDefault(), choose(to.id));
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  useEffect(() => {
    const on = (e: BeforeUnloadEvent) => dirty && !saved && e.preventDefault();
    window.addEventListener("beforeunload", on);
    return () => window.removeEventListener("beforeunload", on);
  }, [dirty, saved]);

  // Highlighting has its own color: a marker yellow, unless another's been picked for it.
  const [marker, setMarker] = useState("#fde047");
  const styleFor = (t: Tool): Style => (t === "highlight" ? { ...style, color: marker } : style);
  const choose = (t: Tool) => {
    settle();
    setTool(t);
    setEditing(null);
    if (t !== "select") setSel(null);
  };

  /* ---- style: of the selection, else for what's drawn next */
  const setColor = (color: string) => {
    if ((selected?.type ?? tool) === "highlight") setMarker(color);
    else setStyle((s) => ({ ...s, color }));
    if (selected && "color" in selected) change({ ...selected, color } as Shape);
  };
  const setWeight = (weight: number) => {
    setStyle((s) => ({ ...s, weight }));
    if (selected && "width" in selected) change({ ...selected, width: strokeOf(doc, { ...style, weight }) } as Shape);
  };
  const setTextSize = (textSize: number) => {
    setStyle((s) => ({ ...s, textSize }));
    if (selected && hasText(selected)) change({ ...selected, size: textOf(doc, { ...style, textSize }) });
    else if (selected?.type === "step") change({ ...selected, size: 40 * unit(doc) * textSize });
  };
  const chooseKit = (id: string) => {
    const k = kits.find((x) => x.id === id) ?? null;
    setKitId(id);
    commit({ ...doc, kitId: k?.id ?? null, font: k?.font ?? DEFAULT_FONT });
    setStyle((s) => ({ ...s, color: k?.colors[0] ?? PLAIN[0]! }));
  };
  const colors = kit ? [...kit.colors.slice(0, 12), ...NEUTRALS.filter((c) => !kit.colors.includes(c))] : PLAIN;

  const save = async (mode: "replace" | "copy") => {
    if (busy) return;
    setEditing(null);
    setBusy(mode);
    setError("");
    // Words left empty say nothing: they're not kept.
    const markup = { ...doc, shapes: doc.shapes.filter((s) => !hasText(s) || s.text.trim()) };
    const r = await fetch(`/api/images/${imageKey}/edit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ markup, mode }) }).catch(() => null);
    const body = r ? await r.json().catch(() => ({})) : {};
    setBusy(null);
    if (!r?.ok) return setError(body.error ?? "That didn't save. Try again.");
    setSaved({ ...body, mode });
  };
  const leave = () => {
    if (!dirty || saved || confirm("Leave without saving? Your changes to this image will be lost.")) router.push(`/images?open=i:${saved?.key ?? imageKey}`);
  };

  const active = selected ?? null;
  const showColor = active ? "color" in active : !["select", "crop", "blur", "redact", "spotlight"].includes(tool);
  const showWeight = active ? "width" in active : ["arrow", "line", "rect", "ellipse", "pen"].includes(tool);
  const showText = active ? hasText(active) || active.type === "step" : ["text", "callout", "step"].includes(tool);
  const showFill = active ? active.type === "rect" || active.type === "ellipse" : tool === "rect" || tool === "ellipse";
  const color = active && "color" in active ? active.color : styleFor(tool).color;
  const near = (v: number, list: number[]) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  const WEIGHTS = [0.5, 1, 1.6, 2.6];
  const SIZES = [0.7, 1, 1.5, 2.2];
  const weight = active && "width" in active ? near(active.width / (unit(doc) * 6), WEIGHTS) : style.weight;
  const size = active && hasText(active) ? near(active.size / (unit(doc) * 22), SIZES) : active?.type === "step" ? near(active.size / (unit(doc) * 40), SIZES) : style.textSize;
  const hint = TOOLS.find((t) => t.id === tool)!.hint;
  const editShape = editing ? doc.shapes.find((s) => s.id === editing) : null;
  const crop = frameOf(shown);
  const hs = 9 / (scale || 1);
  const reach = Math.max(hs * 0.65, Math.min(12 / (scale || 1), box && shownSel && isBox(shownSel) ? Math.min(box.w, box.h) / 4 : Infinity));

  const moving = () => {
    // From where its middle is now, not where the preview takes it.
    const b = cropping ? crop : box;
    if (placing?.what === "move" || !b) return settle();
    place({ what: "move", from: [b.x + b.w / 2, b.y + b.h / 2] });
  };
  const moveButton = (
    <button type="button" className={`btn-ghost h-8 px-2 text-[13px] ${placing?.what === "move" ? "bg-accent/15 text-accent" : ""}`} aria-pressed={placing?.what === "move"} title="Move: then click where it goes" onClick={(e) => (moving(), e.detail === 0 && svg.current?.focus({ preventScroll: true }))}>
      <Move size={14} aria-hidden="true" /> Move
    </button>
  );
  const tip = placing ? (placing.what === "line" ? "Click where the other end goes. Esc cancels." : "Click where it goes. Esc cancels.") : active && !drag && !editing && handles(active, 0).length > 0 ? "Drag a handle, or click it and then where it goes." : "";

  return (
    <div className="grid h-dvh grid-rows-[56px_minmax(0,1fr)] overflow-hidden bg-canvas text-ink">
      <style dangerouslySetInnerHTML={{ __html: faces }} />
      <header className="flex min-w-0 items-center gap-2 border-b border-line bg-panel px-3">
        <button type="button" className="btn-ghost shrink-0 px-2" onClick={leave} aria-label="Back to the image library" title="Back to the image library">
          <ArrowLeft size={17} />
        </button>
        <h1 className="min-w-0 truncate text-[14px] font-semibold tracking-tight">{name}</h1>
        <button type="button" className="btn-ghost ml-1 h-8 px-2" aria-label="Undo" title={`Undo (${mac ? "⌘" : "Ctrl+"}Z)`} disabled={!hist.past.length} onClick={undo}>
          <Undo2 size={16} />
        </button>
        <button type="button" className="btn-ghost h-8 px-2" aria-label="Redo" title={`Redo (${mac ? "⌘⇧Z" : "Ctrl+Y"})`} disabled={!hist.next.length} onClick={redo}>
          <Redo2 size={16} />
        </button>
        <span className="flex-1" />
        {error && (
          <p role="alert" className="truncate text-[13px] text-red-700" title={error}>
            {error}
          </p>
        )}
        <button type="button" className="btn-ghost h-8 shrink-0 border border-line px-3 whitespace-nowrap" disabled={!dirty || !!busy} onClick={() => save("copy")}>
          {busy === "copy" && <Loader2 size={14} className="animate-spin" aria-hidden="true" />} Save as a copy
        </button>
        <button type="button" className="btn-primary h-8 shrink-0 px-3 whitespace-nowrap" disabled={!dirty || !!busy} onClick={() => save("replace")} title={courses ? `Also updates the ${courses} course${courses === 1 ? "" : "s"} that use it` : undefined}>
          {busy === "replace" && <Loader2 size={14} className="animate-spin" aria-hidden="true" />} {courses ? `Save and update ${courses} course${courses === 1 ? "" : "s"}` : "Save"}
        </button>
      </header>

      <div className="flex min-h-0 max-md:flex-col">
        <div role="toolbar" aria-label="Tools" aria-orientation="vertical" className="flex w-[150px] shrink-0 flex-col gap-0.5 overflow-auto border-r border-line bg-panel p-2 max-md:w-auto max-md:flex-row max-md:border-r-0 max-md:border-b">
          {TOOLS.map(({ id, label, key, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={tool === id} onClick={(e) => (choose(id), e.detail === 0 && svg.current?.focus({ preventScroll: true }))} title={`${label} (${key}, on the picture)`} className={`flex h-9 shrink-0 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium whitespace-nowrap ${tool === id ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-shade/[0.05]"}`}>
              <Icon size={16} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div role="toolbar" aria-label="Style" className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-line bg-panel px-4 py-1.5">
            {showColor && (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Color">
                {colors.map((c) => (
                  <button key={c} type="button" onClick={() => setColor(c)} aria-label={`Color ${c}`} aria-pressed={color === c} title={c} className={`size-6 rounded-full ring-1 ring-shade/15 ${color === c ? "outline-2 outline-offset-2 outline-accent" : ""}`} style={{ background: c }} />
                ))}
                <input type="color" aria-label="Another color" title="Another color" value={color} onChange={(e) => setColor(e.target.value)} className="size-7 cursor-pointer rounded border border-control bg-panel p-0.5" />
              </div>
            )}
            {showWeight && <Steps label="Thickness" values={WEIGHTS} value={weight} names={["Thin", "Medium", "Thick", "Extra thick"]} onChange={setWeight} draw={(v) => <span className="block w-4 rounded-full bg-current" style={{ height: 1 + v * 2.2 }} />} />}
            {showText && <Steps label="Size" values={SIZES} value={size} names={["Small", "Medium", "Large", "Extra large"]} onChange={setTextSize} draw={(v) => <span style={{ fontSize: 9 + v * 3.6, fontWeight: 700, lineHeight: 1 }}>A</span>} />}
            {showFill && (
              <label className="flex items-center gap-1.5 text-[13px]">
                <input type="checkbox" className="accent-[var(--color-accent)]" checked={active && "fill" in active ? active.fill : style.fill} onChange={(e) => (setStyle((s) => ({ ...s, fill: e.target.checked })), active && "fill" in active && change({ ...active, fill: e.target.checked }))} /> Filled
              </label>
            )}
            {active?.type === "blur" && (
              <label className="flex items-center gap-2 text-[13px]">
                Strength
                <input type="range" min={3} max={30} value={Math.round(active.amount / unit(doc))} onChange={(e) => change({ ...active, amount: Number(e.target.value) * unit(doc) })} />
              </label>
            )}
            {active && (
              <div className="flex items-center gap-0.5">
                {moveButton}
                {hasText(active) && <button type="button" className="btn-ghost h-8 px-2 text-[13px]" onClick={() => setEditing(active.id)}><Type size={14} aria-hidden="true" /> Edit words</button>}
                <button type="button" className="btn-ghost h-8 px-2" aria-label="Duplicate" title={`Duplicate (${mac ? "⌘" : "Ctrl+"}D)`} onClick={() => duplicate(active)}><Copy size={15} /></button>
                <button type="button" className="btn-ghost h-8 px-2" aria-label="Bring to front" title="Bring to front" onClick={() => commit({ ...doc, shapes: [...doc.shapes.filter((s) => s.id !== active.id), active] })}><BringToFront size={15} /></button>
                <button type="button" className="btn-ghost h-8 px-2 text-red-700" aria-label="Delete" title="Delete" onClick={() => remove(active.id)}><Trash2 size={15} /></button>
              </div>
            )}
            {cropping && (
              <div className="flex items-center gap-2 text-[13px]">
                <span className="tabular-nums text-ink-2">{Math.round(crop.w)} × {Math.round(crop.h)} px</span>
                {doc.crop && moveButton}
                <button type="button" className="btn-ghost h-8 px-2.5" disabled={!doc.crop} onClick={() => commit({ ...doc, crop: null })}>Whole image</button>
                <button type="button" className="btn-primary h-8 px-3" onClick={() => setTool("select")}>Done</button>
              </div>
            )}
            {!active && <span className="text-[13px] text-ink-3">{hint}.</span>}
            {kits.length > 0 && (
              <label className="ml-auto flex items-center gap-1.5 text-[12.5px] text-ink-3">
                Brand
                <select className="field h-8 w-40 text-[13px]" value={kitId} onChange={(e) => chooseKit(e.target.value)}>
                  {kits.map((k) => (
                    <option key={k.id} value={k.id}>{k.name}</option>
                  ))}
                  <option value="">No brand</option>
                </select>
              </label>
            )}
          </div>

          <div ref={area} className="relative min-h-0 flex-1 overflow-hidden" style={{ backgroundImage: "radial-gradient(rgb(0 0 0 / 0.07) 1px, transparent 1px)", backgroundSize: "16px 16px" }}>
            {scale > 0 && (
              <div className="absolute bg-panel shadow-[0_12px_40px_-12px_rgb(0_0_0/0.35)]" style={{ width: frame.w * scale, height: frame.h * scale, left: (room.w - frame.w * scale) / 2, top: (room.h - frame.h * scale) / 2 }}>
                <svg
                  ref={svg}
                  role="application"
                  aria-roledescription="picture editor"
                  tabIndex={0}
                  aria-describedby="picture-keys"
                  aria-label={`${name}, with ${doc.shapes.length} mark${doc.shapes.length === 1 ? "" : "s"}`}
                  data-editor-canvas=""
                  viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`}
                  width="100%"
                  height="100%"
                  className={`block touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 ${tool === "select" ? "[&_[data-id]]:cursor-move" : cropping ? "" : "cursor-crosshair"} ${placing ? "cursor-crosshair [&_*]:!cursor-crosshair" : ""}`}
                  style={{ isolation: "isolate", overflow: cropping ? "visible" : "hidden" /* handles on the edge can be grabbed whole */ }}
                  onPointerDown={down}
                  onPointerMove={move}
                  onPointerUp={up}
                  onPointerCancel={() => (setDrag(null), setLive(null))}
                  onPointerLeave={() => !drag && placing && setLive(null)}
                  onDoubleClick={(e) => {
                    const id = (e.target as Element).closest?.("[data-id]")?.getAttribute("data-id");
                    const s = doc.shapes.find((x) => x.id === id);
                    if (s && hasText(s)) (setTool("select"), setSel(s.id), setEditing(s.id));
                  }}
                >
                  <g dangerouslySetInnerHTML={{ __html: inner }} />
                  {/* The editor's own layer: never part of the picture. */}
                  {shownSel && box && !cropping && !editing && (
                    <g>
                      {!isLine(shownSel) && <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#2f6fed" strokeWidth={1.5 / scale} strokeDasharray={`${4 / scale} ${3 / scale}`} pointerEvents="none" />}
                      {handles(shownSel, box.h).map((h) => (
                        <g key={h.id}>
                          {/* Easier to hit than it looks, without covering a small mark. */}
                          <circle data-handle={h.id} cx={h.x} cy={h.y} r={reach} fill="transparent" style={{ cursor: h.cursor }}>
                            <title>{h.label}</title>
                          </circle>
                          <circle cx={h.x} cy={h.y} r={hs * 0.65} fill={placing?.what === "handle" && placing.handle === h.id ? "#2f6fed" : "#fff"} stroke="#2f6fed" strokeWidth={2 / scale} pointerEvents="none" />
                        </g>
                      ))}
                    </g>
                  )}
                  {placing?.what === "line" && <circle cx={placing.from[0]} cy={placing.from[1]} r={hs * 0.65} fill="#2f6fed" stroke="#fff" strokeWidth={2 / scale} pointerEvents="none" />}
                  {cropping && (
                    <g>
                      <path fillRule="evenodd" fill="#0b1020" opacity={0.55} d={`M0 0H${doc.width}V${doc.height}H0ZM${crop.x} ${crop.y}V${crop.y + crop.h}H${crop.x + crop.w}V${crop.y}Z`} pointerEvents="none" />
                      <rect x={crop.x} y={crop.y} width={crop.w} height={crop.h} fill="transparent" stroke="#fff" strokeWidth={2 / scale} style={{ cursor: "move" }} />
                      {handles({ type: "spotlight", id: "crop", ...crop }, crop.h).map((h) => (
                        <rect key={h.id} data-handle={h.id} x={h.x - hs} y={h.y - hs} width={hs * 2} height={hs * 2} rx={hs * 0.4} fill={placing?.what === "handle" && placing.handle === h.id ? "#2f6fed" : "#fff"} stroke="#2f6fed" strokeWidth={2 / scale} style={{ cursor: h.cursor }} />
                      ))}
                    </g>
                  )}
                </svg>
                {editShape && hasText(editShape) && (
                  <Words
                    key={editShape.id}
                    shape={editShape}
                    family={(doc.font ?? DEFAULT_FONT).family}
                    scale={scale}
                    left={(editShape.x - frame.x) * scale}
                    top={(editShape.y - frame.y) * scale}
                    onDone={(text) => {
                      setEditing(null);
                      if (!text.trim() && !editShape.text) {
                        // Never typed anything: as if it was never added.
                        setHist((h) => ({ past: h.past.slice(0, -1), now: { ...h.now, shapes: h.now.shapes.filter((s) => s.id !== editShape.id) }, next: [] }));
                        setSel(null);
                      } else if (text !== editShape.text) change({ ...editShape, text });
                    }}
                  />
                )}
              </div>
            )}
            {tip && <p className="pointer-events-none absolute inset-x-0 bottom-0.5 truncate px-2 text-center text-[12px] text-ink-2">{tip}</p>}
          </div>
        </main>
      </div>

      <p className="sr-only" aria-live="polite">{say}</p>
      <p id="picture-keys" className="sr-only">
        Choose a tool, then press Enter to add a mark in the middle. Page Down and Page Up go from mark to mark. Arrow keys move the mark and Alt with arrow keys resizes it, or the crop while cropping; hold Shift for bigger steps. Enter edits its words, Delete removes it.
      </p>
      {saved && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="saved-h" className="w-full max-w-lg space-y-4 rounded-2xl bg-panel p-5 shadow-2xl">
            <h2 id="saved-h" className="text-[16px] font-semibold">{saved.mode === "copy" ? "Saved as a copy" : "Saved"}</h2>
            <img src={saved.src} alt="What was saved" className="max-h-[50vh] w-full rounded-lg border border-line bg-mat object-contain" />
            <p className="text-[13px] text-ink-2">
              {saved.mode === "copy" ? `“${saved.name}” is in the image library. The original is unchanged.` : "It has taken the earlier one's place in the image library."}
              {saved.courses > 0 && ` ${saved.courses} course${saved.courses === 1 ? " shows" : "s show"} the new image; each course's owner reviews it before the course is published again.`}
              {saved.skipped > 0 && ` ${saved.skipped} course${saved.skipped === 1 ? "" : "s"} you can't edit still show${saved.skipped === 1 ? "s" : ""} the earlier one.`} You can open it here again and change the marks.
            </p>
            <div className="flex justify-end gap-2">
              <Link href={`/images/edit/${saved.key}`} className="btn-ghost h-9 border border-line" onClick={(e) => (e.preventDefault(), window.location.assign(`/images/edit/${saved.key}`))}>Keep editing</Link>
              <Link href={`/images?open=i:${saved.key}`} className="btn-primary h-9" autoFocus>Open in image library</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Steps({ label, values, value, names, onChange, draw }: { label: string; values: number[]; value: number; names: string[]; onChange: (v: number) => void; draw: (v: number) => React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex items-center rounded-lg border border-line p-0.5">
      {values.map((v, i) => (
        <button key={v} type="button" aria-label={`${label}: ${names[i]}`} title={names[i]} aria-pressed={v === value} onClick={() => onChange(v)} className={`grid h-7 w-8 place-items-center rounded-md ${v === value ? "bg-accent/15 text-accent" : "text-ink-2 hover:bg-shade/[0.05]"}`}>
          {draw(v)}
        </button>
      ))}
    </div>
  );
}

/** Typing the words in place, looking as they will in the picture. Escape or a click elsewhere finishes. */
function Words({ shape, family, scale, left, top, onDone }: { shape: Extract<Shape, { text: string }>; family: string; scale: number; left: number; top: number; onDone: (text: string) => void }) {
  const [text, setText] = useState(shape.text);
  const el = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const latest = useRef(text);
  latest.current = text;
  const finish = useRef(onDone);
  finish.current = onDone;
  const end = () => {
    if (done.current) return;
    done.current = true;
    finish.current(latest.current);
  };
  useLayoutEffect(() => {
    const t = el.current!;
    t.style.height = "0";
    t.style.height = `${t.scrollHeight}px`;
  }, [text]);
  useEffect(() => {
    const t = el.current!;
    t.focus();
    t.select();
  }, []);
  const callout = shape.type === "callout";
  const pad = shape.size * 0.6;
  return (
    <textarea
      ref={el}
      aria-label={callout ? "Callout words" : "Text"}
      placeholder="Type here"
      value={text}
      maxLength={2000}
      onChange={(e) => setText(e.target.value)}
      onBlur={end}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) (e.preventDefault(), end());
      }}
      className="absolute origin-top-left resize-none overflow-hidden outline-2 outline-offset-2 outline-[#2f6fed] outline-dashed placeholder:text-current placeholder:opacity-50"
      style={{
        left,
        top,
        width: shape.w,
        transform: `scale(${scale})`,
        fontFamily: `"${family}", Inter, Arial, sans-serif`,
        fontSize: shape.size,
        lineHeight: LINE,
        fontWeight: callout ? 600 : shape.bold ? 700 : 400,
        color: callout ? textOn(shape.color) : shape.color,
        background: callout ? shape.color : "transparent",
        borderRadius: callout ? shape.size * 0.45 : 0,
        padding: callout ? `${pad}px ${pad * 1.3}px` : 0,
        border: 0,
        boxSizing: "border-box",
        whiteSpace: "pre-wrap",
        overflowWrap: "break-word",
      }}
    />
  );
}
