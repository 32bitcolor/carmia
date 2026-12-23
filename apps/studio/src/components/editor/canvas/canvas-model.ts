/** The canvas editor's model: element kinds and devices with their labels, new elements, trigger descriptions, form schemas, grid math. */
import { BLOCK_SCHEMAS, type BlockOf, type CanvasDevice, type CanvasElement, type CanvasTrigger } from "@carmia/schema";
import { AudioLines, Film, Image as ImageIcon, Monitor, MousePointerClick, MoveRight, Smartphone, Sparkles, Square, Tablet, Type, type LucideIcon } from "lucide-react";
import { z } from "zod";
import type { JsonSchema } from "../SchemaForm";
import { uid } from "@/lib/uid";
export { uid };

export type Content = BlockOf<"canvas">["content"];
export type Frame = CanvasElement["frame"];
export type Kind = CanvasElement["kind"];
export type Handle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export const KIND_ICON: Record<Kind, LucideIcon> = { text: Type, image: ImageIcon, shape: Square, button: MousePointerClick, icon: Sparkles, line: MoveRight, audio: AudioLines, video: Film };
export const KIND_LABEL: Record<Kind, string> = { text: "Text", image: "Image", shape: "Shape", button: "Button", icon: "Icon", line: "Line", audio: "Audio", video: "Video" };
export const DEVICE_ICON: Record<CanvasDevice, LucideIcon> = { desktop: Monitor, tablet: Tablet, phone: Smartphone };
export const DEVICE_LABEL: Record<CanvasDevice, string> = { desktop: "Desktop", tablet: "Tablet", phone: "Phone" };
/** How wide the stage is drawn for each device (the phone and tablet sizes people design for). */
export const DEVICE_WIDTH: Record<CanvasDevice, number> = { desktop: 1040, tablet: 768, phone: 390 };
export const STATE_LABEL = { hover: "Hover / focus", selected: "Selected", visited: "Visited" } as const;
export type StateName = keyof typeof STATE_LABEL;
const ON_LABEL: Record<CanvasTrigger["on"], string> = { click: "Click", hover: "Hover", "enter-view": "On view", time: "At", variable: "When" };
export const round = (n: number, step: number) => Math.round(n / step) * step;
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const tidy = (n: number) => Math.round(n * 100) / 100;

/** A new element of `kind`; each new one sits a little lower and to the right (by `n`, the element count), so they don't stack exactly. */
export function newElement(kind: Kind, n: number): CanvasElement {
  const at = 8 + (n % 6) * 4;
  const base = {
    id: uid(), kind, text: "", textSize: "m", align: "start", valign: "start", fit: "cover", shape: "rect", surface: "none", outline: false, shadow: false, opacity: 1, hidden: false, states: {},
    entrance: { effect: "none", delay: 0, duration: 0.6 },
    line: { direction: "horizontal", dash: "solid", weight: 3, color: "text", start: "none", end: "arrow" },
    audio: "", video: "", captionsSrc: "", preventSkip: false, devices: {},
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
export function describeTrigger(t: CanvasTrigger, name: (id?: string) => string): string {
  const when = t.on === "click" || t.on === "hover" ? `${ON_LABEL[t.on]} ${name(t.element)}` : t.on === "time" ? `At ${t.at ?? "?"} s` : t.on === "variable" ? "When conditions are met" : "On view";
  const what = t.actions.map((a) => a.do.replace(/-/g, " ")).join(", ");
  return `${when} → ${what}`;
}

/** The canvas block's content schema split into the editor's forms: element, a state's look, entrance, triggers and canvas settings. */
export function canvasFormSchemas() {
  const s = z.toJSONSchema(BLOCK_SCHEMAS.canvas.shape.content, { io: "input", unrepresentable: "any" }) as JsonSchema;
  // The reading order has its own panel (next to Layers).
  const { elements, triggers, devices: _devices, focusOrder: _order, ...rest } = s.properties!;
  void _devices;
  void _order;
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
}

const COMPARE: Record<string, string> = { gte: "≥", gt: ">", lte: "≤", lt: "<", eq: "=", neq: "≠" };

/** Row titles in the triggers list: triggers, their actions and their conditions (undefined: the form's default). */
export function summarizeTriggerItem(item: unknown, nameOf: (id?: string) => string, variables: Content["variables"]): string | undefined {
  const o = item as Record<string, unknown>;
  if (!o || typeof o !== "object") return undefined;
  if ("on" in o && Array.isArray(o.actions)) return describeTrigger(o as unknown as CanvasTrigger, nameOf);
  const varName = (id: unknown) => variables.find((v) => v.id === id)?.name ?? "(no variable)";
  if ("do" in o) {
    const a = o as unknown as CanvasTrigger["actions"][number];
    const what = a.do.replace(/-/g, " ");
    if (a.target !== undefined || ["show", "hide", "toggle", "set-state", "toggle-selected"].includes(a.do)) return `${what} ${nameOf(a.target)}${a.state ? ` → ${a.state}` : ""}`;
    if (a.do === "set-variable" || a.do === "add-variable") return `${what}: ${varName(a.variableId)} ${a.do === "set-variable" ? "=" : "+"} ${a.value ?? 0}`;
    return what;
  }
  if ("op" in o && "variableId" in o) return `${varName(o.variableId)} ${COMPARE[o.op as string] ?? "="} ${o.value as number}`;
  return undefined;
}
