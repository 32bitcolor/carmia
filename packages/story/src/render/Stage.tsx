import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import type { Color, Look, SlideObject, Theme } from "../schema.ts";
import type { FrameView, StoryRuntime } from "../engine/runtime.ts";
import { sanitize } from "./sanitize.ts";
import { useRuntime } from "./use-runtime.ts";

/**
 * The one renderer for slides (CourseForge ADR 0001): studio stage, preview,
 * published player and the CourseForge story block all draw through Stage.
 * It draws runtime state and reports input; it never decides behaviour.
 */

export function resolveColor(c: Color | undefined, theme: Theme): string {
  if (!c || c === "none") return "transparent";
  if (c.startsWith("theme:")) return theme.colors[c.slice(6) as keyof Theme["colors"]] ?? "transparent";
  return c;
}

/** The object's look in a state: the state's fields over the object's own (Normal). */
export type ResolvedLook = { [K in keyof Look]-?: NonNullable<Look[K]> };

export function lookFor(obj: SlideObject, state: string): ResolvedLook {
  const s = state === "Normal" ? undefined : obj.states.find((x) => x.name === state);
  const out: ResolvedLook = { x: obj.x, y: obj.y, w: obj.w, h: obj.h, rotation: obj.rotation, fill: obj.fill, stroke: obj.stroke, strokeWidth: obj.strokeWidth, radius: obj.radius, opacity: obj.opacity, text: obj.text, textColor: obj.textColor, src: obj.kind === "image" ? obj.src : "" };
  if (s) for (const k of Object.keys(out) as Array<keyof typeof out>) if (s[k] !== undefined) (out as Record<string, unknown>)[k] = s[k];
  return out;
}

/** A theme font, its variable-font build (how @fontsource names it), then system fallbacks. */
const fontStack = (f: string) => `"${f}", "${f} Variable", system-ui, sans-serif`;

const plain = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

interface Ctx {
  rt: StoryRuntime;
  theme: Theme;
  actionable: Set<string>;
  frameIndex: number;
  top: boolean;
}

