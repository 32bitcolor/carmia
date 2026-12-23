import "@carmia/schema/labels/blocks";
import type { BlockOf, Media } from "@carmia/schema";
import { RevealItem, motion, useMotionTokens } from "@carmia/motion";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BlockHeading, Frame, Rich, Txt, useEditing, useRuntime, useT, type BlockProps, Said } from "./core.tsx";
import { Icon } from "./icons.tsx";
import { Img } from "./media-blocks.tsx";

type Action = NonNullable<BlockOf<"cards">["content"]["items"][number]["link"]>;

/** Where an action goes: a lesson (button) or an address (link). */
function useAction(a: Action | undefined): { href?: string; onClick?: () => void; external: boolean } | null {
  const { goToLesson } = useRuntime();
  if (!a) return null;
  if (a.kind === "lesson") return a.lessonId && goToLesson ? { onClick: () => goToLesson(a.lessonId!), external: false } : null;
  const href = a.kind === "email" ? (a.email ? `mailto:${a.email}` : undefined) : a.url && /^https?:\/\//i.test(a.url) ? a.url : undefined;
  return href ? { href, external: a.kind === "url" } : null;
}

/* ----------------------------------------------------------- before / after */

export function BeforeAfterBlock({ block }: BlockProps<BlockOf<"before-after">>) {
  const t = useT();
  const { before, after, beforeLabel, afterLabel, start, caption } = block.content;
  const editing = useEditing();
  const id = useId();
  const [pos, setPos] = useState(start);
  const [showing, setShowing] = useState<"before" | "after">("before");
  const toggle = block.variant === "toggle";
  return (
    <Frame block={block}>
      <figure className="cf-ba">
        {toggle ? (
          <>
            <div className="cf-ba__stage" data-showing={showing}>
              <div className="cf-ba__layer" data-layer="after" aria-hidden={showing !== "after"}>
                <Img media={after} />
              </div>
              <div className="cf-ba__layer" data-layer="before" aria-hidden={showing !== "before"}>
                <Img media={before} />
              </div>
            </div>
            <div className="cf-ba__switch" role="group" aria-label={t("compareImages")}>
              {(["before", "after"] as const).map((k) => (
                <button key={k} type="button" className="cf-ba__option" aria-pressed={showing === k} onClick={() => setShowing(k)}>
                  {k === "before" ? beforeLabel : afterLabel}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="cf-ba__stage" style={{ "--cf-ba": `${pos * 100}%` } as CSSProperties}>
            <div className="cf-ba__layer" data-layer="after">
              <Img media={after} />
            </div>
            <div className="cf-ba__layer cf-ba__layer--clip" data-layer="before">
              <Img media={before} />
            </div>
            <span className="cf-ba__tag" data-side="before" aria-hidden>
              <Said text={beforeLabel} />
            </span>
            <span className="cf-ba__tag" data-side="after" aria-hidden>
              <Said text={afterLabel} />
            </span>
            <span className="cf-ba__divider" aria-hidden>
              <span className="cf-ba__handle">
                <ArrowRight size="0.9em" style={{ transform: "rotate(180deg)" }} />
                <ArrowRight size="0.9em" />
              </span>
            </span>
            {/* A real range input over the images: drag, click, or arrow keys. */}
            <label className="cf-sr" htmlFor={id}>
              <Said text={t("compare", { before: beforeLabel, after: afterLabel })} />
            </label>
            <input
              id={id}
              className="cf-ba__range"
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(pos * 100)}
              aria-valuetext={`${Math.round(pos * 100)}% ${beforeLabel}, ${100 - Math.round(pos * 100)}% ${afterLabel}`}
              onChange={(e) => setPos(Number(e.target.value) / 100)}
              disabled={editing}
            />
          </div>
        )}
        {(caption || editing) && (
          <figcaption className="cf-figure__caption">
            <Txt format value={caption} field={["content", "caption"]} placeholder="Caption (optional)" />
          </figcaption>
        )}
      </figure>
    </Frame>
  );
}

/* --------------------------------------------------------------------- cards */

function CardShell({ link, children, className }: { link?: Action; children: ReactNode; className: string }) {
  const editing = useEditing();
  const go = useAction(link);
  if (!go || editing) return <div className={className}>{children}</div>;
  if (go.onClick)
    return (
      <button type="button" className={`${className} cf-tile--link`} onClick={go.onClick}>
        {children}
      </button>
    );
  return (
    <a className={`${className} cf-tile--link`} href={go.href} target={go.external ? "_blank" : undefined} rel={go.external ? "noopener noreferrer" : undefined}>
      {children}
    </a>
  );
}

export function CardsBlock({ block }: BlockProps<BlockOf<"cards">>) {
  const { heading, intro, columns, items } = block.content;
  const editing = useEditing();
  const v = block.variant;
  return (
    <Frame block={block} itemCount={items.length}>
      <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
      {intro && <Rich html={intro ?? ""} className="cf-prose cf-tiles__intro" field={["content", "intro"]} />}
      <ul className="cf-tiles" data-variant={v} style={{ "--cf-cols": columns } as CSSProperties}>
        {items.map((it, i) => (
          <RevealItem as="li" key={it.id} className="cf-tiles__item">
            <CardShell link={it.link} className="cf-tile">
              {v !== "icon" && it.image && (
                <span className="cf-tile__media">
                  <Img media={it.image} />
                </span>
              )}
              {v === "icon" && (
                <span className="cf-tile__icon" aria-hidden>
                  <Icon name={it.icon ?? "sparkles"} />
                </span>
              )}
              <span className="cf-tile__text">
                <Txt as="span" className="cf-tile__title" value={it.title} field={["content", "items", i, "title"]} />
                {(it.body || editing) && <Rich as="span" html={it.body} className="cf-tile__body" field={["content", "items", i, "body"]} placeholder="One sentence…" />}
                {it.link && !editing && <ArrowUpRight className="cf-tile__go" size="1.1em" aria-hidden />}
              </span>
            </CardShell>
          </RevealItem>
        ))}
      </ul>
    </Frame>
  );
}

/* ---------------------------------------------------------------------- hero */

function HeroMedia({ media }: { media: Media }) {
  const { reduced } = useMotionTokens();
  // A slow push-in: cinematic, and gone entirely under reduced motion.
  return (
    <motion.div className="cf-herob__media" initial={reduced ? false : { scale: 1.08, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 2.4, ease: [0.16, 1, 0.3, 1] }}>
      <Img media={media} eager />
    </motion.div>
  );
}

export function HeroBlock({ block }: BlockProps<BlockOf<"hero">>) {
  const { eyebrow, heading, body, image, cta, height, align } = block.content;
  const editing = useEditing();
  const { tokens, reduced } = useMotionTokens();
  const go = useAction(cta?.action);
  const v = block.variant;
  const rise = (i: number) =>
    reduced ? {} : { initial: { opacity: 0, y: tokens.distance * 1.4 }, animate: { opacity: 1, y: 0 }, transition: { duration: tokens.durationBase * 1.6, ease: tokens.ease, delay: 0.15 + i * 0.12 } };
  const text = (
    <div className="cf-herob__text" data-align={align}>
      {(eyebrow || editing) && (
        <motion.p className="cf-herob__eyebrow" {...rise(0)}>
          <Txt format value={eyebrow} field={["content", "eyebrow"]} placeholder="Eyebrow (optional)" />
        </motion.p>
      )}
      <motion.h2 className="cf-herob__title" {...rise(1)}>
        <Txt format value={heading} field={["content", "heading"]} placeholder="Heading" />
      </motion.h2>
      {(body || editing) && (
        <motion.div {...rise(2)}>
          <Rich html={body ?? ""} className="cf-herob__body" field={["content", "body"]} placeholder="A sentence or two…" />
        </motion.div>
      )}
      {cta && (
        <motion.div className="cf-herob__cta" {...rise(3)}>
          {go?.onClick ? (
            <button type="button" className="cf-btn cf-btn--cta" onClick={go.onClick} disabled={editing}>
              <Said text={cta.label} /> <ArrowRight size="1em" aria-hidden className="cf-btn__arrow" />
            </button>
          ) : (
            <a className="cf-btn cf-btn--cta" href={editing ? undefined : go?.href} target={go?.external ? "_blank" : undefined} rel={go?.external ? "noopener noreferrer" : undefined} aria-disabled={!go || undefined}>
              <Said text={cta.label} /> <ArrowUpRight size="1em" aria-hidden className="cf-btn__arrow" />
            </a>
          )}
        </motion.div>
      )}
    </div>
  );
  return (
    <Frame block={block} width={v === "split" ? "wide" : "full"} bleed={v !== "split"}>
      <div className="cf-herob" data-variant={v} data-height={height} data-has-image={!!image || undefined}>
        {v === "full-bleed" && image && (
          <>
            <HeroMedia media={image} />
            <span className="cf-herob__scrim" aria-hidden />
          </>
        )}
        {text}
        {v === "split" && image && (
          <div className="cf-herob__side">
            <HeroMedia media={image} />
          </div>
        )}
      </div>
    </Frame>
  );
}

/* ------------------------------------------------------------ scrollytelling */

/**
 * Steps scroll past a sticky image that follows the step in view. In the
 * editor, on narrow screens, in print and with reduced motion's stacked
 * fallback, each step shows its own image inline.
 */
export function ScrollytellingBlock({ block }: BlockProps<BlockOf<"scrollytelling">>) {
  const t = useT();
  const { heading, steps, side } = block.content;
  const editing = useEditing();
  const { reduced } = useMotionTokens();
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLElement | null)[]>([]);
  // Each step's image, carrying the previous one forward when a step has none.
  const images = useMemo(() => {
    let last: Media | undefined;
    return steps.map((s) => (last = s.image ?? last));
  }, [steps]);
  useEffect(() => {
    if (editing) return;
    // The step nearest the middle of the screen: a jump (a link, a fast flick, pictures loading above) can bring
    // several across it at once.
    const near = new Set<HTMLElement>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) near[e.isIntersecting ? "add" : "delete"](e.target as HTMLElement);
        const off = (el: HTMLElement) => {
          const r = el.getBoundingClientRect();
          return Math.max(r.top - innerHeight / 2, innerHeight / 2 - r.bottom, 0);
        };
        const best = [...near].sort((a, b) => off(a) - off(b))[0];
        if (best) setActive(Number(best.dataset.step));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [editing, steps.length]);
  const overlay = block.variant === "overlay";
  const distinct = [...new Set(images.filter(Boolean))] as Media[];
  return (
    <Frame block={block} width={overlay ? "full" : "wide"} bleed={overlay}>
      <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
      <div className="cf-scrolly" data-variant={block.variant} data-side={side} data-editing={editing || undefined}>
        {!editing && (
          <div className="cf-scrolly__pane" aria-hidden>
            {distinct.map((m) => (
              <div key={m.src} className="cf-scrolly__media" data-on={images[active] === m || undefined} data-instant={reduced || undefined}>
                <Img media={m} eager />
              </div>
            ))}
          </div>
        )}
        <ol className="cf-scrolly__steps">
          {steps.map((s, i) => (
            <li
              key={s.id}
              className="cf-scrolly__step"
              data-step={i}
              data-on={i === active || undefined}
              ref={(el) => {
                refs.current[i] = el;
              }}
            >
              {/* Inline image for the stacked fallback (narrow screens, print, editor). */}
              {s.image && (
                <span className="cf-scrolly__inline">
                  <Img media={s.image} />
                </span>
              )}
              <div className="cf-scrolly__card" data-surface="raised">
                <Rich html={s.text} className="cf-prose" field={["content", "steps", i, "text"]} placeholder="What happens in this step…" />
                {!editing && s.image && !s.image.decorative && <span className="cf-sr">{t("printImage")} <Said text={s.image.alt} /></span>}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Frame>
  );
}
