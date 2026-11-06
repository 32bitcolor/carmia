import type { BlockOf } from "@courseforge/schema";
import { AnimatePresence, RevealItem, motion, useMotionTokens } from "@courseforge/motion";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { useState } from "react";
import { BlockHeading, Frame, Rich, useRuntime, useT, type BlockProps } from "./core.tsx";
import { Img } from "./media-blocks.tsx";

// Flashcards load on demand (kept out of the player's initial JS).


/* -------------------------------------------------------------- flashcards */

type Card = BlockOf<"flashcards">["content"]["items"][number];

function Flashcard({ card, flipped, onFlip, index, total }: { card: Card; flipped: boolean; onFlip: () => void; index: number; total: number }) {
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const spring = { type: "spring" as const, stiffness: tokens.spring.stiffness * 0.8, damping: tokens.spring.damping };
  return (
    <button
      className="cf-card"
      data-flipped={flipped || undefined}
      onClick={onFlip}
      aria-pressed={flipped}
    >
      <span className="cf-sr">{`${t("cardOf", { n: index + 1, total })}, ${flipped ? t("cardAnswer") : t("cardPrompt")}: `}</span>
      {reduced ? (
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={flipped ? "b" : "f"} className={`cf-card__face ${flipped ? "cf-card__back" : "cf-card__front"}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <Face card={card} back={flipped} />
          </motion.span>
        </AnimatePresence>
      ) : (
        <motion.span className="cf-card__inner" animate={{ rotateY: flipped ? 180 : 0 }} transition={spring}>
          <span className="cf-card__face cf-card__front" data-surface="raised" aria-hidden={flipped || undefined}>
            <Face card={card} back={false} />
          </span>
          <span className="cf-card__face cf-card__back" data-surface="brand" aria-hidden={!flipped || undefined}>
            <Face card={card} back />
          </span>
        </motion.span>
      )}
    </button>
  );
}

function Face({ card, back }: { card: Card; back: boolean }) {
  const t = useT();
  if (back) return <Rich html={card.back.text} as="span" className="cf-card__text" />;
  return (
    <>
      {card.front.image && <Img media={card.front.image} className="cf-card__img" />}
      {card.front.text && <Rich html={card.front.text} as="span" className="cf-card__text cf-card__prompt" />}
      <span className="cf-card__hint" aria-hidden>
        <RotateCcw size="0.9em" /> {t("flip")}
      </span>
    </>
  );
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
        <div className="cf-stack">
          <div className="cf-stack__deck" data-remaining={Math.min(2, items.length - index - 1)}>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={card.id}
                className="cf-stack__top"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1, transition: { type: "spring", stiffness: tokens.spring.stiffness, damping: tokens.spring.damping } }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: -80, rotate: -6, transition: { duration: tokens.durationBase * 0.5 } }}
              >
                <Flashcard card={card} flipped={flipped.has(card.id)} onFlip={() => flip(card.id)} index={index} total={items.length} />
              </motion.div>
            </AnimatePresence>
          </div>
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
      <div className="cf-cardgrid" role="list">
        {items.map((c, i) => (
          <RevealItem key={c.id} role="listitem">
            <Flashcard card={c} flipped={flipped.has(c.id)} onFlip={() => flip(c.id)} index={i} total={items.length} />
          </RevealItem>
        ))}
      </div>
    </Frame>
  );
}
