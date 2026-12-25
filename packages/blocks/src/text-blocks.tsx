import type { BlockOf } from "@carmia/schema";
import { AnimatePresence, RevealItem, motion, useMotionTokens } from "@carmia/motion";
import { Check, ChevronLeft, ChevronRight, CircleCheck, Info, Lightbulb, TriangleAlert } from "lucide-react";
import { Suspense, lazy, useContext, useEffect, useState } from "react";
import { DividerContext, BlockHeading, Frame, Rich, Txt, useEditing, useRuntime, useT, type BlockProps } from "./core.tsx";
import { ZoomImg } from "./media-blocks.tsx";

export function TextBlock({ block }: BlockProps<BlockOf<"text">>) {
  const { heading, body, columns, columnImages } = block.content;
  const editing = useEditing();
  const v = block.variant;
  if (v === "columns") {
    const cols = columns?.length ? columns : [body];
    return (
      <Frame block={block} width="wide">
        <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
        <div className="cf-columns" style={{ "--cf-cols": cols.length } as React.CSSProperties}>
          {cols.map((c, i) => (
            <div key={i}>
              {columnImages?.[i]?.image?.src && <ZoomImg media={columnImages[i].image} className="cf-columns__img" id={`${block.id}-${i}`} />}
              <Rich html={c} className="cf-prose" field={columns?.length ? ["content", "columns", i] : ["content", "body"]} />
            </div>
          ))}
        </div>
      </Frame>
    );
  }
  const sub = v === "subheading" || v === "subheading-paragraph";
  return (
    <Frame block={block}>
      {v !== "paragraph" && (
        <BlockHeading field={["content", "heading"]} placeholder={sub ? "Subheading" : "Heading"} level={sub ? 3 : 2}>
          {heading}
        </BlockHeading>
      )}
      {v !== "heading" && v !== "subheading" && (body || editing) && <Rich html={body} className="cf-prose" field={["content", "body"]} placeholder="Write something…" />}
    </Frame>
  );
}

/** A setting's small, medium or large value; undefined when it isn't set, so the design's own applies. */
const step = (v: "S" | "M" | "L" | undefined, s: string, m: string, l: string) => (v === "S" ? s : v === "M" ? m : v === "L" ? l : undefined);

export function StatementBlock({ block }: BlockProps<BlockOf<"statement">>) {
  const { text, attribution, divider, dividerSize, dividerSpacing } = block.content;
  const v = block.variant;
  const band = v === "band";
  const shaded = v === "shaded" || v === "shaded-accent";
  return (
    <Frame
      block={block}
      surface={block.style.surface === "page" ? (band ? "brand" : shaded ? "subtle" : undefined) : undefined}
      // Left-aligned variants share the reading column's edge; centered ones sit narrower.
      width={v === "rule" || v === "framed" ? "narrow" : shaded ? "wide" : "text"}
      vars={{
        "--cf-div": v === "framed" ? step(dividerSize, "1px", "3px", "6px") : step(dividerSize, "2px", "5px", "9px"),
        "--cf-div-len": step(dividerSize, "4.75rem", "9rem", "100%"),
        "--cf-div-gap": step(dividerSpacing, "clamp(20px, 2.6vw, 28px)", "clamp(36px, 5vw, 60px)", "clamp(56px, 8vw, 96px)"),
      }}
    >
      <figure className="cf-statement__body" data-divider={divider === false ? "none" : undefined}>
        <Rich html={text} className="cf-statement__text" field={["content", "text"]} />
        <Txt format as="figcaption" className="cf-statement__by" value={attribution} field={attribution ? ["content", "attribution"] : undefined} />
      </figure>
    </Frame>
  );
}

const LazyIcon = lazy(() => import("./icons.tsx").then((m) => ({ default: m.Icon })));

const NOTE_ICON = { info: Info, tip: Lightbulb, warning: TriangleAlert, success: CircleCheck, accent: Info } as const;

