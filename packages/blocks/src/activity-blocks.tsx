import "@carmia/schema/labels/blocks";
import type { LabelKey } from "@carmia/schema/labels";
import type { BlockOf } from "@carmia/schema";
import { AnimatePresence, motion, useMotionTokens } from "@carmia/motion";
import { ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUp, ArrowUpLeft, ArrowUpRight, Flag, Lightbulb, TriangleAlert, Check, ChevronLeft, ChevronRight, CircleCheck, CircleQuestionMark, CircleX, Heart, Info, MapPin, MessageCircle, Plus, RotateCcw, Search, Star, X } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Frame, Rich, Txt, useBlockSetter, useEditing, useLocale, useRuntime, useT, type BlockProps, NarrationSlot, Said } from "./core.tsx";
import { shuffled } from "./questions.ts";
import { VideoSlot, ZoomImg } from "./media-blocks.tsx";
import { applyEffects, emotionImage, initialValues, interpolate, isDecision, isEnding, routeFrom, startScene, type Values } from "@carmia/schema/scenario";

/* -------------------------------------------------------- labeled graphic */

type MarkerIconName = NonNullable<BlockOf<"labeled-graphic">["content"]["markers"][number]["icon"]>;
const MARKER_GLYPHS: Partial<Record<MarkerIconName, typeof Plus>> = { plus: Plus, info: Info, question: CircleQuestionMark, check: Check, close: X, heart: Heart, pin: MapPin, star: Star, search: Search, arrow: ArrowRight, "arrow-left": ArrowLeft, "arrow-up": ArrowUp, "arrow-down": ArrowDown, "arrow-up-left": ArrowUpLeft, "arrow-up-right": ArrowUpRight, "arrow-down-left": ArrowDownLeft, "arrow-down-right": ArrowDownRight, alert: TriangleAlert, lightbulb: Lightbulb, flag: Flag };

/** What a marker shows: its icon (Rise's marker styles), its number, or a dot that becomes a tick once viewed. */
function MarkerGlyph({ icon, mark, n, numbered, visited }: { mark?: string; icon?: MarkerIconName; n: number; numbered: boolean; visited: boolean }) {
  if (mark?.trim()) return <span data-long={mark.trim().length > 2 || undefined}>{mark.trim()}</span>;
  if (icon === "number" || (!icon && numbered)) return <>{n}</>;
  if (icon === "dot") return <span className="cf-hotspot__dot" aria-hidden />;
  const G = icon && MARKER_GLYPHS[icon];
  if (G) return <G size="0.85em" strokeWidth={2.6} aria-hidden />;
  return visited ? <Check size="0.75em" strokeWidth={3.2} /> : null;
}

type CardSizes = { width: number; height: number; card: number; gap: number };

/** Where a marker's card goes so that all of it stays in the block, whatever its length: on the author's side if there's
 *  room, else below or above the marker, else beside it, else under the picture. A card taller than the picture starts
 *  at the picture's top, and the block grows with it (`grow`), so the next block is never covered. */
function placeCard(m: { x: number; y: number; side?: "left" | "right" }, { width, height, card, gap }: CardSizes) {
  const wide = Math.min(320, width * 0.8);
  const roomAt = (side: "left" | "right") => (side === "right" ? 1 - m.x : m.x) * width - gap;
  const beside = (side: "left" | "right") => {
    const tall = card > height;
    return {
      side,
      grow: tall ? card : undefined,
      style: {
        left: `calc(${m.x * 100}% ${side === "right" ? "+" : "-"} ${gap}px)`,
        top: tall ? 0 : `${m.y * 100}%`,
        width: Math.min(wide, roomAt(side)),
        translate: `${side === "right" ? "0" : "-100%"} ${tall ? 0 : -m.y * 100}%`,
      },
    };
  };
  if (m.side && roomAt(m.side) >= 200) return beside(m.side);
  const half = width ? wide / 2 / width : 0;
  const edge = Math.max(0.22, half);
  const upright = (side: "above" | "below") => ({ side, grow: undefined, style: { left: `${Math.min(1 - edge, Math.max(edge, m.x)) * 100}%`, top: `${m.y * 100}%` } });
  const fits = { above: m.y * height - gap - card >= 0, below: m.y * height + gap + card <= height };
  const [first, second] = m.y > 0.55 ? (["above", "below"] as const) : (["below", "above"] as const);
  if (fits[first] || !card || !height) return upright(first); // not measured yet: the usual side
  if (fits[second]) return upright(second);
  const wider = m.x > 0.5 ? "left" : "right";
  if (roomAt(wider) >= 200) return beside(wider);
  return { side: "under" as const, grow: undefined, style: {} };
}