function ObjectView({ obj, ctx }: { obj: SlideObject; ctx: Ctx }) {
  const { rt, theme } = ctx;
  const v = rt.object(obj.id, ctx.frameIndex);
  if (!v || !v.visible) return null;
  if (obj.kind === "group") return <>{obj.children.map((c) => <ObjectView key={c.id} obj={c} ctx={ctx} />)}</>;
  const look = lookFor(obj, v.state);
  const fill = resolveColor(look.fill, theme);
  const stroke = resolveColor(look.stroke, theme);
  const shape = "shape" in obj ? obj.shape : "rect";
  const transforms = [look.rotation ? `rotate(${look.rotation}deg)` : "", obj.flipH ? "scaleX(-1)" : "", obj.flipV ? "scaleY(-1)" : ""].filter(Boolean).join(" ");
  const style: CSSProperties = {
    left: look.x,
    top: look.y,
    width: obj.autofit === "expandWidth" && obj.text ? "max-content" : look.w,
    height: obj.autofit === "expandHeight" && obj.text ? "auto" : look.h,
    minHeight: look.h,
    opacity: look.opacity / 100,
    transform: transforms || undefined,
    color: resolveColor(look.textColor, theme),
    fontSize: obj.fontSize,
    fontFamily: fontStack(obj.fontFamily ?? theme.fonts.body),
    textAlign: obj.align,
    justifyContent: obj.valign === "middle" ? "center" : obj.valign === "bottom" ? "flex-end" : "flex-start",
    overflowY: obj.autofit === "fixed" && obj.overflow === "scroll" ? "auto" : undefined,
    zIndex: obj.tabIndex !== undefined ? undefined : undefined,
  };
  const svgShape = shape === "triangle" || shape === "rightArrow" || shape === "line";
  const boxStyle: CSSProperties = svgShape
    ? {}
    : {
        background: obj.kind === "hotspot" ? "transparent" : fill,
        border: look.strokeWidth > 0 && stroke !== "transparent" ? `${look.strokeWidth}px solid ${stroke}` : undefined,
        borderRadius: shape === "ellipse" ? "50%" : shape === "roundRect" ? Math.max(look.radius, Math.min(look.w, look.h) * 0.15) : look.radius,
      };
  const html = look.text ? sanitize(rt.text(look.text)) : "";
  const actionable = ctx.actionable.has(obj.id) && !obj.a11yHidden;
  const selectable = obj.states.some((s) => s.name === "Selected");
  const disabled = !v.interactive;
  const label = obj.alt || plain(html) || obj.name;

  const inner: ReactNode = (
    <>
      {svgShape && (
        <svg className="sf-svg" viewBox={`0 0 ${look.w} ${look.h}`} preserveAspectRatio="none" aria-hidden="true">
          {shape === "line" ? (
            <line x1={0} y1={look.h / 2} x2={look.w} y2={look.h / 2} stroke={stroke === "transparent" ? fill : stroke} strokeWidth={Math.max(1, look.strokeWidth)} />
          ) : (
            <polygon
              points={shape === "triangle" ? `${look.w / 2},0 ${look.w},${look.h} 0,${look.h}` : `0,${look.h * 0.25} ${look.w * 0.6},${look.h * 0.25} ${look.w * 0.6},0 ${look.w},${look.h / 2} ${look.w * 0.6},${look.h} ${look.w * 0.6},${look.h * 0.75} 0,${look.h * 0.75}`}
              fill={fill}
              stroke={stroke}
              strokeWidth={look.strokeWidth}
            />
          )}
        </svg>
      )}
      {obj.kind === "image" && <img className="sf-img" src={look.src} alt={actionable || obj.decorative ? "" : obj.alt} draggable={false} />}
      {html && <div className="sf-text" dangerouslySetInnerHTML={{ __html: html }} />}
    </>
  );

  const common = {
    id: `sf-${obj.id}`,
    "data-sf-obj": obj.id,
    "data-state": v.state,
    className: `sf-obj sf-${obj.kind}${obj.kind === "hotspot" && obj.handCursor ? " sf-hand" : ""}`,
    style: { ...style, ...boxStyle },
  };

  if (!actionable) {
    const hidden = obj.a11yHidden || (!html && !(obj.kind === "image" && !obj.decorative && obj.alt) && !obj.alt);
    return (
      <div {...common} aria-hidden={hidden || undefined} role={obj.kind === "image" || (!html && obj.alt) ? undefined : undefined} aria-label={!html && obj.alt && obj.kind !== "image" ? obj.alt : undefined}>
        {inner}
      </div>
    );
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      rt.click(obj.id);
    }
  };
  return (
    <div
      {...common}
      role="button"
      tabIndex={disabled ? -1 : (obj.tabIndex ?? 0)}
      aria-label={label}
      aria-disabled={disabled || undefined}
      aria-pressed={selectable ? v.state === "Selected" : undefined}
      onClick={() => rt.click(obj.id)}
      onDoubleClick={() => rt.doubleClick(obj.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        rt.rightClick(obj.id);
      }}
      onKeyDown={onKey}
      onPointerEnter={() => rt.hoverStart(obj.id)}
      onPointerLeave={() => rt.hoverEnd(obj.id)}
      onPointerDown={() => rt.pointerDown(obj.id)}
      onPointerUp={() => rt.pointerUp()}
      onBlur={() => rt.blur(obj.id)}
    >
      {inner}
    </div>
  );
}

