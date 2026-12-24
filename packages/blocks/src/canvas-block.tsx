import { safeHref } from "./href.ts";
import "@carmia/schema/labels/blocks";
import {
  accessibleName, canvasRatio, canvasText, clickElement, frameOn, hiddenOn, type CanvasDevice, clickTargets, completionRule, canvasReadingOrder, initialCanvasState, interactiveIds, runTriggers,
  type BlockOf, type CanvasEffect, type CanvasElement, type CanvasState, type CanvasTrigger,
} from "@carmia/schema";
import { useMotionTokens } from "@carmia/motion";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from "react";
import { Frame, LessonIdContext, Rich, useEditing, useRuntime, useT, type BlockProps } from "./core.tsx";
import { Icon } from "./icons.tsx";
import { useNoSkip } from "./media-guard.ts";
import { LineArt, SHAPE_PATHS, ShapeArt } from "./canvas-shapes.tsx";

type CB = BlockOf<"canvas">;
type Look = NonNullable<CanvasElement["states"]["hover"]>;

const RATIO: Record<CB["content"]["aspect"], number> = { "16:9": 16 / 9, "3:2": 3 / 2, "4:3": 4 / 3, "1:1": 1, "4:5": 4 / 5 };
/** Forces a device layout (the studio's device previews); left out, the screen size picks it. */
export const CanvasDeviceContext = createContext<CanvasDevice | undefined>(undefined);
const pct = (n: number) => `${n}%`;
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** The element's look in its current states: selected beats visited beats hover beats normal (hover only adds what the others leave alone). */
function lookOf(e: CanvasElement, s: { hover: boolean; selected: boolean; visited: boolean }): Required<Pick<Look, "opacity" | "scale" | "rotate">> & Look {
  const base: Look = { surface: e.surface, outline: e.outline, shadow: e.shadow, opacity: e.opacity, scale: 1, rotate: 0, text: undefined, image: undefined };
  const layers = [s.hover && e.states.hover, s.visited && e.states.visited, s.selected && e.states.selected].filter(Boolean) as Look[];
  const out = { ...base };
  for (const l of layers) for (const [k, v] of Object.entries(l)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out as never;
}

/**
 * One element on the canvas. Interactive elements are real buttons (Enter and
 * Space click, focus counts as hover). Hidden elements keep their place but
 * leave the accessibility tree and the tab order.
 */
function CanvasEl({
  e, layer, ratio, interactive, pressed, state, hover, values, content, entered, onClick, onHover, edit,
}: {
  e: CanvasElement; layer: number; ratio: number; interactive: boolean; pressed?: boolean; state: CanvasState; hover: boolean; values: Record<string, number>;
  content: CB["content"]; entered: boolean; onClick: (id: string) => void; onHover: (id: string, on: boolean) => void; edit?: boolean;
}) {
  const look = lookOf(e, { hover, selected: !!state.selected[e.id], visited: !!state.visited[e.id] });
  // In the editor every element shows; the ones that start hidden are ghosted.
  const visible = edit || state.visible[e.id] !== false;
  const text = canvasText(look.text ?? e.text, content, values);
  const image = look.image ?? e.image;
  const f = e.frame;
  const outer = {
    "--x": pct(f.x), "--y": pct(f.y), "--w": pct(f.w), "--h": pct(f.h), zIndex: layer + 1,
    "--cf-cv-delay": `${e.entrance.delay}s`, "--cf-cv-dur": `${e.entrance.duration}s`,
    // The box's real shape, so stacked images keep their proportions.
    "--cf-cv-ar": `${((f.w / f.h) * ratio).toFixed(4)}`,
    "--cf-cv-icon": `${((f.h / ratio) * 0.72).toFixed(3)}cqw`,
  } as Record<string, string | number>;
  // Device layouts: the frame (and icon size) on tablets and phones; CSS picks the set for the screen.
  for (const [d, k] of [["tablet", "t"], ["phone", "p"]] as const) {
    if (!content.devices?.[d]) continue;
    const g = frameOn(e, content, d);
    Object.assign(outer, { [`--${k}x`]: pct(g.x), [`--${k}y`]: pct(g.y), [`--${k}w`]: pct(g.w), [`--${k}h`]: pct(g.h), [`--cf-cv-icon-${k}`]: `${((g.h / canvasRatio(content, d)) * 0.72).toFixed(3)}cqw` });
  }
  const body = { opacity: look.opacity, transform: look.scale !== 1 || look.rotate ? `scale(${look.scale}) rotate(${look.rotate}deg)` : undefined } as CSSProperties;
  const hasText = !!plain(text);
  // Outlines other than rect / pill / circle are drawn (SVG) inside a transparent box.
  const drawn = (e.kind === "shape" || e.kind === "button") && !!SHAPE_PATHS[e.shape];
  // Gradients fill shapes without text (text needs a solved theme surface).
  const gradient = e.kind === "shape" && e.gradient && !hasText && !drawn ? `linear-gradient(${e.gradient.angle}deg, ${e.gradient.from}, ${e.gradient.to})` : undefined;
  if (gradient) body.background = gradient;
  const inner = (
    <>
      {e.kind === "image" && image && <img className="cf-cv__img" src={image.src} alt={image.decorative ? "" : image.alt} data-fit={e.fit} style={{ objectPosition: `${image.focal.x * 100}% ${image.focal.y * 100}%` }} draggable={false} />}
      {e.kind === "icon" && (
        <span className="cf-cv__icon" role={!interactive && e.label ? "img" : undefined} aria-label={!interactive ? e.label : undefined}>
          <Icon name={e.icon ?? "sparkles"} />
        </span>
      )}
      {drawn && <ShapeArt e={e} filled={!!look.surface && look.surface !== "none"} outline={!!look.outline} gradient={e.kind === "shape" && !!e.gradient && !hasText} />}
      {e.kind === "line" && <LineArt e={e} label={e.label} />}
      {e.kind === "audio" && (e.audio ? <CanvasMedia e={e} /> : edit ? <span className="cf-cv__placeholder">Audio: add a file</span> : null)}
      {e.kind === "video" &&
        (e.video ? (
          <CanvasMedia e={e} />
        ) : edit ? (
          <span className="cf-cv__placeholder">Video: add a file</span>
        ) : null)}
      {(e.kind === "text" || e.kind === "shape" || e.kind === "button") && hasText && <Rich as="span" html={text} className="cf-cv__text cf-prose" />}
    </>
  );
  const common = {
    className: "cf-cv__body",
    "data-surface": look.surface && look.surface !== "none" ? look.surface : undefined,
    "data-outline": look.outline || undefined,
    "data-shadow": look.shadow || undefined,
    "data-shape": e.shape,
    "data-drawn": drawn || undefined,
    "data-size": e.textSize,
    "data-align": e.align,
    "data-valign": e.valign,
    style: body,
  };
  return (
    <div
      className="cf-cv__el"
      data-kind={e.kind}
      data-el={e.id}
      data-enter={e.entrance.effect !== "none" ? e.entrance.effect : undefined}
      data-entered={entered || undefined}
      data-visible={visible}
      data-ghost={edit && state.visible[e.id] === false ? true : undefined}
      data-empty={(e.kind === "shape" || e.kind === "text") && !hasText && !interactive ? true : undefined}
      data-hide-t={hiddenOn(e, content, "tablet") || undefined}
      data-hide-p={hiddenOn(e, content, "phone") || undefined}
      style={outer as CSSProperties}
      aria-hidden={visible ? undefined : true}
    >
      {interactive && !edit ? (
        <button
          type="button"
          {...common}
          className="cf-cv__body cf-cv__hit"
          aria-label={e.kind === "image" || e.kind === "icon" || !hasText ? accessibleName({ ...e, text }) || undefined : e.label || undefined}
          aria-pressed={pressed === undefined ? undefined : pressed}
          tabIndex={visible ? undefined : -1}
          onClick={() => onClick(e.id)}
          onPointerEnter={() => onHover(e.id, true)}
          onPointerLeave={() => onHover(e.id, false)}
          onFocus={() => onHover(e.id, true)}
          onBlur={() => onHover(e.id, false)}
        >
          {inner}
        </button>
      ) : (
        <div {...common}>{inner}</div>
      )}
    </div>
  );
}

/**
 * The custom canvas: elements placed freely on a fixed-shape stage, layered,
 * with states, triggers, variables and an entrance timeline. On narrow screens
 * it stacks the elements in reading order (or scales, if the author chose).
 */
export { RATIO as CANVAS_RATIO };

export function CanvasBlock({ block }: BlockProps<CB>) {
  const t = useT();
  const c = block.content;
  const editing = useEditing();
  const { reduced } = useMotionTokens();
  const { markComplete, goToLesson, lessonIds } = useRuntime();
  const lessonId = useContext(LessonIdContext);
  const stage = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<CanvasState>(() => initialCanvasState(c));
  const [hover, setHover] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [entered, setEntered] = useState(false);
  const [announce, setAnnounce] = useState("");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stateRef = useRef(state);
  stateRef.current = state;

  const rule = useMemo(() => completionRule(c), [c]);
  // Elements whose click toggles their own selection read as toggle buttons.
  const toggles = useMemo(() => new Set(c.triggers.filter((t) => t.on === "click" && t.actions.some((a) => a.target === t.element && (a.do === "toggle-selected" || (a.do === "set-state" && a.state === "selected")))).map((t) => t.element!)), [c]);

  // A new version of the content (the editor, a co-author) starts over.
  useEffect(() => setState(initialCanvasState(c)), [c]);

  const effects = useCallback(
    (list: CanvasEffect[]) => {
      for (const fx of list) {
        if (fx.kind === "complete") markComplete(block.id);
        else if (fx.kind === "go-to-lesson") goToLesson?.(fx.lessonId);
        else if (fx.kind === "next-lesson") {
          const next = lessonIds[lessonIds.indexOf(lessonId ?? "") + 1];
          if (next) goToLesson?.(next);
        } else if (fx.kind === "open-url") {
          const to = safeHref(fx.url);
          if (to) window.open(to, "_blank", "noopener,noreferrer");
        }
        else if (fx.kind === "replay") {
          setEntered(false);
          requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true)));
        }
      }
    },
    [block.id, markComplete, goToLesson, lessonIds, lessonId],
  );

  /** Apply a step: new state, side effects, and a spoken summary of what appeared. */
  const commit = useCallback(
    (r: { state: CanvasState; effects: CanvasEffect[] }) => {
      const before = stateRef.current;
      const appeared = c.elements.filter((e) => r.state.visible[e.id] && !before.visible[e.id]).map((e) => plain(canvasText(e.text, c, r.state.values)) || e.label || e.image?.alt || "").filter(Boolean);
      stateRef.current = r.state;
      setState(r.state);
      if (appeared.length) setAnnounce(appeared.map((t) => (/[.!?:]$/.test(t) ? t : `${t}.`)).join(" "));
      effects(r.effects);
      if (rule === "visit-all" && clickTargets(c).every((id) => r.state.visited[id])) markComplete(block.id);
    },
    [c, effects, rule, markComplete, block.id],
  );
  const run = useCallback((match: (t: CanvasTrigger) => boolean) => commit(runTriggers(c, stateRef.current, match)), [c, commit]);

  // The timeline starts when the canvas comes into view: entrances, enter-view and time triggers.
  useEffect(() => {
    if (editing) return;
    const el = stage.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries.some((x) => x.isIntersecting) && (setStarted(true), io.disconnect()), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, [editing]);
  useEffect(() => {
    if (!started) return;
    setEntered(true);
    if (rule === "view") markComplete(block.id);
    run((t) => t.on === "enter-view");
    for (const t of c.triggers) if (t.on === "time" && t.at !== undefined) timers.current.push(setTimeout(() => run((x) => x.id === t.id), t.at * 1000));
    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [started]); // eslint-disable-line react-hooks/exhaustive-deps

  const onHover = (id: string, on: boolean) => {
    setHover(on ? id : (h) => (h === id ? null : h));
    if (on && !editing) run((t) => t.on === "hover" && t.element === id);
  };
  const onClick = (id: string) => !editing && commit(clickElement(c, stateRef.current, id));

  return (
    <Frame block={block}>
      <CanvasStage
        content={c}
        state={state}
        stageRef={stage}
        hover={hover}
        pressedFor={(id) => (toggles.has(id) ? !!state.selected[id] : undefined)}
        entered={entered || editing || reduced}
        ready={editing || reduced}
        onClick={onClick}
        onHover={onHover}
        announce={announce}
      />
      {c.elements.map((e) =>
        (e.audio || e.video) && e.transcript && plain(e.transcript) ? (
          <details key={e.id} className="cf-transcript">
            <summary>
              {t("transcript")}
              {e.label && `: ${e.label}`}
            </summary>
            <Rich html={e.transcript} className="cf-prose" />
          </details>
        ) : null,
      )}
    </Frame>
  );
}

/**
 * The stage and its elements, shared by the player and the studio's canvas
 * editor (which passes `edit`: everything shows, nothing is clickable).
 */
export function CanvasStage({
  content: c, state, stageRef, hover = null, pressedFor, entered = true, ready = true, onClick = () => {}, onHover = () => {}, announce = "", edit = false, device,
}: {
  content: CB["content"]; state: CanvasState; stageRef?: Ref<HTMLDivElement>; hover?: string | null; pressedFor?: (id: string) => boolean | undefined;
  entered?: boolean; ready?: boolean; onClick?: (id: string) => void; onHover?: (id: string, on: boolean) => void; announce?: string; edit?: boolean;
  /** Show this device's layout whatever the screen size (the studio). */
  device?: CanvasDevice;
}) {
  const t = useT();
  const forced = useContext(CanvasDeviceContext);
  const dev = device ?? forced;
  const ratio = RATIO[c.aspect];
  const interactive = useMemo(() => interactiveIds(c), [c]);
  // DOM order is the reading order (the author's, or top to bottom, left to right); z-index keeps the layer order.
  const ordered = useMemo(() => {
    const layer = new Map(c.elements.map((e, i) => [e.id, i]));
    return canvasReadingOrder(c).map((e) => ({ e, layer: layer.get(e.id)! }));
  }, [c]);
  return (
    <div
      className="cf-cv"
      // With a phone layout, phones use it instead of stacking or scaling.
      data-small={c.devices?.phone ? "layout" : c.small}
      data-tablet={c.devices?.tablet ? "" : undefined}
      data-phone={c.devices?.phone ? "" : undefined}
      data-device={dev}
      data-edit={edit || undefined}
      style={{ "--cf-cv-ratio": ratio, "--cf-cv-ratio-t": c.devices?.tablet ? canvasRatio(c, "tablet") : undefined, "--cf-cv-ratio-p": c.devices?.phone ? canvasRatio(c, "phone") : undefined } as CSSProperties}
    >
      <div ref={stageRef} className="cf-cv__stage" role="group" aria-label={c.title || t("interactiveCanvas")} data-ready={ready || undefined}>
        {ordered.map(({ e, layer }) => (
          <CanvasEl
            key={e.id}
            e={e}
            layer={layer}
            ratio={ratio}
            interactive={interactive.has(e.id)}
            pressed={pressedFor?.(e.id)}
            state={state}
            hover={hover === e.id}
            values={state.values}
            content={c}
            entered={entered}
            onClick={onClick}
            onHover={onHover}
            edit={edit}
          />
        ))}
      </div>
      {!edit && (
        <p className="cf-sr" aria-live="polite">
          {announce}
        </p>
      )}
    </div>
  );
}

/** An audio or video element's player. */
function CanvasMedia({ e }: { e: CanvasElement }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  useNoSkip(ref, e.preventSkip);
  if (e.kind === "audio") return <audio ref={ref} className="cf-cv__media" controls preload="metadata" src={e.audio} aria-label={e.label || "Audio"} />;
  return (
    <video ref={ref} className="cf-cv__media" controls preload="metadata" playsInline src={e.video} aria-label={e.label || "Video"}>
      {e.captionsSrc && <track kind="captions" src={e.captionsSrc} default />}
    </video>
  );
}
