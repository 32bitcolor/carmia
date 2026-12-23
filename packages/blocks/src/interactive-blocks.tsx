import { plainWords } from "@carmia/schema/text-style";
import type { BlockOf } from "@carmia/schema";
import { AnimatePresence, RevealItem, motion, useMotionTokens } from "@carmia/motion";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { BlockHeading, Frame, Rich, Txt, useEditing, useRuntime, useT, type BlockProps, NarrationSlot, Said } from "./core.tsx";
import { ItemImage, VideoSlot, ZoomImg } from "./media-blocks.tsx";

/* --------------------------------------------------------------- accordion */

export function AccordionBlock({ block }: BlockProps<BlockOf<"accordion">>) {
  const { heading, items, allowMultiple, headingLevel: H = "h3" } = block.content;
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
              <H className="cf-acc__heading">
                {editing ? (
                  // Editor: a plain row (buttons can't host editable text); panels are always open.
                  <div className="cf-acc__trigger" data-editing>
                    <Txt value={it.title} field={["content", "items", idx, "title"]} />
                  </div>
                ) : (
                  <button className="cf-acc__trigger" aria-expanded={isOpen} aria-controls={pid} onClick={() => toggle(it.id)}>
                    <span><Said text={it.title} /></span>
                    <motion.span className="cf-acc__icon" aria-hidden animate={{ rotate: isOpen ? 45 : 0 }} transition={reduced ? { duration: 0 } : spring}>
                      <Plus size="1.1em" strokeWidth={2.2} />
                    </motion.span>
                  </button>
                )}
              </H>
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
                      {it.media && <ItemImage align={it.imageAlign} media={it.media} className="cf-acc__media" zoom={block.content.zoom} id={it.id} />}
                      <VideoSlot video={it.video} />
                      {it.narration?.position === "top" && <NarrationSlot narration={it.narration} label={it.title} />}
                      <Rich html={it.body} className="cf-prose" field={["content", "items", idx, "body"]} />
                      {it.narration?.position !== "top" && <NarrationSlot narration={it.narration} label={it.title} />}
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
  const list = useRef<HTMLDivElement>(null);
  // Tabs that don't fit scroll sideways; the edge with more tabs fades, so nobody misses them on a phone.
  const [more, setMore] = useState("");
  const measure = () => {
    const el = list.current;
    if (!el) return;
    const at = Math.abs(el.scrollLeft); // negative in right-to-left
    const next = [at > 1 && "start", at + el.clientWidth < el.scrollWidth - 1 && "end"].filter(Boolean).join(" ");
    setMore((m) => (m === next ? m : next));
  };
  useEffect(() => {
    const el = list.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items.length]);
  const uid = useId();

  const select = (i: number, focus = false) => {
    setDir(i > active ? 1 : -1);
    setActive(i);
    seen.current.add(i);
    if (seen.current.size === items.length) markComplete(block.id);
    if (focus) tabs.current[i]?.focus();
    const el = list.current;
    const behavior = reduced ? "auto" : "smooth";
    if (el && (i === 0 || i === items.length - 1)) {
      // The first and last tabs take the row all the way to its edge, so no fade is left over them.
      const end = (el.scrollWidth - el.clientWidth) * (getComputedStyle(el).direction === "rtl" ? -1 : 1);
      el.scrollTo({ left: i === 0 ? 0 : end, behavior });
    } else tabs.current[i]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior });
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
        <div ref={list} className="cf-tabs__list" role="tablist" onKeyDown={onKey} onScroll={measure} data-more={more || undefined}>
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
              <span className="cf-tabs__label"><Said text={t.title} /></span>
            </button>
          ))}
        </div>
        {/* The panel stays put while its content changes: focus sent to it mid-change isn't lost with the old content. */}
        <div className="cf-tabs__panelwrap" id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-tab-${active}`} tabIndex={0}>
          <AnimatePresence mode="wait" initial={false} custom={dir}>
            <motion.div
              key={active}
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
              <div className={item.media ? (item.imageAlign ? "cf-tabs__stack" : "cf-tabs__grid") : undefined}>
                {item.media && <ItemImage align={item.imageAlign} media={item.media} className="cf-tabs__media" zoom={block.content.zoom} id={item.id} />}
                {item.narration?.position === "top" && <NarrationSlot key={item.id} narration={item.narration} label={item.title} />}
                <Rich html={item.body} className="cf-prose" field={["content", "items", active, "body"]} />
                {item.narration?.position !== "top" && <NarrationSlot key={item.id} narration={item.narration} label={item.title} />}
              </div>
              <VideoSlot video={item.video} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </Frame>
  );
}

/* ----------------------------------------------------------------- process */

/** Rise's process: one step at a time in a card; done once the learner reaches the last one. */
function ProcessSlides({ block }: BlockProps<BlockOf<"process">>) {
  const t = useT();
  const { heading, items, zoom, headingLevel: H = "h3" } = block.content;
  const { markComplete } = useRuntime();
  const editing = useEditing();
  const { tokens, reduced } = useMotionTokens();
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const n = Math.min(i, items.length - 1);
  const { stepLabel, stepCount } = block.content;
  const count = stepLabel ? `${stepLabel} ${t("of", { n: n + 1, total: items.length })}` : t("stepOf", { n: n + 1, total: items.length });
  const s = items[n]!;
  useEffect(() => {
    if (n === items.length - 1 && !editing) markComplete(block.id);
  }, [n, items.length, editing, block.id, markComplete]);
  const go = (k: number) => {
    setDir(k > n ? 1 : -1);
    setI(Math.max(0, Math.min(items.length - 1, k)));
  };
  return (
    <Frame block={block}>
      <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
      <div className="cf-slides" role="group" aria-roledescription="carousel" aria-label={plainWords(heading) || t("steps")}>
        <button className="cf-iconbtn cf-slides__prev" onClick={() => go(n - 1)} disabled={n === 0} aria-label={t("previousStep")}>
          <ChevronLeft size="1.2em" />
        </button>
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div
            key={s.id}
            className="cf-slides__card"
            data-surface="raised"
            aria-roledescription="slide"
            aria-label={count}
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: dir * 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: -dir * 24 }}
            transition={{ duration: tokens.durationBase, ease: tokens.ease }}
          >
            <Txt as={H} className="cf-slides__title" value={s.title} field={["content", "items", n, "title"]} />
            {s.narration?.position === "top" && <NarrationSlot narration={s.narration} label={s.title} />}
            <Rich html={s.body} className="cf-prose" field={["content", "items", n, "body"]} />
            {s.narration?.position !== "top" && <NarrationSlot narration={s.narration} label={s.title} />}
            {s.media && <ZoomImg media={s.media} className="cf-process__media" zoom={zoom} id={s.id} />}
            <VideoSlot video={s.video} />
          </motion.div>
        </AnimatePresence>
        <button className="cf-iconbtn cf-slides__next" data-primary={n < items.length - 1 || undefined} onClick={() => go(n + 1)} disabled={n === items.length - 1} aria-label={t("nextStep")}>
          <ChevronRight size="1.2em" />
        </button>
      </div>
      <p className={stepCount === false ? "cf-sr" : "cf-slides__count"} aria-live="polite">
        {count}
      </p>
    </Frame>
  );
}

export function ProcessBlock({ block }: BlockProps<BlockOf<"process">>) {
  if (block.variant === "slides") return <ProcessSlides block={block} />;
  return <ProcessList block={block} />;
}

function ProcessList({ block }: BlockProps<BlockOf<"process">>) {
  const { heading, items, headingLevel: H = "h3" } = block.content;
  const timeline = block.variant === "timeline";
  const editing = useEditing();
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
              {(s.date || (timeline && editing)) && (
                <Txt as="p" className="cf-process__date" value={s.date} field={["content", "items", i, "date"]} placeholder="Date" />
              )}
              <Txt as={H} className="cf-process__title" value={s.title} field={["content", "items", i, "title"]} />
              {s.narration?.position === "top" && <NarrationSlot narration={s.narration} label={s.title} />}
              <Rich html={s.body} className="cf-prose" field={["content", "items", i, "body"]} />
              {s.narration?.position !== "top" && <NarrationSlot narration={s.narration} label={s.title} />}
              {s.media && <ZoomImg media={s.media} className="cf-process__media" zoom={block.content.zoom} id={s.id} />}
              <VideoSlot video={s.video} />
            </div>
          </RevealItem>
        ))}
      </ol>
    </Frame>
  );
}