function FrameLayers({ frame, ctx, w, h }: { frame: FrameView; ctx: Ctx; w: number; h: number }) {
  const slide = frame.slide.slide;
  const order = new Map(slide.layers.map((l, i) => [l.id, i]));
  // Stacking follows the Slide Layers panel, not opening order (spec §2).
  const layers = [...frame.layers].sort((a, b) => (a.base ? -1 : b.base ? 1 : (order.get(a.layer.id) ?? 0) - (order.get(b.layer.id) ?? 0)));
  // A Dialog layer is modal: everything else on the slide is inert while it shows.
  const dialogId = [...frame.layers].reverse().find((l) => !l.base && l.layer.props.behavior === "dialog")?.layer.id;
  useDialogFocus(dialogId);
  return (
    <div className="sf-slide" style={{ width: w, height: h, background: resolveColor(slide.background, ctx.theme) }} data-sf-slide={slide.id}>
      {layers.map((l) => {
        const objs = l.base ? [...frame.slide.masterObjects, ...l.layer.objects] : l.layer.objects;
        const dialog = !l.base && l.layer.props.behavior === "dialog";
        return (
          <div
            key={l.layer.id}
            className={`sf-layer${dialog ? " sf-dialog" : ""}`}
            data-sf-layer={l.layer.id}
            role={dialog ? "dialog" : undefined}
            aria-modal={dialog || undefined}
            aria-labelledby={dialog && l.layer.props.ariaLabelledBy ? `sf-${l.layer.props.ariaLabelledBy}` : undefined}
            aria-describedby={dialog && l.layer.props.ariaDescribedBy ? `sf-${l.layer.props.ariaDescribedBy}` : undefined}
            aria-label={dialog && !l.layer.props.ariaLabelledBy ? l.layer.name : undefined}
            inert={(dialogId && dialogId !== l.layer.id) || undefined}
          >
            {objs.map((o) => (
              <ObjectView key={o.id} obj={o} ctx={ctx} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Move focus into a Dialog layer when it opens, and back to whatever opened it
 * when it closes (Storyline sends focus to the top of the slide: spec §17).
 */
function useDialogFocus(dialogId: string | undefined) {
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!dialogId) return;
    opener.current = document.activeElement as HTMLElement | null;
    const el = document.querySelector(`[data-sf-layer="${CSS.escape(dialogId)}"]`);
    const first = el?.querySelector<HTMLElement>('[tabindex="0"], button, a[href], input');
    (first ?? (el as HTMLElement | null))?.focus();
    return () => {
      const back = opener.current;
      if (back?.isConnected) queueMicrotask(() => back.focus());
    };
  }, [dialogId]);
}

/** Fit the fixed-size slide into its container, like Storyline's "scale player to fill browser". */
function useFit(w: number, h: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => setScale(Math.min(el.clientWidth / w, el.clientHeight / h) || 0);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);
  return { ref, scale };
}

export function Stage({ rt, label }: { rt: StoryRuntime; label?: string }) {
  useRuntime(rt);
  const { w, h } = rt.project.size;
  const { ref, scale } = useFit(w, h);
  const frames = rt.view();
  const theme = rt.project.theme;
  const actionable = rt.actionable();
  const lightboxRef = useRef<HTMLDivElement>(null);
  const lightbox = frames.length > 1;
  useEffect(() => {
    if (lightbox) lightboxRef.current?.focus();
  }, [lightbox]);

  return (
    <div className="sf-stage" ref={ref} aria-label={label}>
      <div className="sf-fit" style={{ width: w, height: h, transform: `translate(-50%, -50%) scale(${scale})` }}>
        {frames.map((f, i) => {
          const ctx: Ctx = { rt, theme, actionable: i === frames.length - 1 ? actionable : new Set(), frameIndex: i, top: i === frames.length - 1 };
          if (!f.lightbox) return <div key={f.slide.slide.id + i} className="sf-frame" inert={lightbox || undefined}><FrameLayers frame={f} ctx={ctx} w={w} h={h} /></div>;
          return (
            <div key={f.slide.slide.id + i} className="sf-lightbox" role="dialog" aria-modal="true" aria-label={f.slide.slide.title} tabIndex={-1} ref={lightboxRef}>
              <div className="sf-lightbox-box" style={{ width: w * 0.8, height: h * 0.8 }}>
                <div style={{ transform: "scale(0.8)", transformOrigin: "0 0", width: w, height: h }}>
                  <FrameLayers frame={f} ctx={ctx} w={w} h={h} />
                </div>
                <button type="button" className="sf-lightbox-close" aria-label="Close" onClick={() => rt.dismissLightbox()}>
                  ×
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
