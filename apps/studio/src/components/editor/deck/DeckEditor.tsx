"use client";

/**
 * The Training Deck slide editor (Rise's deck editor): one slide at a time at 16:9, edited in place with the same
 * block editing as the lesson canvas, a strip of the section's slides to move between and rearrange, and the slide's
 * speaker notes always open underneath in a panel whose height can be dragged (remembered per person and browser).
 * The slide and its thumbnails are drawn by the one renderer (@carmia/blocks), exactly as the player shows them.
 */
import "./deck-editor.css";
import { BlockRenderer, CommentContext, DividerContext, numberDividers, EditingProvider, LabelsProvider, RuntimeProvider, type EditBridge } from "@carmia/blocks";
import type { ThemeTokens } from "@carmia/design";
import { MotionProvider } from "@carmia/motion";
import type { Block, Course, Lesson } from "@carmia/schema";
import { textDirection } from "@carmia/schema/labels";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import { MotionConfig, Reorder } from "motion/react";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BlockPicker } from "../BlockPicker";
import { LessonCanvas, type Upload } from "../LessonCanvas";
import type { Peer } from "../use-course-doc";
import { slideName } from "./slides";
import { NOTES_MIN, type DeckEditorState, type DeckView } from "./use-deck-editor";

export const SLIDE_W = 1280;
export const SLIDE_H = 720;
/** The player shrinks a tall slide down to 60% before it scrolls. */
const MIN_FIT = 0.6;
const THUMB_W = 152;
/** Short editors (a laptop with the Settings panel open) get smaller thumbnails, so the slide keeps its room. */
const THUMB_W_COMPACT = 112;
const COMPACT_BELOW = 720;
/** The least height the slide's stage keeps when the notes grow. */
const MIN_STAGE = 280;
const HANDLE_H = 10;

/** Slides and stacked blocks: the deck's two ways to edit. */
export function DeckViewToggle({ view, onChange, className = "" }: { view: DeckView; onChange: (v: DeckView) => void; className?: string }) {
  return (
    <div className={`ed-deck-toggle ${className}`} role="group" aria-label="Deck view">
      <button type="button" aria-pressed={view === "slides"} onClick={() => onChange("slides")} title="One slide at a time, with its speaker notes">
        Slides
      </button>
      <button type="button" aria-pressed={view === "stacked"} onClick={() => onChange("stacked")} title="Every block of the section in one list">
        Stacked
      </button>
    </div>
  );
}

/** The themed, localized providers the slide and its thumbnails render in (as LessonPage does for the lesson). */
function SlideProviders({ course, comments, children }: { course: Course; comments: ComponentProps<typeof CommentContext.Provider>["value"]; children: ReactNode }) {
  const dividers = useMemo(() => numberDividers(course.lessons), [course.lessons]);
  return (
    <LabelsProvider labels={course.labels} locale={course.locale} phrases={course.phrases}>
      <CommentContext.Provider value={comments}>
        <RuntimeProvider courseId={course.id} banks={course.banks} glossary={course.glossary} footnotes={course.footnotes}>
          <DividerContext.Provider value={dividers}>{children}</DividerContext.Provider>
        </RuntimeProvider>
      </CommentContext.Provider>
    </LabelsProvider>
  );
}

/** How big a box is, kept up to date: its content box (room for what's inside), or with `outer` its border box (the room it takes). */
function useBox<T extends HTMLElement>(outer = false) {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (outer) return { w: r.width, h: r.height };
      const cs = getComputedStyle(el);
      const px = (v: string) => parseFloat(v) || 0;
      return { w: el.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight), h: el.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom) };
    };
    setSize(measure());
    const ro = new ResizeObserver(() => setSize((was) => {
      const now = measure();
      return Math.abs(now.w - was.w) < 0.5 && Math.abs(now.h - was.h) < 0.5 ? was : now;
    }));
    ro.observe(el, { box: outer ? "border-box" : "content-box" });
    return () => ro.disconnect();
  }, [outer]);
  return [ref, size] as const;
}

/**
 * One slide in the strip: a button over the slide drawn small by the same renderer (inert, still, and only once it
 * scrolls into the strip). Memoized: typing on one slide redraws that slide's thumbnail only.
 */
