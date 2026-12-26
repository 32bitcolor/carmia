import type { Block, BlockOf, BlockType } from "@carmia/schema";
import { gateBlocks, mustAnswer } from "@carmia/schema/completion";
import { motion, useMotionTokens } from "@carmia/motion";
import { ArrowDown, Lock } from "lucide-react";
import { useContext, Suspense, lazy, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { buttonLook, DividerContext, FootnoteContext, numberDividers, LessonIdContext, MustPassContext, numberFootnotes, Rich, useEditing, usePrint, useRuntime, useT, type BlockProps, type FootnoteNumbers, Said } from "./core.tsx";
import { AccordionBlock, ProcessBlock, TabsBlock } from "./interactive-blocks.tsx";
import { ImageBlock, StatsBlock } from "./media-blocks.tsx";
import { DividerBlock, ListBlock, NoteBlock, QuoteBlock, StatementBlock, TextBlock } from "./text-blocks.tsx";

// Heavier, less common blocks load as separate chunks (the player's initial JS budget is 150 KB).
// Packaged exports inline every chunk, so they still work offline.
const FlashcardsBlock = lazy(() => import("./flashcards.tsx").then((m) => ({ default: m.FlashcardsBlock })));
const KnowledgeCheckBlock = lazy(() => import("./assessment-blocks.tsx").then((m) => ({ default: m.KnowledgeCheckBlock })));
const more = () => import("./more-blocks.tsx");
const GalleryBlock = lazy(() => more().then((m) => ({ default: m.GalleryBlock })));
const ButtonBlock = lazy(() => more().then((m) => ({ default: m.ButtonBlock })));
const VideoBlock = lazy(() => more().then((m) => ({ default: m.VideoBlock })));
const data = () => import("./data-blocks.tsx");
const media = () => import("./media-extra.tsx");
const activity = () => import("./activity-blocks.tsx");
const code = () => import("./code-blocks.tsx");
const TableBlock = lazy(() => data().then((m) => ({ default: m.TableBlock })));
const ChartBlock = lazy(() => data().then((m) => ({ default: m.ChartBlock })));
const AudioBlock = lazy(() => media().then((m) => ({ default: m.AudioBlock })));
const EmbedBlock = lazy(() => media().then((m) => ({ default: m.EmbedBlock })));
const StorylineBlock = lazy(() => media().then((m) => ({ default: m.StorylineBlock })));
const AttachmentBlock = lazy(() => media().then((m) => ({ default: m.AttachmentBlock })));
const CodeSnippetBlock = lazy(() => media().then((m) => ({ default: m.CodeSnippetBlock })));
const LabeledGraphicBlock = lazy(() => activity().then((m) => ({ default: m.LabeledGraphicBlock })));
const SortingBlock = lazy(() => activity().then((m) => ({ default: m.SortingBlock })));
const ScenarioBlock = lazy(() => activity().then((m) => ({ default: m.ScenarioBlock })));
const CodeBlockBlock = lazy(() => code().then((m) => ({ default: m.CodeBlockBlock })));
const MathBlock = lazy(() => code().then((m) => ({ default: m.MathBlock })));
const story = () => import("./story-blocks.tsx");
const BeforeAfterBlock = lazy(() => story().then((m) => ({ default: m.BeforeAfterBlock })));
const CardsBlock = lazy(() => story().then((m) => ({ default: m.CardsBlock })));
const HeroBlock = lazy(() => story().then((m) => ({ default: m.HeroBlock })));
const ScrollytellingBlock = lazy(() => story().then((m) => ({ default: m.ScrollytellingBlock })));
const InteractiveVideoBlock = lazy(() => import("./video-extra.tsx").then((m) => ({ default: m.InteractiveVideoBlock })));
const CanvasBlock = lazy(() => import("./canvas-block.tsx").then((m) => ({ default: m.CanvasBlock })));
const SurveyBlock = lazy(() => import("./survey.tsx").then((m) => ({ default: m.SurveyBlock })));
const LAZY = new Set<BlockType>(["survey", "canvas", "scrollytelling", "interactive-video", "before-after", "cards", "hero", "gallery", "button", "video", "knowledge-check", "table", "chart", "audio", "embed", "attachment", "code-snippet", "labeled-graphic", "sorting", "scenario", "code-block", "math"]);

/**
 * The ONE renderer. Editor canvas, preview, web share and SCORM/xAPI exports
 * all render blocks through this map — there is no second implementation.
 */
const BLOCK_COMPONENTS: { [T in Exclude<BlockType, "continue">]: ComponentType<BlockProps<BlockOf<T>>> } = {
  survey: SurveyBlock,
  text: TextBlock,
  statement: StatementBlock,
  note: NoteBlock,
  quote: QuoteBlock,
  list: ListBlock,
  image: ImageBlock,
  divider: DividerBlock,
  accordion: AccordionBlock,
  tabs: TabsBlock,
  flashcards: FlashcardsBlock,
  process: ProcessBlock,
  stats: StatsBlock,
  gallery: GalleryBlock,
  button: ButtonBlock,
  video: VideoBlock,
  "knowledge-check": KnowledgeCheckBlock,
  table: TableBlock,
  chart: ChartBlock,
  audio: AudioBlock,
  embed: EmbedBlock,
  attachment: AttachmentBlock,
  storyline: StorylineBlock,
  "code-snippet": CodeSnippetBlock,
  "labeled-graphic": LabeledGraphicBlock,
  sorting: SortingBlock,
  scenario: ScenarioBlock,
  "code-block": CodeBlockBlock,
  math: MathBlock,
  "before-after": BeforeAfterBlock,
  cards: CardsBlock,
  hero: HeroBlock,
  scrollytelling: ScrollytellingBlock,
  "interactive-video": InteractiveVideoBlock,
  canvas: CanvasBlock,
};

export function BlockRenderer({ block }: { block: Block }) {
  const print = usePrint();
  if (block.type === "continue") return null;
  const P = print?.[block.type];
  if (P) return <P block={block as never} />;
  const C = BLOCK_COMPONENTS[block.type] as ComponentType<BlockProps>;
  if (!LAZY.has(block.type)) return <C block={block} />;
  return (
    <Suspense fallback={<div className="cf-block-loading" data-cf-block={block.type} aria-hidden />}>
      <C block={block} />
    </Suspense>
  );
}

interface Segment {
  blocks: Block[];
  gate?: BlockOf<"continue">;
}

function segment(blocks: Block[]): Segment[] {
  const out: Segment[] = [{ blocks: [] }];
  for (const b of blocks) {
    if (b.type === "continue") {
      out[out.length - 1]!.gate = b;
      out.push({ blocks: [] });
    } else out[out.length - 1]!.blocks.push(b);
  }
  // Keep the empty segment after a lesson-ending Continue: the gate is drawn only when a segment follows it,
  // and opening it is what reveals the lesson footer (next lesson), as in Rise.
  return out.filter((s, i) => s.blocks.length > 0 || i === 0 || s.gate || (i === out.length - 1 && !!out[i - 1]?.gate));
}

/** A gate that needs the knowledge check directly above it answered correctly. */
const needsCorrect = (gate: BlockOf<"continue">, previous?: Block) => !!gate.content.requireCorrect && previous?.type === "knowledge-check";

/**
 * The Continue button. The player's gate and the editor's canvas both draw it
 * with this (one renderer); in the editor it's inert (`onContinue` absent).
 */
export function ContinueButton({ gate, locked = false, correct = false, left = 0, onContinue }: { gate: BlockOf<"continue">; locked?: boolean; correct?: boolean; /** Of everything above, how many are still to do. */ left?: number; onContinue?: () => void }) {
  const t = useT();
  return (
    <>
      <button
        className="cf-btn cf-btn--continue"
        data-accent={gate.content.color?.toLowerCase()}
        data-shape={gate.content.shape && gate.content.shape !== "theme" ? gate.content.shape : undefined}
        data-full={gate.content.fullWidth || undefined}
        style={buttonLook({ radius: gate.content.radius, width: gate.content.width })}
        onClick={onContinue} disabled={locked} tabIndex={onContinue ? undefined : -1} aria-describedby={locked ? `hint-${gate.id}` : undefined}>
        {locked ? <Lock size="1em" aria-hidden /> : null}
        <Said text={gate.content.label} />
        {!locked && <ArrowDown size="1em" aria-hidden className="cf-btn__arrow" />}
      </button>
      {locked && (
        <p id={`hint-${gate.id}`} className="cf-continue__hint">
          {gate.content.hint || (correct ? t("continueGateCorrect") : left ? t("continueGateAll", { n: left }) : t("continueGate"))}
        </p>
      )}
    </>
  );
}

function ContinueGate({ gate, blocks, onContinue }: { gate: BlockOf<"continue">; /** The whole lesson. */ blocks: Block[]; onContinue: () => void }) {
  const { completed, banks } = useRuntime();
  const { tokens, reduced } = useMotionTokens();
  // Must answer correctly: the check only marks itself complete when it's right (see MustPassContext).
  const previous = blocks[blocks.indexOf(gate) - 1];
  const left = gateBlocks(blocks, blocks.indexOf(gate), banks).filter((b) => !completed.has(b.id));
  // The question above is what's left: say so. Otherwise say how many activities are.
  const only = left.length === 1 ? left[0] : undefined;
  const correct = !!only && only.type === "knowledge-check" && (only.content.requireCorrect || (needsCorrect(gate, previous) && only === previous));
  return (
    <motion.div
      className="cf-continue"
      data-surface="page"
      initial={{ opacity: 0, y: reduced ? 0 : 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scaleX: 0.2 }}
      transition={{ duration: tokens.durationBase, ease: tokens.ease }}
    >
      <ContinueButton gate={gate} locked={left.length > 0} correct={correct} left={gate.content.requireAll ? left.length : 0} onContinue={onContinue} />
    </motion.div>
  );
}

/** Renders a lesson's blocks, revealing each Continue-gated segment on demand. */
/** Blocks that share a screen in step pacing: a block with style.joinNext goes with the next one. */
function steps(blocks: Block[]): Block[][] {
  const out: Block[][] = [];
  let cur: Block[] = [];
  for (const b of blocks) {
    cur.push(b);
    if (!b.style?.joinNext) (out.push(cur), (cur = []));
  }
  if (cur.length) out.push(cur);
  return out;
}

/** A Training Deck's slides in one lesson: like step pacing (joinNext shares a slide), with Continue blocks dropped. */
export function slideGroups(blocks: Block[]): Block[][] {
  return steps(blocks.filter((b) => b.type !== "continue"));
}

// The step navigator (indicator, arrows, restart) loads only for stepped lessons.
const StepNav = lazy(() => import("./stepper.tsx"));

export function LessonBlocks({ blocks, lessonId, onFullyRevealed, finished = false, onEnd, stepped: steppedProp = false, indicator = "dots" }: { blocks: Block[]; lessonId: string; onFullyRevealed?: (revealed: boolean) => void; /** The learner has finished this lesson before: nothing holds its end back. */ finished?: boolean; /** A Continue that ends the lesson (nothing after it) goes on to the next lesson with this. */ onEnd?: () => void; stepped?: boolean; indicator?: "dots" | "numbers" | "none" }) {
  const t = useT();
  const print = usePrint();
  const editing = useEditing();
  // Step pacing (Rise's Stepped): one screen per block, snapping as the learner scrolls.
  const stepped = steppedProp && !print && !editing;
  const segments = segment(blocks);
  const [unlocked, setUnlocked] = useState(print ? Infinity : 0);
  const anchors = useRef<(HTMLDivElement | null)[]>([]);
  const { footnotes, banks, completed } = useRuntime();
  // Questions that must be answered correctly hold the lesson's end (and so its completion) back.
  const held = !print && !editing && !finished && mustAnswer(blocks, banks).some((b) => !completed.has(b.id));
  const fully = unlocked >= segments.length - 1 && !held;
  const numbers = useMemo(() => numberFootnotes(blocks, footnotes), [blocks, footnotes]);
  const outer = useContext(DividerContext);
  const dividers = useMemo(() => outer ?? numberDividers([{ blocks }]), [outer, blocks]);
  const mustPass = useMemo(() => new Set(segment(blocks).flatMap((s) => (s.gate && needsCorrect(s.gate, s.blocks.at(-1)) ? [s.blocks.at(-1)!.id] : []))), [blocks]);

  useEffect(() => {
    if (!print) setUnlocked(0);
  }, [lessonId, print]);
  useEffect(() => {
    onFullyRevealed?.(fully);
  }, [fully, onFullyRevealed]);
  useEffect(() => {
    if (unlocked === 0) return;
    const el = anchors.current[unlocked];
    if (el) {
      // The button pressed is gone: the keyboard and a screen reader go on from what it opened.
      el.tabIndex = -1;
      el.focus({ preventScroll: true });
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      requestAnimationFrame(() => el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }));
    }
  }, [unlocked]);

  return (
    <LessonIdContext.Provider value={lessonId}>
      <MustPassContext.Provider value={mustPass}>
      <FootnoteContext.Provider value={numbers}>
      <DividerContext.Provider value={dividers}>
      {/* Footnote links jump within the page by script: the player routes on the URL hash. */}
      <div style={{ display: "contents" }} onClickCapture={jumpToNote}>
      {segments.slice(0, unlocked + 1).map((seg, i) => (
        <div
          key={i}
          className="cf-segment"
          ref={(el) => {
            anchors.current[i] = el;
          }}
        >
          {stepped
            ? steps(seg.blocks).map((group) => (
                <div key={group[0]!.id} className="cf-step" data-cf-step="">
                  {group.map((b) => (
                    <BlockRenderer key={b.id} block={b} />
                  ))}
                </div>
              ))
            : seg.blocks.map((b) => <BlockRenderer key={b.id} block={b} />)}
          {seg.gate && i === unlocked && i < segments.length - 1 && (
            <ContinueGate
              gate={seg.gate}
              blocks={blocks}
              onContinue={() => {
                setUnlocked(i + 1);
                // The lesson's last block: Continue takes the learner to the next lesson.
                if (onEnd && i === segments.length - 2 && !segments[i + 1]!.blocks.length) onEnd();
              }}
            />
          )}
        </div>
      ))}
      {held && unlocked >= segments.length - 1 && (
        <p className="cf-lesson-held" role="note">
          <Lock size="1em" aria-hidden /> {t("continueGateCorrect")}
        </p>
      )}
      {fully && numbers.size > 0 && <LessonFootnotes numbers={numbers} />}
      {stepped && (
        <Suspense fallback={null}>
          <StepNav indicator={indicator} watch={unlocked} />
        </Suspense>
      )}
      </div>
      </DividerContext.Provider>
      </FootnoteContext.Provider>
      </MustPassContext.Provider>
    </LessonIdContext.Provider>
  );
}

function jumpToNote(e: React.MouseEvent) {
  const a = (e.target as Element).closest?.('a[href^="#cf-fn-"], a[href^="#block-"]');
  if (!a) return;
  const target = document.getElementById(a.getAttribute("href")!.slice(1));
  if (!target) return;
  e.preventDefault();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
}

/** The lesson's footnotes, in citation order, each with a link back to where it's cited. */
function LessonFootnotes({ numbers }: { numbers: FootnoteNumbers }) {
  const { footnotes } = useRuntime();
  const t = useT();
  const list = [...numbers.entries()].sort((a, b) => a[1].n - b[1].n);
  return (
    <section className="cf-footnotes" aria-labelledby="cf-footnotes-title" data-surface="page">
      <h2 className="cf-footnotes__title" id="cf-footnotes-title">
        {t("notes")}
      </h2>
      <ol>
        {list.map(([id, { blockId }]) => (
          <li key={id} id={`cf-fn-${id}`}>
            <Rich as="span" html={footnotes.find((f) => f.id === id)?.text ?? ""} />
            <a className="cf-footnotes__back" href={`#block-${blockId}`} aria-label={t("backToText")}>
              ↩
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}
