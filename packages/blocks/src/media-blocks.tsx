import { plainWords } from "@carmia/schema/text-style";
import type { BlockOf, InlineVideo, Media } from "@carmia/schema";
import { RevealItem, motion, useCountUp, useMotionTokens } from "@carmia/motion";
import { useScroll, useTransform } from "motion/react";
import { lazy, Suspense, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BlockHeading, Frame, Rich, Txt, useEditing, useRuntime, useT, type BlockProps, Said } from "./core.tsx";
import { linkProps } from "./links.ts";

// Icons load with the first block that shows one, so they stay out of the initial bundle.
const LazyIcon = lazy(() => import("./icons.tsx").then((m) => ({ default: m.Icon })));

export function Img({ media, className, eager }: { media: Media; className?: string; eager?: boolean }) {
  return (
    <img
      className={className}
      src={media.src}
      alt={media.decorative ? "" : media.alt}
      aria-hidden={media.decorative || undefined}
      width={media.width}
      height={media.height}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      style={{ objectPosition: `${media.focal.x * 100}% ${media.focal.y * 100}%` }}
    />
  );
}

const QuestionVideo = lazy(() => import("./more-blocks.tsx").then((m) => ({ default: m.QuestionVideo })));
/** A video inside a question or an item: nothing until it has an address. */
export function VideoSlot({ video }: { video?: Partial<InlineVideo> }) {
  if (!video?.src) return null;
  return (
    <Suspense fallback={<div className="cf-video__frame" aria-hidden />}>
      <QuestionVideo video={{ source: video.source ?? "embed", src: video.src, title: video.title ?? "", captions: video.captions ?? [], transcript: video.transcript }} />
    </Suspense>
  );
}

/** Media that drifts slightly slower than the page (disabled under reduced motion). */
function Parallax({ media, strength = 0.12 }: { media: Media; strength?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { reduced } = useMotionTokens();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [`-${strength * 50}%`, `${strength * 50}%`]);
  return (
    <div ref={ref} className="cf-parallax">
      <motion.div className="cf-parallax__layer" style={reduced ? undefined : { y, scale: 1 + strength }}>
        <Img media={media} eager />
      </motion.div>
    </div>
  );
}

// The full-screen viewer loads when a learner opens a picture.
const Lightbox = lazy(() => import("./more-blocks.tsx").then((m) => ({ default: m.Lightbox })));

/** A picture that is a link (Rise's image hyperlinks), named by its alt text. Without anywhere to go, just the picture. */
export function ImageLink({ link, name, className = "cf-zoom cf-imglink", children }: { link: NonNullable<BlockOf<"image">["content"]["link"]>; name: string; className?: string; children: ReactNode }) {
  const t = useT();
  const { goToLesson } = useRuntime();
  if (link.kind === "lesson")
    return link.lessonId && goToLesson ? (
      <button type="button" className={className} aria-label={name} onClick={() => goToLesson(link.lessonId!)}>
        {children}
      </button>
    ) : (
      <>{children}</>
    );
  const to = linkProps(link);
  if (!to) return <>{children}</>;
  return (
    <a className={className} {...to} aria-label={link.kind !== "url" || link.opens === "same" ? name : t(link.opens === "window" ? "linkNewWindow" : "linkNewTab", { name })}>
      {children}
    </a>
  );
}

/** An item's picture where the author put it: left, center, right or full width. */
export function ItemImage({ align, ...p }: Parameters<typeof ZoomImg>[0] & { align?: "left" | "center" | "right" | "full" }) {
  return align ? (
    <div className="cf-itemimg" data-align={align}>
      <ZoomImg {...p} />
    </div>
  ) : (
    <ZoomImg {...p} />
  );
}

/**
 * An item's picture (tab, accordion panel, process step, marker) that opens full screen when clicked,
 * like Rise's "zoom on click". Plain image while editing, when off, or when decorative.
 */