const SlideThumb = memo(function SlideThumb({ id, blocks, theme, course, number, current, notes, peers, onPick, width }: { width: number; id: string; blocks: Block[]; theme: ThemeTokens; course: Course; number: number; current: boolean; notes: boolean; peers: Peer[]; onPick: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setSeen(true), { rootMargin: "0px 400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  const name = slideName(blocks);
  return (
    <div className="ed-thumb" ref={ref} data-current={current || undefined}>
      <button
        type="button"
        className="ed-thumb__hit"
        aria-current={current ? "true" : undefined}
        aria-label={`Slide ${number}${name ? `: ${name}` : ""}${notes ? " (has notes)" : ""}${peers.length ? `, ${peers.map((p) => p.name).join(", ")} here` : ""}`}
        onClick={() => onPick(id)}
      />
      <span className="ed-thumb__n" aria-hidden>
        {number}
      </span>
      <div className="ed-thumb__frame" aria-hidden inert>
        {seen && (
          <div className="cf-theme ed-thumb__slide" data-mode={theme.mode} data-surface="page" lang={course.locale} dir={textDirection(course.locale)} style={{ zoom: width / SLIDE_W }}>
            <MotionProvider tokens={theme.motion} still>
              <div className="ed-thumb__content">
                {blocks.map((b) => (
                  <BlockRenderer key={b.id} block={b} />
                ))}
              </div>
            </MotionProvider>
          </div>
        )}
      </div>
      {(notes || peers.length > 0) && (
        <span className="ed-thumb__marks" aria-hidden>
          {peers.map((p) => (
            <span key={p.clientId} className="ed-thumb__peer" style={{ background: p.color }} title={p.name} />
          ))}
          {notes && <span className="ed-thumb__notes">Notes</span>}
        </span>
      )}
    </div>
  );
}, (a, b) => a.width === b.width && a.id === b.id && a.number === b.number && a.current === b.current && a.notes === b.notes && a.theme === b.theme && a.course.locale === b.course.locale && a.blocks.length === b.blocks.length && a.blocks.every((x, i) => x === b.blocks[i]) && a.peers.map((p) => p.clientId).join() === b.peers.map((p) => p.clientId).join() && a.onPick === b.onPick);

/** The "Add slide" button and its block library (the new slide starts with the block picked). */
function AddSlide({ onPick, className, children, where }: { onPick: (t: Parameters<DeckEditorState["slideOps"]["add"]>[0]) => void; className: string; children: ReactNode; where: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} title="Add slide" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {children}
      </button>
      {open &&
        createPortal(
          <BlockPicker
            label="Add slide"
            panel={{ where }}
            onClose={() => setOpen(false)}
            onPick={(t) => {
              setOpen(false);
              onPick(t);
            }}
          />,
          document.body,
        )}
    </>
  );
}

/** The drag handle between the slide and its notes: drag it, or use the arrow keys, to resize the notes. */
function NotesHandle({ height, max, onResize }: { height: number; max: number; onResize: (h: number, commit?: boolean) => void }) {
  const drag = useRef<{ y: number; h: number } | null>(null);
  const clamp = (h: number) => Math.min(max, Math.max(NOTES_MIN, h));
  return (
    <div
      className="ed-deck__handle"
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label="Resize speaker notes"
      aria-controls="deck-notes-panel"
      aria-valuenow={height}
      aria-valuemin={NOTES_MIN}
      aria-valuemax={max}
      onPointerDown={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, h: height };
      }}
      onPointerMove={(e) => drag.current && onResize(clamp(drag.current.h - (e.clientY - drag.current.y)), false)}
      onPointerUp={(e) => {
        if (!drag.current) return;
        onResize(clamp(drag.current.h - (e.clientY - drag.current.y)), true);
        drag.current = null;
      }}
      onKeyDown={(e) => {
        const by = e.shiftKey ? 64 : 16;
        const to = e.key === "ArrowUp" ? height + by : e.key === "ArrowDown" ? height - by : e.key === "Home" ? NOTES_MIN : e.key === "End" ? max : null;
        if (to === null) return;
        e.preventDefault();
        onResize(clamp(to), true);
      }}
    >
      <span aria-hidden />
    </div>
  );
}