export function LabeledGraphicBlock({ block }: BlockProps<BlockOf<"labeled-graphic">>) {
  const { image, markers } = block.content;
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const { markComplete } = useRuntime();
  const setField = useBlockSetter();
  const [open, setOpen] = useState<string | null>(null);
  const [visited, setVisited] = useState<Set<string>>(new Set());
  const stage = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const uid = useId();
  const active = markers.find((m) => m.id === open);
  const card = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<CardSizes>({ width: 0, height: 0, card: 0, gap: 30 });
  const place = active && placeCard(active, sizes);
  // The picture is measured from the start, the card before it's painted, and both again when they change size (a
  // picture loads, text is edited).
  useLayoutEffect(() => {
    const [picture, pop] = [stage.current, card.current];
    if (!picture) return;
    const measure = () => {
      const next = { width: picture.clientWidth, height: picture.clientHeight, card: pop?.offsetHeight ?? 0, gap: parseFloat(getComputedStyle(picture).fontSize) * 1.7 };
      setSizes((was) => (Object.keys(next) as (keyof CardSizes)[]).every((k) => was[k] === next[k]) ? was : next);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(picture);
    if (pop) watch.observe(pop, { box: "border-box" });
    return () => watch.disconnect();
  }, [open]);

  useEffect(() => {
    if (markers.length && visited.size === markers.length) markComplete(block.id);
  }, [visited, markers.length, block.id, markComplete]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      buttons.current.get(open)?.focus();
      setOpen(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);

  const toggle = (id: string) => {
    setOpen((o) => (o === id ? null : id));
    setVisited((v) => new Set(v).add(id));
  };
  /** Previous / next marker (Rise's arrows), wrapping round. `focus` says what gets focus afterwards. */
  const rtl = useLocale().dir === "rtl";
  const navFocus = useRef<"prev" | "next" | "marker" | null>(null);
  const step = (dir: -1 | 1, focus: "prev" | "next" | "marker") => {
    if (!markers.length) return;
    const at = Math.max(0, markers.findIndex((m) => m.id === open));
    const next = markers[(at + dir + markers.length) % markers.length]!;
    navFocus.current = focus;
    setOpen(next.id);
    setVisited((v) => new Set(v).add(next.id));
  };
  // After stepping, keep focus where the person was: on the same arrow in the card, or on the new marker.
  useEffect(() => {
    const f = navFocus.current;
    navFocus.current = null;
    if (!f || !open) return;
    if (f === "marker") return void buttons.current.get(open)?.focus();
    // Next frame, once the card shows this marker; cancelled if the card closes or moves on first (a quick Escape).
    const raf = requestAnimationFrame(() => document.getElementById(`${uid}-${f}`)?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open, uid]);
  /** Arrow keys: with a card open, ←/→ step through the markers; on a marker with none open, they move between markers. */
  const onKey = (e: React.KeyboardEvent) => {
    if (setField || (e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, select, [contenteditable], audio, video, .cf-narration")) return;
    const dir = ((e.key === "ArrowRight" ? 1 : -1) * (rtl ? -1 : 1)) as 1 | -1;
    const onMarker = el.classList.contains("cf-hotspot");
    if (open) {
      e.preventDefault();
      step(dir, onMarker ? "marker" : dir === 1 ? "next" : "prev");
    } else if (onMarker) {
      e.preventDefault();
      const at = markers.findIndex((m) => buttons.current.get(m.id) === el);
      buttons.current.get(markers[(at + dir + markers.length) % markers.length]!.id)?.focus();
    }
  };
  /** Editor: drag a marker to move it. */
  const drag = (e: React.PointerEvent, index: number) => {
    if (!setField || !stage.current) return;
    e.preventDefault();
    const rect = stage.current.getBoundingClientRect();
    const el = e.currentTarget as HTMLElement;
    const move = (ev: PointerEvent) => {
      el.style.left = `${Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width)) * 100}%`;
      el.style.top = `${Math.min(1, Math.max(0, (ev.clientY - rect.top) / rect.height)) * 100}%`;
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const x = +Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width)).toFixed(3);
      const y = +Math.min(1, Math.max(0, (ev.clientY - rect.top) / rect.height)).toFixed(3);
      setField(["content", "markers", index], { ...markers[index], x, y });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <Frame block={block} itemCount={markers.length}>
      <div className="cf-hotspots" data-variant={block.variant} data-accent={block.content.markerColor?.toLowerCase()} onKeyDown={onKey}>
        {/* The stage is exactly the picture, so markers' x/y always land on it. The card is its sibling, so on
            phones it sits under the picture without stretching the stage (which would move the markers). */}
        <div className="cf-hotspots__area" style={{ minHeight: place?.grow }}>
          <div className="cf-hotspots__stage" ref={stage}>
            <img src={image.src} alt={image.alt} className="cf-hotspots__img" />
            {markers.map((m, i) => (
              <motion.button
                key={m.id}
                ref={(el: HTMLButtonElement | null) => {
                  if (el) buttons.current.set(m.id, el);
                }}
                className="cf-hotspot"
                style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }}
                aria-expanded={open === m.id}
                aria-controls={`${uid}-pop`}
                aria-label={`${i + 1}. ${m.title}${visited.has(m.id) ? ` ${t("viewed")}` : ""}`}
                data-open={open === m.id || undefined}
                data-visited={visited.has(m.id) || undefined}
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ type: "spring", stiffness: 420, damping: 22, delay: reduced ? 0 : 0.2 + i * tokens.stagger }}
                onClick={() => toggle(m.id)}
                onPointerDown={setField ? (e) => drag(e, i) : undefined}
              >
                <MarkerGlyph icon={m.icon} mark={m.mark} n={i + 1} numbered={block.variant === "numbered"} visited={visited.has(m.id)} />
              </motion.button>
            ))}
          </div>
          <AnimatePresence>
            {active && place && (
              <motion.div
                // One card for the whole block: stepping to another marker moves it and swaps its content.
                key="pop"
                ref={card}
                id={`${uid}-pop`}
                role="region"
                aria-label={active.title}
                className="cf-hotspot__pop"
                data-surface="raised"
                data-side={place.side}
                style={place.style}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: place.side === "above" ? 8 : -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12 } }}
                transition={{ type: "spring", stiffness: 480, damping: 34 }}
              >
                <button className="cf-iconbtn cf-hotspot__close" aria-label={t("close")} onClick={() => (buttons.current.get(active.id)?.focus(), setOpen(null))}>
                  <X size="1em" />
                </button>
                <Txt as={block.content.headingLevel ?? "p"} className="cf-hotspot__title" value={active.title} field={["content", "markers", markers.indexOf(active), "title"]} placeholder="Label" />
                {active.narration?.position === "top" && <NarrationSlot key={active.id} narration={active.narration} label={active.title} />}
                <Rich html={active.body} className="cf-prose" field={["content", "markers", markers.indexOf(active), "body"]} placeholder="Describe this point" />
                {active.media && <ZoomImg media={active.media} className="cf-hotspot__media" zoom={block.content.zoom} id={active.id} />}
                <VideoSlot key={`${active.id}-v`} video={active.video} />
                {active.narration?.position !== "top" && <NarrationSlot key={active.id} narration={active.narration} label={active.title} />}
                {markers.length > 1 && (
                  <div className="cf-hotspot__nav">
                    <button type="button" id={`${uid}-prev`} className="cf-iconbtn" aria-label={t("previousMarker")} onClick={() => step(-1, "prev")}>
                      <ChevronLeft size="1.1em" aria-hidden />
                    </button>
                    <span className="cf-hotspot__count">{t("markerOf", { n: markers.indexOf(active) + 1, total: markers.length })}</span>
                    <button type="button" id={`${uid}-next`} className="cf-iconbtn" aria-label={t("nextMarker")} onClick={() => step(1, "next")}>
                      <ChevronRight size="1.1em" aria-hidden />
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <p className="cf-hotspots__hint" aria-live="polite">
          {setField ? "Drag markers to move them; add markers in the block settings." : `${visited.size} of ${markers.length} explored`}
        </p>
      </div>
    </Frame>
  );
}

/* ----------------------------------------------------------------- sorting */

export function SortingBlock({ block }: BlockProps<BlockOf<"sorting">>) {
  const { instructions, categories, items, feedback } = block.content;
  const t = useT();
  const editing = useEditing();
  const { reduced } = useMotionTokens();
  const { markComplete } = useRuntime();
  const [round, setRound] = useState(0);
  const order = useMemo(() => shuffled(items, `${block.id}:${round}`), [items, block.id, round]);
  const [placed, setPlaced] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [announce, setAnnounce] = useState("");
  const uid = useId();
  const pool = order.filter((it) => !placed[it.id]);
  const allPlaced = pool.length === 0;
  const correct = items.filter((it) => placed[it.id] === it.categoryId).length;
  const title = (id: string) => categories.find((c) => c.id === id)?.title ?? "";

  // Placing, checking and trying again take away the button that was pressed. The keyboard goes on to the next item
  // (then to "Check answers", then to the result) rather than back to the top of the page.
  const root = useRef<HTMLDivElement>(null);
  const goOn = useRef<{ at: number; keyboard: boolean } | null>(null);
  const press = (e: { detail: number }) => (goOn.current = { at: Math.max(0, pool.findIndex((it) => it.id === selected)), keyboard: e.detail === 0 });
  useEffect(() => {
    const from = goOn.current;
    goOn.current = null;
    const had = document.activeElement;
    if (!from || (had && had !== document.body && !had.matches(":disabled"))) return;
    const left = root.current?.querySelectorAll<HTMLElement>(".cf-sort__pool .cf-sort__item");
    const to = checked ? root.current?.querySelector<HTMLElement>(".cf-kc__feedback") : (left?.[from.at] ?? left?.[0] ?? root.current?.querySelector<HTMLElement>(".cf-kc__actions .cf-btn"));
    // A tap or a click doesn't move the page.
    to?.focus({ preventScroll: !from.keyboard });
  }, [placed, checked]);

  const place = (itemId: string, categoryId: string | null) => {
    setPlaced((p) => {
      const n = { ...p };
      if (categoryId) n[itemId] = categoryId;
      else delete n[itemId];
      return n;
    });
    setSelected(null);
    const it = items.find((x) => x.id === itemId);
    setAnnounce(categoryId ? t("placedIn", { item: it?.text ?? "", category: title(categoryId) }) : t("movedBack", { item: it?.text ?? "" }));
  };
  /** Drag and drop: whatever drop zone is under the pointer when released. */
  const dropAt = (itemId: string, point: { x: number; y: number }) => {
    const el = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>("[data-drop]");
    if (!el || el.dataset.block !== block.id) return;
    place(itemId, el.dataset.drop === "pool" ? null : el.dataset.drop!);
  };
  const check = () => {
    setChecked(true);
    markComplete(block.id);
  };
  const retry = () => {
    setPlaced((p) => Object.fromEntries(Object.entries(p).filter(([id, c]) => items.find((x) => x.id === id)?.categoryId === c)));
    setChecked(false);
    setRound((r) => r + 1);
  };

  const item = (it: (typeof items)[number]) => (
    <SortItem
      key={it.id}
      id={it.id}
      text={it.text}
      layoutId={reduced ? undefined : `${uid}-${it.id}`}
      state={checked && placed[it.id] ? (placed[it.id] === it.categoryId ? "correct" : "incorrect") : selected === it.id ? "selected" : undefined}
      pressed={selected === it.id}
      disabled={checked || editing}
      draggable={!checked && !editing && !reduced}
      onSelect={() => setSelected((s) => (s === it.id ? null : it.id))}
      onDrop={(pt) => dropAt(it.id, pt)}
    />
  );

  return (
    <Frame block={block}>
      <div className="cf-sort" data-surface="raised" ref={root}>
        {(instructions || editing) && <Rich html={instructions ?? ""} className="cf-prose cf-sort__intro" field={["content", "instructions"]} placeholder="Instructions (optional)" />}
        <div className="cf-sort__pool" data-drop="pool" data-block={block.id} aria-label={t("itemsToSort")} role="group">
          {pool.map(item)}
          {allPlaced && !checked && <p className="cf-sort__done">{t("allPlaced")}</p>}
          {selected && placed[selected] && (
            <button className="cf-btn cf-btn--ghost cf-sort__back" onClick={(e) => (press(e), place(selected, null))}>
              {t("moveBack")}
            </button>
          )}
        </div>
        <div className="cf-sort__cats" style={{ gridTemplateColumns: `repeat(${Math.min(categories.length, 4)}, minmax(0, 1fr))` }}>
          {categories.map((c, ci) => (
            <div key={c.id} className="cf-sort__cat" data-drop={c.id} data-block={block.id} data-armed={(selected && !checked) || undefined}>
              <Txt as="p" className="cf-sort__cattitle" value={c.title} field={["content", "categories", ci, "title"]} placeholder="Category" />
              <div className="cf-sort__catitems" role="group" aria-label={c.title}>
                {order.filter((it) => placed[it.id] === c.id).map(item)}
              </div>
              {selected && !checked && placed[selected] !== c.id && (
                <button className="cf-sort__drop" onClick={(e) => (press(e), place(selected, c.id))}>
                  {t("placeHere", { item: items.find((x) => x.id === selected)?.text ?? "" })}
                </button>
              )}
            </div>
          ))}
        </div>
        <p className="cf-sr" aria-live="polite">
          {announce}
        </p>
        <AnimatePresence initial={false}>
          {checked && (
            <motion.div className="cf-kc__feedback" role="status" tabIndex={-1} data-result={correct === items.length ? "correct" : "incorrect"} initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}>
              <div className="cf-kc__feedback-inner" data-result={correct === items.length ? "correct" : "incorrect"}>
                <span className="cf-kc__feedback-icon" aria-hidden>
                  {correct === items.length ? <CircleCheck size="1.4em" /> : <CircleX size="1.4em" />}
                </span>
                <div>
                  <p className="cf-kc__verdict">
                    {t("correctOf", { n: correct, total: items.length })}
                  </p>
                  {(correct === items.length ? feedback.correct : feedback.incorrect) && <Rich html={(correct === items.length ? feedback.correct : feedback.incorrect)!} className="cf-prose" />}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="cf-kc__actions">
          {!checked ? (
            <button className="cf-btn" onClick={(e) => (press(e), check())} disabled={!allPlaced || editing}>
              {t("checkAnswers")}
            </button>
          ) : (
            correct < items.length && (
              <button className="cf-btn cf-btn--ghost" onClick={(e) => (press(e), retry())}>
                <RotateCcw size="1em" aria-hidden /> {t("tryAgain")}
              </button>
            )
          )}
        </div>
      </div>
    </Frame>
  );
}

function SortItem(p: { id: string; text: string; layoutId?: string; state?: "correct" | "incorrect" | "selected"; pressed: boolean; disabled: boolean; draggable: boolean; onSelect: () => void; onDrop: (pt: { x: number; y: number }) => void }) {
  const t = useT();
  return (
    <motion.button
      layout={!!p.layoutId}
      layoutId={p.layoutId}
      className="cf-sort__item"
      data-state={p.state}
      aria-pressed={p.pressed}
      disabled={p.disabled}
      drag={p.draggable}
      dragSnapToOrigin
      whileDrag={{ scale: 1.06, zIndex: 20, boxShadow: "var(--cf-shadow-3)" }}
      // Motion reports page coordinates; elementFromPoint wants viewport ones.
      onDragEnd={(_, info) => p.onDrop({ x: info.point.x - window.scrollX, y: info.point.y - window.scrollY })}
      onClick={p.onSelect}
      transition={{ type: "spring", stiffness: 500, damping: 36 }}
    >
      <Said text={p.text} />
      {p.state === "correct" && <Check size="0.95em" strokeWidth={3} aria-label={t("correct")} />}
      {p.state === "incorrect" && <X size="0.95em" strokeWidth={3} aria-label={t("incorrect")} />}
    </motion.button>
  );
}

/* ---------------------------------------------------------------- scenario */

export function ScenarioBlock({ block }: BlockProps<BlockOf<"scenario">>) {
  const c = block.content;
  const { title, scenes, variables, characters } = c;
  const t = useT();
  const editing = useEditing();
  const { tokens, reduced } = useMotionTokens();
  const { markComplete } = useRuntime();
  const first = startScene(c);
  const [sceneId, setSceneId] = useState(first.id);
  const [values, setValues] = useState<Values>(() => initialValues(c));
  const [chosen, setChosen] = useState<string | null>(null);
  const [steps, setSteps] = useState(0);
  const [said, setSaid] = useState("");
  // Rise's start card: shown first, until the learner starts (the editor goes straight to the scenes).
  const [started, setStarted] = useState(!c.intro || editing);
  // The conversation so far (shown by the chat style): what each speaker said, and the learner's replies.
  const [log, setLog] = useState<{ key: number; who: "them" | "you"; name?: string; html: string }[]>([]);
  const chat = block.variant === "chat";
  const heading = useRef<HTMLDivElement>(null);
  const scene = scenes.find((s) => s.id === sceneId) ?? first;
  const choice = scene.choices.find((x) => x.id === chosen);
  const ending = isEnding(scene);
  const decision = isDecision(scene);
  const index = scenes.indexOf(scene);
  const firstEnding = scenes.find(isEnding);

  useEffect(() => {
    if (ending && !editing) markComplete(block.id);
  }, [ending, editing, block.id, markComplete]);
  // Each scene's bubble takes focus when it mounts (after the previous one has animated out).
  const focusBubble = useCallback(
    (el: HTMLDivElement | null) => {
      heading.current = el;
      if (el && steps) {
        el.focus({ preventScroll: true });
        if (chat) el.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
      }
    },
    [steps, chat, reduced],
  );

  /** Move to a scene; decision scenes without text route straight through (guarding against loops). */
  const go = (next: string | undefined, vals: Values) => {
    let id = next === "end" || !scenes.some((s) => s.id === next) ? (firstEnding?.id ?? first.id) : next!;
    for (let hops = 0; hops < 20; hops++) {
      const s = scenes.find((x) => x.id === id)!;
      if (!isDecision(s) || s.text.replace(/<[^>]+>/g, "").trim()) break;
      const to = routeFrom(s, vals);
      id = to && scenes.some((x) => x.id === to) ? to : (firstEnding?.id ?? first.id);
    }
    setChosen(null);
    setSteps((n) => n + 1);
    setSceneId(id);
  };
  const record = (...lines: { who: "them" | "you"; name?: string; html: string }[]) => setLog((l) => [...l, ...lines.map((x, i) => ({ ...x, key: l.length + i }))]);
  const pick = (id: string) => {
    const ch = scene.choices.find((x) => x.id === id)!;
    record({ who: "them", name: speaking ? speaker?.name : undefined, html: text(scene.text) }, { who: "you", html: `<p>${ch.text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>` });
    const next = applyEffects(values, ch.effects);
    // Tell screen-reader users what changed in the visible counters.
    setSaid(variables.filter((v) => v.show && next[v.id] !== values[v.id]).map((v) => `${v.name} is now ${next[v.id]}`).join(". "));
    setValues(next);
    // The feedback bubble takes focus too, so keyboard and screen-reader users land on it.
    if (ch.feedback) (setChosen(id), setSteps((n) => n + 1));
    else go(ch.next, next);
  };
  const restart = () => {
    const v = initialValues(c);
    setValues(v);
    setSaid("");
    setLog([]);
    go(first.id, v);
  };

  // Feedback can come with an expression of its own.
  const emotion = (choice?.feedback && choice.emotion) || scene.emotion;
  /** The scene's words are the character's own (feedback always is). */
  const speaking = !!choice || scene.speaking !== false;
  // The speaker: a cast member with this scene's expression, or a one-off character.
  const cast = characters.find((x) => x.id === scene.characterId);
  const speaker = cast ? { name: cast.name, image: emotionImage(cast.images, emotion) } : scene.character;
  const bg = scene.background ?? first.background;
  const shown = variables.filter((v) => v.show);
  const text = (html: string) => (editing ? html : interpolate(html, variables, values));

  return (
    <Frame block={block}>
      <div className="cf-scenario__stage" data-has-bg={bg ? "" : undefined}>
        {bg && (
          <AnimatePresence initial={false}>
            <motion.img key={bg.src} src={bg.src} alt="" className="cf-scenario__bg" data-sharp={(scene.background ? scene : first).blur === false || undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: tokens.durationBase * 1.5 }} />
          </AnimatePresence>
        )}
        {!started && c.intro ? (
          <div className="cf-scenario__inner" data-intro="">
            <div className="cf-scenario__intro" data-surface="raised">
              {c.intro.image && <img className="cf-scenario__intro-img" src={c.intro.image.src} alt={c.intro.image.decorative ? "" : c.intro.image.alt} />}
              <div className="cf-scenario__intro-text">
                {(c.intro.heading || title) && <Txt as={c.headingLevel ?? "h3"} className="cf-scenario__intro-title" value={c.intro.heading || title} />}
                {c.intro.body && <Rich html={c.intro.body} className="cf-prose" />}
                <button
                  className="cf-btn"
                  onClick={() => {
                    setStarted(true);
                    setSteps((n) => n + 1); // the first line of dialogue takes focus
                  }}
                >
                  {c.intro.startLabel || t("begin")} <ArrowRight size="1em" aria-hidden />
                </button>
              </div>
            </div>
          </div>
        ) : (
        <div className="cf-scenario__inner" data-chat={chat ? "" : undefined}>
          <div className="cf-scenario__top">
            {(title || editing) && <Txt as={c.headingLevel ?? "p"} className="cf-scenario__title" value={title} field={["content", "title"]} placeholder="Scenario title" />}
            {shown.length > 0 && (
              <dl className="cf-scenario__vars" aria-label={t("yourProgress")}>
                {shown.map((v) => (
                  <div key={v.id} className="cf-scenario__var">
                    <dt><Said text={v.name} /></dt>
                    <dd>
                      <motion.span key={values[v.id]} initial={reduced ? false : { scale: 1.35 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 18 }}>
                        {values[v.id] ?? v.initial}
                      </motion.span>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <p className="cf-sr" aria-live="polite">
            {said}
          </p>
          <div className={chat ? "cf-scenario__chat" : "cf-scenario__flow"}>
          {chat && (
            // The character's photo beside the conversation (decorative: the bubbles name the speaker).
            <div className="cf-scenario__portrait" aria-hidden>
              {speaker?.image ? <img src={speaker.image.src} alt="" /> : speaker ? <span className="cf-scenario__portrait-initial">{speaker.name.slice(0, 1)}</span> : null}
            </div>
          )}
          <div className="cf-scenario__thread">
          {chat && log.length > 0 && (
            <ol className="cf-scenario__log" aria-label={t("conversation")}>
              {log.map((l) => (
                <li key={l.key} className="cf-scenario__line" data-who={l.who}>
                  <div className="cf-scenario__said" data-surface={l.who === "you" ? "brand-tint" : "raised"}>
                    <p className="cf-scenario__name">{l.who === "you" ? t("you") : l.name}</p>
                    <Rich html={l.html} className="cf-prose" />
                  </div>
                </li>
              ))}
            </ol>
          )}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={scene.id + (choice?.id ?? "")}
              className="cf-scenario__scene"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: tokens.distance * 0.6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              transition={{ duration: tokens.durationBase, ease: tokens.ease }}
            >
              <div className="cf-scenario__speaker">
                {speaker?.image ? (
                  <motion.img key={speaker.image.src} src={speaker.image.src} alt="" className="cf-scenario__avatar" data-emotion={cast ? emotion : undefined} initial={reduced ? false : { scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 380, damping: 22 }} />
                ) : speaker ? (
                  <span className="cf-scenario__avatar cf-scenario__avatar--initial" aria-hidden>
                    {speaker.name.slice(0, 1)}
                  </span>
                ) : null}
                <div className="cf-scenario__bubble" data-surface="raised" data-aside={!speaking || undefined} tabIndex={-1} ref={focusBubble} aria-live="polite">
                  {speaker && speaking && (
                    <p className="cf-scenario__name">
                      <Said text={speaker.name} />
                      {cast && emotion !== "neutral" && <span className="cf-sr"> {t("looks", { emotion: t(`emotion_${emotion}` as LabelKey) })}</span>}
                    </p>
                  )}
                  {choice ? <Rich html={text(choice.feedback!)} className="cf-prose" /> : <Rich html={text(scene.text)} className="cf-prose" field={["content", "scenes", index, "text"]} />}
                  {!choice && <NarrationSlot key={scene.id} narration={scene.narration} label={speaker?.name ?? title ?? t("conversation")} />}
                </div>
              </div>
              {choice ? (
                <div className="cf-scenario__choices">
                  <p className="cf-scenario__you">{t("youSaid", { text: choice.text })}</p>
                  <button className="cf-btn" onClick={() => (record({ who: "them", name: speaker?.name, html: text(choice.feedback!) }), go(choice.next, values))}>
                    {choice.next === scene.id ? <>{t("tryAgain")} <RotateCcw size="1em" aria-hidden /></> : <>{t("continue")} <ArrowRight size="1em" aria-hidden /></>}
                  </button>
                </div>
              ) : decision ? (
                <div className="cf-scenario__choices">
                  <button className="cf-btn" onClick={() => (record({ who: "them", name: speaking ? speaker?.name : undefined, html: text(scene.text) }), go(routeFrom(scene, values), values))} disabled={editing}>
                    {t("continue")} <ArrowRight size="1em" aria-hidden />
                  </button>
                </div>
              ) : ending ? (
                <div className="cf-scenario__end" data-ending={scene.ending ?? "neutral"}>
                  <p className="cf-scenario__outcome">{scene.ending === "good" ? t("greatOutcome") : scene.ending === "bad" ? t("badOutcome") : t("theEnd")}</p>
                  <button className="cf-btn cf-btn--ghost" onClick={restart}>
                    <RotateCcw size="1em" aria-hidden /> {t("tryDifferent")}
                  </button>
                </div>
              ) : (
                <div className="cf-scenario__choices" role="group" aria-label={t("yourResponse")}>
                  {scene.choices.map((ch, i) => (
                    <motion.button
                      key={ch.id}
                      className="cf-scenario__choice"
                      onClick={() => pick(ch.id)}
                      initial={reduced ? { opacity: 0 } : { opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: reduced ? 0 : 0.25 + i * tokens.stagger, duration: tokens.durationBase, ease: tokens.ease }}
                    >
                      <MessageCircle size="1em" aria-hidden /> <Said text={ch.text} />
                    </motion.button>
                  ))}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
          </div>
          </div>
          {editing && <p className="cf-scenario__edit">Scene {index + 1} of {scenes.length}. Open the scenario map from the block settings to edit the branches.{c.intro && " The start card shows learners first."}</p>}
        </div>
        )}
      </div>
    </Frame>
  );
}