export function NoteBlock({ block }: BlockProps<BlockOf<"note">>) {
  const Icon = NOTE_ICON[block.variant];
  const { icon, iconImage, iconColor, hideIcon, color, size } = block.content;
  return (
    <Frame block={block} vars={{ "--cf-note-size": step(size, "1em", "1.2em", "1.5em") }}>
      <aside className="cf-note__box" role="note" data-bg={color?.toLowerCase()} data-noicon={hideIcon || undefined}>
        {!hideIcon && (
          <span className="cf-note__icon" aria-hidden data-accent={iconColor?.toLowerCase()} data-image={iconImage?.src ? "" : undefined}>
            {iconImage?.src ? (
              <img src={iconImage.src} alt="" />
            ) : icon ? (
              <Suspense fallback={<Icon size="1.25em" strokeWidth={1.9} />}>
                <LazyIcon name={icon} className="cf-note__glyph" />
              </Suspense>
            ) : (
              <Icon size="1.25em" strokeWidth={1.9} />
            )}
          </span>
        )}
        <div>
          <Txt format as="p" className="cf-note__title" value={block.content.title} field={["content", "title"]} placeholder="Title (optional)" />
          <Rich html={block.content.body} className="cf-prose" field={["content", "body"]} />
        </div>
      </aside>
    </Frame>
  );
}

/** Photo size and spacing, shared by every quote layout. */
const quoteVars = (c: BlockOf<"quote">["content"], portrait = false) => ({
  // The portrait layout's photo is large to begin with, so its sizes go down from there.
  "--cf-photo": portrait ? step(c.imageSize, "0.55", "0.78", "1") : step(c.imageSize, "1", "1.5", "2.1"),
  "--cf-quote-pad": step(c.spacing, "0px", "clamp(16px, 2.4vw, 28px)", "clamp(32px, 5vw, 60px)"),
  "--cf-div": step(c.dividerSize, "30%", "60%", "100%"),
});

function QuoteCarousel({ block }: BlockProps<BlockOf<"quote">>) {
  const t = useT();
  const { text, name, role, avatar, more } = block.content;
  const quotes = [{ id: "first", text, name, role, avatar }, ...more];
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const { tokens, reduced } = useMotionTokens();
  const q = quotes[Math.min(i, quotes.length - 1)]!;
  const go = (n: number) => {
    setDir(n > i || (i === quotes.length - 1 && n === 0) ? 1 : -1);
    setI((n + quotes.length) % quotes.length);
  };
  const field = (k: string): (string | number)[] | undefined => (i === 0 ? ["content", k] : ["content", "more", i - 1, k]);
  return (
    <Frame block={block} vars={quoteVars(block.content)}>
      <div className="cf-quotes" role="region" aria-roledescription="carousel" aria-label={t("quotes")}>
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.figure
            key={q.id}
            className="cf-quote__figure"
            data-surface={block.content.border ? "raised" : undefined}
            data-border={block.content.border || undefined}
            aria-roledescription="slide"
            aria-label={t("of", { n: i + 1, total: quotes.length })}
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: dir * 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: -dir * 24 }}
            transition={{ duration: tokens.durationBase, ease: tokens.ease }}
          >
            {block.content.mark && (
              <span className="cf-quote__mark" aria-hidden>
                “
              </span>
            )}
            <blockquote className="cf-quote__text">
              <Rich html={q.text} field={field("text")} />
            </blockquote>
            <figcaption className="cf-quote__by">
              {q.avatar && <img className="cf-quote__avatar" src={q.avatar.src} alt="" />}
              <span>
                <Txt format className="cf-quote__name" value={q.name} field={field("name")} placeholder="Name" />
                <Txt format className="cf-quote__role" value={q.role} field={field("role")} placeholder="Role" />
              </span>
            </figcaption>
          </motion.figure>
        </AnimatePresence>
        {quotes.length > 1 && (
          <div className="cf-quotes__nav">
            <button className="cf-iconbtn" aria-label={t("previousQuote")} onClick={() => go(i - 1)}>
              <ChevronLeft size="1.1em" />
            </button>
            <div className="cf-quotes__dots">
              {quotes.map((x, n) => (
                <button key={x.id} className="cf-quotes__dot" aria-label={t("quoteNumber", { n: n + 1 })} aria-current={n === i} onClick={() => go(n)} />
              ))}
            </div>
            <button className="cf-iconbtn" aria-label={t("nextQuote")} onClick={() => go(i + 1)}>
              <ChevronRight size="1.1em" />
            </button>
          </div>
        )}
      </div>
    </Frame>
  );
}

