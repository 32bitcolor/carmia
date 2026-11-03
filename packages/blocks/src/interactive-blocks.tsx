import type { BlockOf } from "@courseforge/schema";
import { AnimatePresence, RevealItem, motion, useMotionTokens } from "@courseforge/motion";
import { ChevronLeft, ChevronRight, Plus, RotateCcw } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { BlockHeading, Frame, Rich, Txt, useEditing, useRuntime, useT, type BlockProps } from "./core.tsx";
import { Img } from "./media-blocks.tsx";

/* --------------------------------------------------------------- accordion */

export function AccordionBlock({ block }: BlockProps<BlockOf<"accordion">>) {
  const { heading, items, allowMultiple } = block.content;
  const { tokens, reduced } = useMotionTokens();
  const { markComplete } = useRuntime();
  const editing = useEditing();
  const [openState, setOpen] = useState<Set<string>>(new Set());
  // In the editor every panel is open so all content can be edited in place.
  const open = editing ? new Set(items.map((i) => i.id)) : openState;
  const seen = useRef(new Set<string>());
  const uid = useId();

  const toggle = (id: string) => {
    seen.current.add(id);
    if (seen.current.size === items.length) markComplete(block.id);
    setOpen((prev) => {
      const n = allowMultiple ? new Set(prev) : new Set<string>();
      if (prev.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const spring = { type: "spring" as const, stiffness: tokens.spring.stiffness, damping: tokens.spring.damping + 6 };
  return (
    <Frame block={block} itemCount={items.length}>
      <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
      <div className="cf-acc">
        {items.map((it, idx) => {
          const isOpen = open.has(it.id);
          const pid = `${uid}-${it.id}`;
          return (
            <RevealItem key={it.id} className="cf-acc__row" data-open={isOpen || undefined} data-surface={block.variant === "cards" ? "raised" : undefined}>
              <h3 className="cf-acc__heading">
                {editing ? (
                  // Editor: a plain row (buttons can't host editable text); panels are always open.
                  <div className="cf-acc__trigger" data-editing>
                    <Txt value={it.title} field={["content", "items", idx, "title"]} />
                  </div>
                ) : (
                  <button className="cf-acc__trigger" aria-expanded={isOpen} aria-controls={pid} onClick={() => toggle(it.id)}>
                    <span>{it.title}</span>
                    <motion.span className="cf-acc__icon" aria-hidden animate={{ rotate: isOpen ? 45 : 0 }} transition={reduced ? { duration: 0 } : spring}>
                      <Plus size="1.1em" strokeWidth={2.2} />
                    </motion.span>
                  </button>
                )}
              </h3>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    id={pid}
                    role="region"
                    className="cf-acc__panel"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1, transition: reduced ? { duration: 0 } : { height: spring, opacity: { duration: tokens.durationBase * 0.6, delay: 0.06 } } }}
                    exit={{ height: 0, opacity: 0, transition: reduced ? { duration: 0 } : { height: { ...spring, damping: spring.damping + 8 }, opacity: { duration: 0.12 } } }}
                  >
                    <div className="cf-acc__content">
                      {it.media && <Img media={it.media} className="cf-acc__media" />}
                      <Rich html={it.body} className="cf-prose" field={["content", "items", idx, "body"]} />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </RevealItem>
          );
        })}
      </div>
    </Frame>
  );
}

/* -------------------------------------------------------------------- tabs */

export function TabsBlock({ block }: BlockProps<BlockOf<"tabs">>) {
  const { heading, items } = block.content;
  const { tokens, reduced } = useMotionTokens();
  const { markComplete } = useRuntime();
  const [active, setActive] = useState(0);
  const [dir, setDir] = useState(1);
  const seen = useRef(new Set<number>([0]));
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const uid = useId();

  const select = (i: number, focus = false) => {
    setDir(i > active ? 1 : -1);
    setActive(i);
    seen.current.add(i);
    if (seen.current.size === items.length) markComplete(block.id);
    if (focus) tabs.current[i]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const last = items.length - 1;
    const map: Record<string, number> = { ArrowRight: active === last ? 0 : active + 1, ArrowLeft: active === 0 ? last : active - 1, Home: 0, End: last };
    if (e.key in map) {
      e.preventDefault();
      select(map[e.key]!, true);
    }
  };
  const spring = { type: "spring" as const, stiffness: tokens.spring.stiffness * 1.3, damping: tokens.spring.damping + 4 };
  const item = items[active]!;
  const shift = reduced ? 0 : 14;

  return (
    <Frame block={block}>
      <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
      <div className="cf-tabs">
        <div className="cf-tabs__list" role="tablist" onKeyDown={onKey}>
          {items.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              role="tab"
              id={`${uid}-tab-${i}`}
              aria-selected={i === active}
              aria-controls={`${uid}-panel`}
              tabIndex={i === active ? 0 : -1}
              className="cf-tabs__tab"
              onClick={() => select(i)}
            >
              {i === active && (
                <motion.span layoutId={`${uid}-ind`} className="cf-tabs__indicator" transition={reduced ? { duration: 0 } : spring} />
              )}
              <span className="cf-tabs__label">{t.title}</span>
            </button>
          ))}
        </div>
        <div className="cf-tabs__panelwrap">
          <AnimatePresence mode="wait" initial={false} custom={dir}>
            <motion.div
              key={active}
              id={`${uid}-panel`}
              role="tabpanel"
              aria-labelledby={`${uid}-tab-${active}`}
              tabIndex={0}
              className="cf-tabs__panel"
              custom={dir}
              variants={{
                enter: (d: number) => ({ opacity: 0, x: d * shift }),
                center: { opacity: 1, x: 0, transition: { duration: tokens.durationBase * 0.7, ease: tokens.ease } },
                exit: (d: number) => ({ opacity: 0, x: d * -shift, transition: { duration: tokens.durationBase * 0.3 } }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
            >
              <div className={item.media ? "cf-tabs__grid" : undefined}>
                {item.media && <Img media={item.media} className="cf-tabs__media" />}
                <Rich html={item.body} className="cf-prose" field={["content", "items", active, "body"]} />
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </Frame>
  );
}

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

/* ----------------------------------------------------------------- process */

export function ProcessBlock({ block }: BlockProps<BlockOf<"process">>) {
  const { heading, items } = block.content;
  const timeline = block.variant === "timeline";
  return (
    <Frame block={block} itemCount={items.length}>
      <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
      <ol className="cf-process__list" data-kind={block.variant}>
        {items.map((s, i) => (
          <RevealItem as="li" key={s.id} className="cf-process__step">
            <span className="cf-process__marker" aria-hidden>
              {timeline ? null : i + 1}
            </span>
            <div className="cf-process__body">
              <Txt as="h3" className="cf-process__title" value={s.title} field={["content", "items", i, "title"]} />
              <Rich html={s.body} className="cf-prose" field={["content", "items", i, "body"]} />
              {s.media && <Img media={s.media} className="cf-process__media" />}
            </div>
          </RevealItem>
        ))}
      </ol>
    </Frame>
  );
}
