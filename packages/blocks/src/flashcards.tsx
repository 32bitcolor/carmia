import type { BlockOf } from "@carmia/schema";
import { AnimatePresence, RevealItem, motion, useMotionTokens } from "@carmia/motion";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type RefObject } from "react";
import { BlockHeading, Frame, NarrationSlot, Rich, useRuntime, useT, type BlockProps } from "./core.tsx";
import { Img } from "./media-blocks.tsx";

// Flashcards load on demand (kept out of the player's initial JS).


/* -------------------------------------------------------------- flashcards */

type Card = BlockOf<"flashcards">["content"]["items"][number];

/** Text longer than the card scrolls inside it; mark the ones with more below so CSS can fade their bottom edge. */
function useScrollHints(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    // Only the side that's showing scrolls (a scroller on the hidden face can show through it), and only when its
    // text really is longer than the card: a pixel or two of glyph overhang isn't overflow.
    const mark = (el: HTMLElement) => {
      const face = el.closest(".cf-card__face");
      const showing = !face?.matches(root.dataset.flipped !== undefined ? ".cf-card__front" : ".cf-card__back") || root.querySelectorAll(".cf-card__face").length === 1;
      const scroll = showing && el.scrollHeight - el.clientHeight > 4;
      if (scroll) el.dataset.scroll = "";
      else {
        delete el.dataset.scroll;
        el.scrollTop = 0;
      }
      if (scroll && el.scrollHeight - el.clientHeight - el.scrollTop > 2) el.dataset.more = "";
      else delete el.dataset.more;
    };
    const onScroll = (e: Event) => mark(e.currentTarget as HTMLElement);
    const ro = new ResizeObserver((entries) => entries.forEach((en) => mark(en.target as HTMLElement)));
    let texts: HTMLElement[] = [];
    // Faces can be swapped in after a flip (reduced motion), so watch for new text and re-check.
    const scan = () => {
      for (const el of root.querySelectorAll<HTMLElement>(".cf-card__text")) {
        if (texts.includes(el)) continue;
        texts.push(el);
        el.addEventListener("scroll", onScroll, { passive: true });
        ro.observe(el);
        mark(el);
      }
      texts = texts.filter((el) => el.isConnected);
    };
    const mo = new MutationObserver(() => {
      scan();
      texts.forEach(mark);
    });
    mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-flipped"] });
    scan();
    // Chromium doesn't route wheel scrolling into a scroller on a 3D-flipped face, so scroll the showing text
    // ourselves until it reaches its end; after that the page scrolls as usual.
    const onWheel = (e: WheelEvent) => {
      const text = shownText(root, root.dataset.flipped !== undefined);
      if (!text || text.dataset.scroll === undefined) return;
      const room = e.deltaY > 0 ? text.scrollHeight - text.clientHeight - text.scrollTop : text.scrollTop;
      if (room < 1) return;
      e.preventDefault();
      text.scrollTop += e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY;
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      root.removeEventListener("wheel", onWheel);
      mo.disconnect();
      ro.disconnect();
      for (const el of texts) el.removeEventListener("scroll", onScroll);
    };
  }, [ref]);
}

/** The text of the side that's showing (the reduced-motion card renders only that side). */
const shownText = (card: HTMLElement, flipped: boolean) => card.querySelector<HTMLElement>(`${flipped ? ".cf-card__back" : ".cf-card__front"} .cf-card__text`) ?? card.querySelector<HTMLElement>(".cf-card__text");

const SCROLL_KEYS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 4, PageUp: -4 };