/** Quote layouts with the photo as part of the layout (Rise's quotes A–D), not beside the name. */
const QUOTE_PHOTO_LAYOUT = new Set(["centered", "centered-large", "portrait", "shaded"]);

export function QuoteBlock({ block }: BlockProps<BlockOf<"quote">>) {
  const { text, name, role, avatar, image, mark, align, overlay, overlayOpacity, divider } = block.content;
  const v = block.variant;
  const onImage = v === "on-image";
  const editing = useEditing();
  if (v === "carousel") return <QuoteCarousel block={block} />;
  if (QUOTE_PHOTO_LAYOUT.has(v)) {
    return (
      <Frame block={block} width="text" surface={v === "shaded" && block.style.surface === "page" ? "subtle" : undefined} vars={quoteVars(block.content, v === "portrait")}>
        <figure className="cf-quote__figure cf-quote__layout" data-divider={divider === false ? "none" : undefined}>
          {avatar && <img className="cf-quote__photo" src={avatar.src} alt="" style={{ objectPosition: `${avatar.focal.x * 100}% ${avatar.focal.y * 100}%` }} />}
          <div className="cf-quote__main">
            {v === "portrait" && mark && (
              <span className="cf-quote__mark" aria-hidden>
                “
              </span>
            )}
            <blockquote className="cf-quote__text">
              <Rich html={text} field={["content", "text"]} />
            </blockquote>
            {(name || role || editing) && (
              <figcaption className="cf-quote__by">
                <span>
                  <Txt format className="cf-quote__name" value={name} field={["content", "name"]} placeholder="Name" />
                  <Txt format className="cf-quote__role" value={role} field={["content", "role"]} placeholder="Role" />
                </span>
              </figcaption>
            )}
          </div>
        </figure>
      </Frame>
    );
  }
  return (
    <Frame block={block} width={onImage ? "full" : undefined} bleed={onImage} vars={{ ...quoteVars(block.content), "--cf-wash": onImage && overlayOpacity !== undefined ? Math.max(overlay === "light" ? 0.72 : 0.6, overlayOpacity) : undefined }}>
      {onImage && image && (
        <div className="cf-quote__media" data-overlay={overlay} data-flat={overlayOpacity !== undefined || undefined} aria-hidden>
          <img src={image.src} alt="" style={{ objectPosition: `${image.focal.x * 100}% ${image.focal.y * 100}%` }} />
        </div>
      )}
      <figure className="cf-quote__figure" data-surface={block.variant === "card" ? "raised" : undefined} data-align={onImage ? align : undefined}>
        {mark && (
          <span className="cf-quote__mark" aria-hidden>
            “
          </span>
        )}
        <blockquote className="cf-quote__text">
          <Rich html={text} field={["content", "text"]} />
        </blockquote>
        {(name || role || editing) && (
          <figcaption className="cf-quote__by">
            {avatar && <img className="cf-quote__avatar" src={avatar.src} alt="" />}
            <span>
              <Txt format className="cf-quote__name" value={name} field={["content", "name"]} placeholder="Name" />
              <Txt format className="cf-quote__role" value={role} field={["content", "role"]} placeholder="Role" />
            </span>
          </figcaption>
        )}
      </figure>
    </Frame>
  );
}

