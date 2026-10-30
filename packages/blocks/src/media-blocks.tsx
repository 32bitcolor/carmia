import type { BlockOf, Media } from "@courseforge/schema";
import { RevealItem, motion, useCountUp, useMotionTokens } from "@courseforge/motion";
import { useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { BlockHeading, Frame, Rich, type BlockProps } from "./core.tsx";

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

export function ImageBlock({ block }: BlockProps<BlockOf<"image">>) {
  const { image, caption, heading, body, imageSide } = block.content;
  const v = block.variant;

  if (v === "hero" || v === "text-on-image") {
    return (
      <Frame block={block} width="full" bleed>
        <div className="cf-hero">
          <Parallax media={image} strength={v === "hero" ? 0.14 : 0.08} />
          <div className="cf-hero__scrim" aria-hidden />
          <div className="cf-hero__content">
            {heading && <h2 className="cf-hero__title">{heading}</h2>}
            {body && <Rich html={body} className="cf-hero__body" />}
          </div>
          {image.credit && <span className="cf-credit">{image.credit}</span>}
        </div>
      </Frame>
    );
  }

  if (v === "image-text") {
    return (
      <Frame block={block} width="wide">
        <div className="cf-imgtext" data-side={imageSide}>
          <figure className="cf-imgtext__media">
            <Img media={image} />
          </figure>
          <div className="cf-imgtext__text">
            <BlockHeading>{heading}</BlockHeading>
            {body && <Rich html={body} className="cf-prose" />}
          </div>
        </div>
      </Frame>
    );
  }

  const full = v === "full";
  return (
    <Frame block={block} width={full ? "full" : "text"} bleed={full}>
      <figure className="cf-figure">
        <div className="cf-figure__frame">
          <Img media={image} />
        </div>
        {(caption || image.credit) && (
          <figcaption className="cf-figure__caption">
            {caption}
            {image.credit && <span className="cf-credit-inline">{image.credit}</span>}
          </figcaption>
        )}
      </figure>
    </Frame>
  );
}

function Stat({ item, card }: { item: BlockOf<"stats">["content"]["items"][number]; card: boolean }) {
  const { ref, text } = useCountUp(item.value, item.decimals);
  return (
    <RevealItem className="cf-stat" data-surface={card ? "raised" : undefined}>
      <p className="cf-stat__value">
        <span className="cf-sr">{`${item.prefix}${item.value.toLocaleString(undefined, { minimumFractionDigits: item.decimals, maximumFractionDigits: item.decimals })}${item.suffix}`}</span>
        <span aria-hidden>
          {item.prefix}
          <span ref={ref as React.RefObject<HTMLSpanElement>}>{text}</span>
          {item.suffix}
        </span>
      </p>
      <p className="cf-stat__label">{item.label}</p>
    </RevealItem>
  );
}

export function StatsBlock({ block }: BlockProps<BlockOf<"stats">>) {
  const { heading, items, source } = block.content;
  return (
    <Frame block={block} itemCount={items.length}>
      <BlockHeading>{heading}</BlockHeading>
      <div className="cf-stats" style={{ "--cf-cols": items.length } as React.CSSProperties}>
        {items.map((it) => (
          <Stat key={it.id} item={it} card={block.variant === "cards"} />
        ))}
      </div>
      {source && <p className="cf-stats__source">{source}</p>}
    </Frame>
  );
}