function Flashcard({ card, flipped, onFlip, index, total, hint }: { hint: boolean; card: Card; flipped: boolean; onFlip: () => void; index: number; total: number }) {
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const spring = { type: "spring" as const, stiffness: tokens.spring.stiffness * 0.8, damping: tokens.spring.damping };
  const ref = useRef<HTMLButtonElement>(null);
  useScrollHints(ref);
  // Keyboard users can't reach a scroll area inside a button, so the arrow and page keys scroll long text.
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = SCROLL_KEYS[e.key];
    const text = step && shownText(e.currentTarget, flipped);
    if (!text || text.dataset.scroll === undefined) return;
    e.preventDefault();
    text.scrollBy({ top: step * 40, behavior: reduced ? "auto" : "smooth" });
  };
  // Dragging the text's scrollbar shouldn't flip the card.
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains("cf-card__text") && e.nativeEvent.offsetX > target.clientWidth) return;
    onFlip();
  };
  return (
    <button
      ref={ref}
      className="cf-card"
      data-flipped={flipped || undefined}
      onClick={onClick}
      onKeyDown={onKeyDown}
      aria-pressed={flipped}
    >
      <span className="cf-sr">{`${t("cardOf", { n: index + 1, total })}, ${flipped ? t("cardAnswer") : t("cardPrompt")}: `}</span>
      {reduced ? (
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={flipped ? "b" : "f"} className={`cf-card__face ${flipped ? "cf-card__back" : "cf-card__front"}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <Face card={card} back={flipped} hint={hint} />
          </motion.span>
        </AnimatePresence>
      ) : (
        <motion.span className="cf-card__inner" animate={{ rotateY: flipped ? 180 : 0 }} transition={spring}>
          <span className="cf-card__face cf-card__front" data-surface="raised" aria-hidden={flipped || undefined}>
            <Face card={card} back={false} hint={hint} />
          </span>
          <span className="cf-card__face cf-card__back" data-surface="brand" aria-hidden={!flipped || undefined}>
            <Face card={card} back hint={hint} />
          </span>
        </motion.span>
      )}
    </button>
  );
}

function Face({ card, back, hint: shown }: { card: Card; back: boolean; hint: boolean }) {
  const t = useT();
  const side = back ? card.back : card.front;
  const display = side.image ? side.display : "text";
  const hint = !back && shown && (
    <span className="cf-card__hint" aria-hidden>
      <RotateCcw size="0.9em" /> {t("flip")}
    </span>
  );
  // Rise's "Full card image": the picture fills the face; any text is its caption for screen readers.
  if (display === "full" && side.image)
    return (
      <>
        <Img media={side.image} className="cf-card__fullimg" />
        {side.text && <Rich html={side.text} as="span" className="cf-sr" />}
        {hint}
      </>
    );
  return (
    <>
      {side.image && <Img media={side.image} className={display === "image" ? "cf-card__centerimg" : "cf-card__img"} />}
      {side.text && <Rich html={side.text} as="span" className={`cf-card__text ${back ? "" : "cf-card__prompt"}`} />}
      {hint}
    </>
  );
}

/** Audio for the side that's showing, under the card (a player can't sit inside the card's button). */
function SideAudio({ card, flipped }: { card: Card; flipped: boolean }) {
  const side = flipped ? card.back : card.front;
  return side.narration?.src ? <NarrationSlot key={`${card.id}-${flipped}`} narration={side.narration} label={side.text.replace(/<[^>]+>/g, "").slice(0, 60)} /> : null;
}

export function FlashcardsBlock({ block }: BlockProps<BlockOf<"flashcards">>) {
  const t = useT();
  const { heading, items } = block.content;
  const { markComplete } = useRuntime();
  const [flipped, setFlipped] = useState<Set<string>>(new Set());
  const [index, setIndex] = useState(0);
  const { tokens, reduced } = useMotionTokens();

  const flip = (id: string) =>
    setFlipped((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      if (n.size === items.length) markComplete(block.id);
      return n;
    });

  if (block.variant === "stack") {
    const card = items[index]!;
    return (
      <Frame block={block} width="text">
        <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
        <div className="cf-stack" data-size={block.content.cardSize ?? "medium"}>
          <div className="cf-stack__deck" data-remaining={Math.min(2, items.length - index - 1)}>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={card.id}
                className="cf-stack__top"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1, transition: { type: "spring", stiffness: tokens.spring.stiffness, damping: tokens.spring.damping } }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: -80, rotate: -6, transition: { duration: tokens.durationBase * 0.5 } }}
              >
                <Flashcard hint={block.content.hint !== false} card={card} flipped={flipped.has(card.id)} onFlip={() => flip(card.id)} index={index} total={items.length} />
              </motion.div>
            </AnimatePresence>
          </div>
          <SideAudio card={card} flipped={flipped.has(card.id)} />
          <div className="cf-stack__nav">
            <button className="cf-iconbtn" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} aria-label={t("previousCard")}>
              <ChevronLeft size="1.2em" />
            </button>
            <span className="cf-stack__count" aria-live="polite">
              {index + 1} / {items.length}
            </span>
            <button className="cf-iconbtn" onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))} disabled={index === items.length - 1} aria-label={t("nextCard")}>
              <ChevronRight size="1.2em" />
            </button>
          </div>
        </div>
      </Frame>
    );
  }

  return (
    <Frame block={block} itemCount={items.length}>
      <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
      <div className="cf-cardgrid" role="list" data-size={block.content.cardSize ?? "medium"}>
        {items.map((c, i) => (
          <RevealItem key={c.id} role="listitem">
            <Flashcard hint={block.content.hint !== false} card={c} flipped={flipped.has(c.id)} onFlip={() => flip(c.id)} index={i} total={items.length} />
            <SideAudio card={c} flipped={flipped.has(c.id)} />
          </RevealItem>
        ))}
      </div>
    </Frame>
  );
}