/** The slide's speaker notes: a draft while typing, so a co-editor's change doesn't move the caret mid-word. */
function NotesField({ value, readOnly, disabled, onChange }: { value: string; readOnly: boolean; disabled: boolean; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <textarea
      id="deck-notes"
      className="ed-deck__notes-field"
      value={disabled ? "" : draft}
      maxLength={5000}
      readOnly={readOnly}
      disabled={disabled}
      placeholder={disabled ? "Add a slide to write its notes." : "What to say while this slide is up. Shown in presenter view, never on the slide."}
      aria-describedby="deck-notes-help"
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(e.target.value);
      }}
    />
  );
}

export function DeckEditor({
  deck,
  course,
  lesson,
  theme,
  readOnly,
  bridge,
  selectedId,
  onSelect,
  onOpenSettings,
  pickerAt,
  setPickerAt,
  uploads,
  comments,
  peers,
  updateLesson,
}: {
  deck: DeckEditorState;
  course: Course;
  lesson: Lesson;
  theme: ThemeTokens;
  readOnly: boolean;
  bridge: EditBridge;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onOpenSettings: () => void;
  pickerAt: number | null;
  setPickerAt: (i: number | null) => void;
  uploads: Record<string, Upload>;
  comments: ComponentProps<typeof CommentContext.Provider>["value"];
  peers: Peer[];
  updateLesson: (patch: { title?: string }) => void;
}) {
  const { slides, slide, index, firstNumber, total, slideOps, canvasActions } = deck;
  const [root, rootSize] = useBox<HTMLElement>(true);
  const [stage, stageSize] = useBox<HTMLDivElement>();
  const zoom = stageSize.w && stageSize.h ? Math.min(stageSize.w / SLIDE_W, stageSize.h / SLIDE_H) : 0;
  // The slide is drawn with CSS zoom, so Motion's page points (pointer and measured boxes) are scaled back into the
  // slide's own pixels: a block dragged by its grip then follows the pointer exactly, and reorders where it looks.
  const toSlidePoint = useCallback((p: { x: number; y: number }) => (zoom > 0 ? { x: p.x / zoom, y: p.y / zoom } : p), [zoom]);
  // The notes may take up to 45% of the editor's height, so the slide stays usable.
  const [bar, barSize] = useBox<HTMLDivElement>(true);
  const [stripRef, stripSize] = useBox<HTMLDivElement>(true);
  const compact = rootSize.h > 0 && rootSize.h < COMPACT_BELOW;
  const thumbW = compact ? THUMB_W_COMPACT : THUMB_W;
  // The notes take at most 45% of the editor, and never the slide's last MIN_STAGE pixels.
  const notesMax = Math.max(NOTES_MIN, Math.min(Math.round(rootSize.h * 0.45), Math.round(rootSize.h - barSize.h - stripSize.h - HANDLE_H - MIN_STAGE)));
  const notesHeight = Math.min(deck.notesHeight, notesMax);

  // Content taller than the slide: it shrinks to fit when presented (to 60%), then scrolls.
  const content = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(0);
  useLayoutEffect(() => {
    const el = content.current;
    if (!el) return setTall(0);
    const measure = () => setTall(el.scrollHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    return () => ro.disconnect();
  }, [slide?.id, slide?.ids.length]);
  const fit = tall > SLIDE_H + 1 ? (tall > SLIDE_H / MIN_FIT ? "scrolls" : "shrinks") : null;

  // The strip's order while dragging a slide; committed on drop.
  const ids = slides.map((s) => s.id);
  const [order, setOrder] = useState(ids);
  const [dragging, setDragging] = useState<string | null>(null);
  const key = ids.join(",");
  useEffect(() => {
    if (!dragging) setOrder(ids);
  }, [key, dragging]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the current slide's thumbnail in view.
  useEffect(() => {
    stripRef.current?.querySelector("[data-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [slide?.id, stripRef]);

  const byStart = new Map(slides.map((s) => [s.id, s]));
  const blocksOf = (s: { ids: string[] }) => s.ids.map((id) => lesson.blocks.find((b) => b.id === id)!).filter(Boolean);
  const slideBlocks = slide ? lesson.blocks.slice(slide.start, slide.end + 1) : [];
  const number = slide ? firstNumber + index : firstNumber;
  const where = slides.length ? `Adds a slide after slide ${number}` : "Adds this section's first slide";
  const peersOn = (s: { ids: string[] }) => peers.filter((p) => p.blockId && s.ids.includes(p.blockId));
  // Stable for the memoized thumbnails: reads the slides and the strip's order as they are when used.
  const latest = useRef({ slides, order, ids });
  latest.current = { slides, order, ids };
  const { go } = deck;
  const pickSlide = useCallback((id: string) => go(latest.current.slides.findIndex((s) => s.id === id)), [go]);

  return (
    <SlideProviders course={course} comments={comments}>
      <section className="ed-deck" ref={root} data-compact={compact || undefined} style={{ ["--ed-thumb-w" as string]: `${thumbW}px` }} data-deck-editor aria-label="Slide editor">
        {/* -------------------------------------------------------------- bar */}
        <div className="ed-deck__bar" ref={bar}>
          <DeckViewToggle view="slides" onChange={deck.setView} />
          <div className="ed-deck__section">
            <input value={lesson.title} readOnly={readOnly} onChange={(e) => updateLesson({ title: e.target.value })} aria-label="Section title" />
          </div>
          <div className="ed-deck__tools" role="toolbar" aria-label="Slide">
            <button type="button" className="ed-deck__btn" aria-label="Previous slide" title="Previous slide (←, Page Up)" onClick={() => deck.go(index - 1)} disabled={index <= 0 && course.lessons[0]?.id === lesson.id}>
              <ChevronLeft size={16} />
            </button>
            <span className="ed-deck__count" aria-live="polite" aria-atomic="true">
              {slides.length ? (
                <>
                  Slide {number} <span className="text-ink-3">of {total}</span>
                </>
              ) : (
                <>Section slide {firstNumber}</>
              )}
            </span>
            <button type="button" className="ed-deck__btn" aria-label="Next slide" title="Next slide (→, Page Down)" onClick={() => deck.go(index + 1)} disabled={index >= slides.length - 1 && course.lessons.at(-1)?.id === lesson.id}>
              <ChevronRight size={16} />
            </button>
            {!readOnly && (
              <>
                <span className="ed-deck__sep" aria-hidden />
                <button type="button" className="ed-deck__btn" aria-label="Move slide earlier" title="Move slide earlier (Alt+←)" disabled={!slide || index === 0} onClick={() => slideOps.shift(-1)}>
                  <ArrowLeft size={15} />
                </button>
                <button type="button" className="ed-deck__btn" aria-label="Move slide later" title="Move slide later (Alt+→)" disabled={!slide || index >= slides.length - 1} onClick={() => slideOps.shift(1)}>
                  <ArrowRight size={15} />
                </button>
                <button type="button" className="ed-deck__btn" aria-label="Duplicate slide" title="Duplicate slide" disabled={!slide} onClick={slideOps.duplicate}>
                  <Copy size={15} />
                </button>
                <button type="button" className="ed-deck__btn ed-deck__btn--danger" aria-label="Delete slide" title="Delete slide" disabled={!slide} onClick={slideOps.remove}>
                  <Trash2 size={15} />
                </button>
                <AddSlide className="ed-deck__add" onPick={slideOps.add} where={where}>
                  <Plus size={15} strokeWidth={2.5} aria-hidden /> <span className="ed-deck__add-label">Add slide</span>
                </AddSlide>
              </>
            )}
          </div>
        </div>

        {/* -------------------------------------------------------------- strip */}
        {/* Thumbnails show no comment pins. */}
        <CommentContext.Provider value={null}>
        <div className="ed-deck__strip" ref={stripRef} data-slide-strip role="group" aria-label={`Slides in ${lesson.title || "this section"}`}>
          {slides.length > 0 && (
            <Reorder.Group axis="x" values={order.filter((id) => byStart.has(id))} onReorder={setOrder} as="div" className="ed-deck__thumbs">
              {order.filter((id) => byStart.has(id)).map((id, i) => {
                const s = byStart.get(id)!;
                return (
                  <Reorder.Item
                    key={id}
                    value={id}
                    as="div"
                    drag={readOnly ? false : "x"}
                    className="ed-deck__thumbitem"
                    onDragStart={() => setDragging(id)}
                    onDragEnd={() => {
                      setDragging(null);
                      const to = latest.current.order.indexOf(id);
                      if (to !== latest.current.ids.indexOf(id)) slideOps.moveTo(id, to);
                    }}
                  >
                    <SlideThumb
                      id={id}
                      blocks={blocksOf(s)}
                      theme={theme}
                      course={course}
                      number={firstNumber + i}
                      current={s.id === slide?.id}
                      notes={s.ids.some((x) => lesson.blocks.find((b) => b.id === x)?.notes?.trim())}
                      peers={peersOn(s)}
                      onPick={pickSlide}
                      width={thumbW}
                    />
                  </Reorder.Item>
                );
              })}
            </Reorder.Group>
          )}
          {!readOnly && (
            <AddSlide className="ed-deck__addthumb" onPick={slideOps.add} where={where}>
              <Plus size={18} strokeWidth={2.2} />
              <span>Add slide</span>
            </AddSlide>
          )}
        </div>
        </CommentContext.Provider>

        {/* -------------------------------------------------------------- the slide */}
        <div className="ed-deck__stage" ref={stage} onPointerDown={(e) => e.target === e.currentTarget && onSelect(null)}>
          {zoom > 0 && (
            <div className="ed-deck__slidebox" style={{ width: SLIDE_W * zoom, height: SLIDE_H * zoom }}>
              <div
                className="cf-theme ed-canvas ed-slide"
                data-mode={theme.mode}
                data-surface="page"
                data-readonly={readOnly || undefined}
                lang={course.locale}
                dir={textDirection(course.locale)}
                role="group"
                aria-roledescription="slide"
                aria-label={slide ? `Slide ${number} of ${total}` : `Section slide: ${lesson.title}`}
                style={{ zoom, ["--ed-zoom" as string]: zoom }}
              >
                <MotionProvider tokens={theme.motion}>
                  {slide ? (
                    <div className="ed-slide__content" ref={content}>
                      {readOnly ? (
                        slideBlocks.map((b) => (b.type === "continue" ? null : <BlockRenderer key={b.id} block={b} />))
                      ) : (
                        canvasActions && (
                          <EditingProvider bridge={bridge}>
                            <MotionConfig transformPagePoint={toSlidePoint}>
                              <LessonCanvas key={`${lesson.id}:${slide.id}`} blocks={slideBlocks} selectedId={selectedId} onSelect={onSelect} actions={canvasActions} onOpenSettings={onOpenSettings} pickerAt={pickerAt} setPickerAt={setPickerAt} uploads={uploads} />
                            </MotionConfig>
                          </EditingProvider>
                        )
                      )}
                    </div>
                  ) : (
                    <div className="ed-slide__section">
                      <h2>{lesson.title}</h2>
                      <p>
                        A section with no slides shows its title as a slide.
                        {!readOnly && " Add a slide to start this section."}
                      </p>
                    </div>
                  )}
                </MotionProvider>
              </div>
            </div>
          )}
          {fit && slide && (
            <p className="ed-deck__fit" role="status">
              {fit === "shrinks" ? "This slide is taller than 16:9: it shrinks to fit when presented." : "This slide is much taller than 16:9: it scrolls when presented. Move some of it to another slide or to the notes."}
            </p>
          )}
        </div>

        {/* -------------------------------------------------------------- notes */}
        <NotesHandle height={notesHeight} max={notesMax} onResize={deck.setNotesHeight} />
        <div className="ed-deck__notes" id="deck-notes-panel" style={{ height: notesHeight }}>
          <div className="ed-deck__notes-head">
            <label htmlFor="deck-notes">Speaker notes{slide ? ` · slide ${number}` : ""}</label>
            <span id="deck-notes-help">Presenter view only. Leave a blank line between paragraphs.</span>
          </div>
          <NotesField value={deck.notes} readOnly={readOnly} disabled={!slide} onChange={slideOps.setNotes} />
        </div>
      </section>
    </SlideProviders>
  );
}