function useChecklist(courseId: string, blockId: string) {
  const key = `cf:${courseId}:check:${blockId}`;
  const [checked, setChecked] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {
      return new Set();
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify([...checked]));
    } catch {
      /* storage unavailable (e.g. sandboxed LMS frame) */
    }
  }, [key, checked]);
  const toggle = (id: string) =>
    setChecked((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return { checked, toggle };
}

export function ListBlock({ block }: BlockProps<BlockOf<"list">>) {
  const t = useT();
  const { heading, items, indent, spacing, color } = block.content;
  const { courseId } = useRuntime();
  const { checked, toggle } = useChecklist(courseId, block.id);
  const editing = useEditing();
  const v = block.variant;
  const Tag = v === "numbered" ? "ol" : "ul";
  return (
    <Frame block={block} width={v === "cards" ? "wide" : undefined} itemCount={items.length} vars={{ "--cf-list-in": step(indent, "0px", "1.5em", "3em"), "--cf-list-gap": spacing !== undefined ? `${spacing}px` : undefined }}>
      <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
      <Tag className="cf-list__items" role="list" data-accent={color?.toLowerCase()}>
        {items.map((it, i) => (
          <RevealItem as="li" key={it.id} className="cf-list__item" data-surface={v === "cards" ? "raised" : undefined}>
            {v === "checklist" && editing ? (
              <div className="cf-check">
                <span className="cf-check__box" aria-hidden />
                <Rich html={it.text} as="span" className="cf-check__label" field={["content", "items", i, "text"]} label={`Item ${i + 1}`} item={items[i - 1]?.text ?? null} />
              </div>
            ) : v === "checklist" ? (
              <label className="cf-check" data-checked={checked.has(it.id) || undefined}>
                <input type="checkbox" checked={checked.has(it.id)} onChange={() => toggle(it.id)} />
                <span className="cf-check__box" aria-hidden>
                  <motion.svg viewBox="0 0 24 24" initial={false} animate={checked.has(it.id) ? "on" : "off"}>
                    <motion.path
                      d="M5 12.5l4.5 4.5L19 7.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      variants={{ on: { pathLength: 1, opacity: 1 }, off: { pathLength: 0, opacity: 0 } }}
                      transition={{ duration: 0.25 }}
                    />
                  </motion.svg>
                </span>
                <Rich html={it.text} as="span" className="cf-check__label" />
              </label>
            ) : (
              <>
                <span className="cf-list__marker" aria-hidden>
                  {v === "numbered" ? i + 1 : v === "cards" ? String(i + 1).padStart(2, "0") : null}
                </span>
                <Rich html={it.text} className="cf-list__text" field={["content", "items", i, "text"]} label={`Item ${i + 1}`} item={items[i - 1]?.text ?? null} />
              </>
            )}
          </RevealItem>
        ))}
      </Tag>
      {v === "checklist" && (
        <p className="cf-list__progress" aria-live="polite">
          <Check size="1em" aria-hidden /> {t("stepsDone", { n: checked.size, total: items.length })}
        </p>
      )}
    </Frame>
  );
}

export function DividerBlock({ block }: BlockProps<BlockOf<"divider">>) {
  const v = block.variant;
  const accent = block.content.color?.toLowerCase();
  const numbers = useContext(DividerContext);
  return (
    <Frame block={block}>
      <div className="cf-divider__wrap" data-accent={accent}>
      {v === "numbered" ? (
        <div className="cf-divider__numbered" role="separator">
          <span>{numbers?.get(block.id) ?? block.content.number ?? 1}</span>
          <Txt as="em" value={block.content.label} field={["content", "label"]} placeholder="Label" />
        </div>
      ) : v === "ornament" ? (
        <div className="cf-divider__ornament" role="separator" aria-hidden>
          <i />
          <i />
          <i />
        </div>
      ) : v === "line" ? (
        <hr className="cf-divider__line" />
      ) : (
        <div className="cf-divider__spacer" aria-hidden />
      )}
      </div>
    </Frame>
  );
}