export function ZoomImg({ media, className, zoom = true, id }: { media: Media; className?: string; zoom?: boolean; id: string }) {
  const t = useT();
  const editing = useEditing();
  const [open, setOpen] = useState(false);
  const img = <Img media={media} className={className} />;
  if (!zoom || editing || !media.src || media.decorative) return img;
  return (
    <>
      <button type="button" className="cf-zoom" aria-haspopup="dialog" aria-label={t("viewFullSize", { name: media.alt })} onClick={() => setOpen(true)}>
        {img}
      </button>
      {open && (
        <Suspense fallback={null}>
          <Lightbox items={[{ id, image: media }]} index={0} onIndex={() => {}} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

function Zoomable({ block, children }: { block: BlockOf<"image">; children: ReactNode }) {
  const t = useT();
  const editing = useEditing();
  const [open, setOpen] = useState(false);
  const { image, caption, zoom, link } = block.content;
  if (editing || !image.src) return <>{children}</>;
  if (link) return <ImageLink link={link} name={image.alt || plainWords(caption) || t("openLink")}>{children}</ImageLink>;
  if (zoom === false || image.decorative) return <>{children}</>;
  return (
    <>
      <button type="button" className="cf-zoom" aria-haspopup="dialog" aria-label={t("viewFullSize", { name: image.alt })} onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && (
        <Suspense fallback={null}>
          <Lightbox items={[{ id: block.id, image, ...(caption && { caption }) }]} index={0} onIndex={() => {}} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

export function ImageBlock({ block }: BlockProps<BlockOf<"image">>) {
  const { image, caption, heading, body, imageSide } = block.content;
  const v = block.variant;
  const editing = useEditing();

  if (v === "hero" || v === "text-on-image") {
    return (
      <Frame block={block} width="full" bleed>
        <div className="cf-imghero" data-bg={v === "text-on-image" ? block.content.overlayColor?.toLowerCase() : undefined} data-align={v === "text-on-image" && block.content.textAlign === "start" ? "start" : undefined}>
          <Parallax media={image} strength={v === "hero" ? 0.14 : 0.08} />
          <div className="cf-imghero__scrim" aria-hidden style={v === "text-on-image" && block.content.overlay !== undefined ? ({ "--cf-wash": block.content.overlay } as CSSProperties) : undefined} />
          <div className="cf-imghero__content">
            <Txt format as="h2" className="cf-imghero__title" value={heading} field={["content", "heading"]} placeholder="Headline" />
            {(body || editing) && <Rich html={body ?? ""} className="cf-imghero__body" field={["content", "body"]} placeholder="Supporting text" />}
          </div>
          {image.credit && <span className="cf-credit">{image.credit}</span>}
        </div>
      </Frame>
    );
  }

  if (v === "image-text") {
    return (
      <Frame block={block} width="wide">
        <div className="cf-imgtext" data-side={imageSide} data-size={block.content.imageSize}>
          <figure className="cf-imgtext__media" data-shape={block.content.shape}>
            <Zoomable block={block}>
              <Img media={image} />
            </Zoomable>
          </figure>
          <div className="cf-imgtext__text">
            <BlockHeading field={["content", "heading"]} placeholder="Heading">
              {heading}
            </BlockHeading>
            {(body || editing) && <Rich html={body ?? ""} className="cf-prose" field={["content", "body"]} placeholder="Write something…" />}
          </div>
        </div>
      </Frame>
    );
  }

  const full = v === "full" || v === "banner";
  const actual = v === "centered" && block.content.actualSize;
  return (
    <Frame block={block} width={full ? "full" : "text"} bleed={full}>
      <figure className="cf-figure">
        <div className="cf-figure__frame" data-shape={v === "banner" ? undefined : block.content.shape} data-actual={actual ? (image.width ? "sized" : "file") : undefined} style={actual && image.width ? { maxWidth: image.width } : undefined}>
          <Zoomable block={block}>
            <Img media={image} />
          </Zoomable>
        </div>
        {(caption || image.credit || editing) && (
          <figcaption className="cf-figure__caption">
            <Txt format value={caption} field={["content", "caption"]} placeholder="Caption (optional)" />
            {image.credit && <span className="cf-credit-inline">{image.credit}</span>}
          </figcaption>
        )}
      </figure>
    </Frame>
  );
}

function Stat({ item, card, index }: { item: BlockOf<"stats">["content"]["items"][number]; card: boolean; index: number }) {
  const { ref, text } = useCountUp(item.value, item.decimals);
  return (
    <RevealItem className="cf-stat" data-surface={card ? "raised" : undefined}>
      {item.icon && (
        <span className="cf-stat__icon" aria-hidden>
          <Suspense fallback={null}>
            <LazyIcon name={item.icon} />
          </Suspense>
        </span>
      )}
      <p className="cf-stat__value">
        <span className="cf-sr">
          <Said text={item.prefix} />
          {item.value.toLocaleString(undefined, { minimumFractionDigits: item.decimals, maximumFractionDigits: item.decimals })}
          <Said text={item.suffix} />
        </span>
        <span aria-hidden>
          <Said text={item.prefix} />
          <span ref={ref as React.RefObject<HTMLSpanElement>}>{text}</span>
          <Said text={item.suffix} />
        </span>
      </p>
      <Txt format as="p" className="cf-stat__label" value={item.label} field={["content", "items", index, "label"]} />
    </RevealItem>
  );
}

export function StatsBlock({ block }: BlockProps<BlockOf<"stats">>) {
  const { heading, items, source } = block.content;
  return (
    <Frame block={block} itemCount={items.length}>
      <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
      <div className="cf-stats__grid" style={{ "--cf-cols": items.length } as React.CSSProperties}>
        {items.map((it, i) => (
          <Stat key={it.id} item={it} index={i} card={block.variant === "cards"} />
        ))}
      </div>
      {source && <p className="cf-stats__source">{source}</p>}
    </Frame>
  );
}
