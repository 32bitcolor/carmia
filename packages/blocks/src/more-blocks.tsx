import { plainWords } from "@carmia/schema/text-style";
import "@carmia/schema/labels/blocks";
import type { BlockOf } from "@carmia/schema";
import { AnimatePresence, RevealItem, motion, useMotionTokens } from "@carmia/motion";
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Expand, FileText, Mail, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BlockHeading, buttonLook, Frame, Rich, Txt, useEditing, useRuntime, useT, type BlockProps, Words } from "./core.tsx";
import { ImageLink, Img } from "./media-blocks.tsx";
import { useFinish, useNoSkip, useResumePosition } from "./media-guard.ts";

/* ---------------------------------------------------------------- gallery */

type GalleryItem = BlockOf<"gallery">["content"]["items"][number];

/** Full-screen image viewer: ← → to move, Esc to close, focus kept inside. */
export function Lightbox({ items, index, onIndex, onClose }: { items: GalleryItem[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const t = useT();
  const { tokens, reduced } = useMotionTokens();
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<Element | null>(null);
  const item = items[index]!;
  useEffect(() => {
    returnTo.current = document.activeElement;
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      (returnTo.current as HTMLElement | null)?.focus?.();
    };
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowRight") onIndex((index + 1) % items.length);
    else if (e.key === "ArrowLeft") onIndex((index - 1 + items.length) % items.length);
    else if (e.key === "Tab") {
      // Keep focus inside the dialog.
      const f = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("button")];
      if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) (e.preventDefault(), f.at(-1)!.focus());
      else if (!e.shiftKey && i === f.length - 1) (e.preventDefault(), f[0]!.focus());
    }
  };
  return createPortal(
    <motion.div
      className="cf-theme cf-lightbox"
      data-surface="inverse"
      role="dialog"
      aria-modal="true"
      aria-label={t("imageOf", { n: index + 1, total: items.length })}
      onKeyDown={onKey}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0.1 : tokens.durationBase * 0.6 }}
    >
      <button ref={closeRef} className="cf-lightbox__close" onClick={onClose} aria-label={t("close")}>
        <X size="1.3em" />
      </button>
      {items.length > 1 && (
        <>
          <button className="cf-lightbox__nav" data-dir="prev" onClick={() => onIndex((index - 1 + items.length) % items.length)} aria-label={t("previousImage")}>
            <ChevronLeft size="1.5em" />
          </button>
          <button className="cf-lightbox__nav" data-dir="next" onClick={() => onIndex((index + 1) % items.length)} aria-label={t("nextImage")}>
            <ChevronRight size="1.5em" />
          </button>
        </>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <motion.figure
          key={item.id}
          className="cf-lightbox__figure"
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.1 : tokens.durationBase * 0.6, ease: tokens.ease }}
        >
          <img src={item.image.src} alt={item.image.decorative ? "" : item.image.alt} />
          {(item.caption || item.image.credit) && (
            <figcaption>
              <Words text={item.caption} />
              {item.image.credit && <span className="cf-lightbox__credit">{item.image.credit}</span>}
            </figcaption>
          )}
        </motion.figure>
      </AnimatePresence>
    </motion.div>,
    document.body,
  );
}

function GalleryTile({ item, index, onOpen, lightbox }: { item: GalleryItem; index: number; onOpen: (i: number) => void; lightbox: boolean }) {
  const t = useT();
  const editing = useEditing();
  const img = <Img media={item.image} className="cf-gallery__img" />;
  return (
    <figure className="cf-gallery__tile">
      {item.link && !editing ? (
        <div className="cf-gallery__open">
          <ImageLink link={item.link} name={item.image.alt || plainWords(item.caption) || t("openLink")}>{img}</ImageLink>
        </div>
      ) : lightbox && !editing ? (
        <button className="cf-gallery__open" onClick={() => onOpen(index)} aria-label={t("enlarge", { name: item.image.alt || plainWords(item.caption) || t("imageNumber", { n: index + 1 }) })}>
          {img}
          <span className="cf-gallery__expand" aria-hidden>
            <Expand size="1em" />
          </span>
        </button>
      ) : (
        <div className="cf-gallery__open">{img}</div>
      )}
      {(item.caption || editing) && <Txt format as="figcaption" className="cf-gallery__caption" value={item.caption} field={["content", "items", index, "caption"]} placeholder="Caption" />}
    </figure>
  );
}

export function GalleryBlock({ block }: BlockProps<BlockOf<"gallery">>) {
  const t = useT();
  const { heading, items, lightbox } = block.content;
  const [open, setOpen] = useState<number | null>(null);
  const [slide, setSlide] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const { reduced } = useMotionTokens();
  const uid = useId();
  const carousel = block.variant === "carousel";

  // Keep the dots in sync with manual (touch/trackpad) scrolling.
  useEffect(() => {
    const el = track.current;
    if (!el || !carousel) return;
    const onScroll = () => setSlide(Math.round(el.scrollLeft / el.clientWidth));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [carousel]);
  const go = useCallback(
    (i: number) => {
      const el = track.current;
      const n = Math.max(0, Math.min(items.length - 1, i));
      el?.scrollTo({ left: n * el.clientWidth, behavior: reduced ? "auto" : "smooth" });
      setSlide(n);
    },
    [items.length, reduced],
  );

  return (
    <Frame block={block} width={carousel ? "text" : undefined} itemCount={carousel ? undefined : items.length}>
      <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
      {carousel ? (
        <div className="cf-carousel" role="region" aria-roledescription="carousel" aria-label={plainWords(heading) || t("imageGallery")}>
          <div
            ref={track}
            className="cf-carousel__track"
            tabIndex={0}
            aria-live="polite"
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") (e.preventDefault(), go(slide + 1));
              if (e.key === "ArrowLeft") (e.preventDefault(), go(slide - 1));
            }}
          >
            {items.map((it, i) => (
              <div key={it.id} className="cf-carousel__slide" role="group" aria-roledescription="slide" aria-label={t("of", { n: i + 1, total: items.length })} inert={i !== slide} id={`${uid}-s${i}`}>
                <GalleryTile item={it} index={i} onOpen={setOpen} lightbox={lightbox} />
              </div>
            ))}
          </div>
          {items.length > 1 && (
            <div className="cf-carousel__controls">
              <button className="cf-iconbtn" onClick={() => go(slide - 1)} disabled={slide === 0} aria-label={t("previousImage")}>
                <ChevronLeft size="1.2em" />
              </button>
              <div className="cf-carousel__dots">
                {items.map((it, i) => (
                  <button key={it.id} className="cf-carousel__dot" aria-label={t("goToImage", { n: i + 1 })} aria-current={i === slide || undefined} aria-controls={`${uid}-s${i}`} onClick={() => go(i)} />
                ))}
              </div>
              <button className="cf-iconbtn" onClick={() => go(slide + 1)} disabled={slide === items.length - 1} aria-label={t("nextImage")}>
                <ChevronRight size="1.2em" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="cf-gallery__grid" style={{ "--cf-cols": Number(block.variant.split("-")[1]) } as React.CSSProperties} role="list">
          {items.map((it, i) => (
            <RevealItem key={it.id} role="listitem">
              <GalleryTile item={it} index={i} onOpen={setOpen} lightbox={lightbox} />
            </RevealItem>
          ))}
        </div>
      )}
      <AnimatePresence>{open !== null && <Lightbox items={items} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}</AnimatePresence>
    </Frame>
  );
}

/* ----------------------------------------------------------------- button */

export function ButtonBlock({ block }: BlockProps<BlockOf<"button">>) {
  const t = useT();
  const { heading, body, items, align, color, shape, radius, fullWidth, width, spacing } = block.content;
  const { goToLesson } = useRuntime();
  const editing = useEditing();
  const stack = block.variant === "stack";
  const row = (list: typeof items, offset = 0) => (
    <div className="cf-buttons" data-align={align} data-accent={color?.toLowerCase()} data-shape={shape && shape !== "theme" ? shape : undefined} data-full={fullWidth || undefined} style={buttonLook({ radius, width, spacing })}>
      {list.map((b, k) => {
        const i = k + offset;
        const cls = `cf-btn ${b.emphasis === "secondary" ? "cf-btn--ghost" : ""} cf-btn--cta`;
        const label = <Txt value={b.label} field={["content", "items", i, "label"]} />;
        const a = b.action;
        if (editing) return <span key={b.id} className={cls}>{label}</span>;
        if (a.kind === "lesson")
          return (
            <button key={b.id} className={cls} onClick={() => a.lessonId && goToLesson?.(a.lessonId)} disabled={!a.lessonId || !goToLesson}>
              {label} <ArrowRight size="1em" aria-hidden className="cf-btn__arrow" />
            </button>
          );
        const href = a.kind === "email" ? (a.email ? `mailto:${a.email}` : undefined) : a.url && /^https?:\/\//i.test(a.url) ? a.url : undefined;
        return (
          <a key={b.id} className={cls} href={href} target={a.kind === "url" ? "_blank" : undefined} rel={a.kind === "url" ? "noopener noreferrer" : undefined} aria-disabled={!href || undefined}>
            {label}
            {a.kind === "email" ? <Mail size="1em" aria-hidden /> : <ArrowUpRight size="1em" aria-hidden className="cf-btn__arrow" />}
            {a.kind === "url" && <span className="cf-sr"> {t("opensInNewTab")}</span>}
          </a>
        );
      })}
    </div>
  );
  const buttons = row(items);
  if (block.variant === "list")
    // Like Rise's button stack: each button on its own row, with its own title and description.
    return (
      <Frame block={block}>
        <div className="cf-buttonlist" style={spacing !== undefined ? { gap: spacing } : undefined}>
          {items.map((b, i) => (
            <div key={b.id} className="cf-buttonrow">
              <div className="cf-buttonrow__text">
                <Txt format as="p" className="cf-buttonrow__title" value={b.heading} field={["content", "items", i, "heading"]} placeholder="Title (optional)" />
                {(b.body || editing) && <Rich html={b.body ?? ""} className="cf-prose cf-buttonrow__body" field={["content", "items", i, "body"]} placeholder="Describe what's behind the button (optional)" />}
              </div>
              {row([b], i)}
            </div>
          ))}
        </div>
      </Frame>
    );
  return (
    <Frame block={block}>
      {stack ? (
        <div className="cf-cta" data-surface="raised">
          <BlockHeading field={["content", "heading"]} placeholder="Heading">
            {heading}
          </BlockHeading>
          {(body || editing) && <Rich html={body ?? ""} className="cf-prose cf-cta__body" field={["content", "body"]} placeholder="Describe what's behind the button" />}
          {buttons}
        </div>
      ) : heading || body || editing ? (
        // Like Rise's Button block: what the link is about, with the button beside it (stacked on narrow screens).
        <div className="cf-buttonrow">
          <div className="cf-buttonrow__text">
            <BlockHeading level={3} field={["content", "heading"]} placeholder="Heading (optional)">
              {heading}
            </BlockHeading>
            {(body || editing) && <Rich html={body ?? ""} className="cf-prose cf-buttonrow__body" field={["content", "body"]} placeholder="Describe what's behind the button (optional)" />}
          </div>
          {buttons}
        </div>
      ) : (
        buttons
      )}
    </Frame>
  );
}

/* ------------------------------------------------------------------ video */

/** Only YouTube and Vimeo are embedded, via their privacy-enhanced players. */
function embedUrl(src: string): string | null {
  try {
    const u = new URL(src);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    if (host === "youtu.be") return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}?rel=0`;
    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      const id = u.searchParams.get("v") ?? u.pathname.match(/\/(embed|shorts|live)\/([^/?]+)/)?.[2];
      return id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null;
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const id = u.pathname.match(/(\d{6,})/)?.[1];
      return id ? `https://player.vimeo.com/video/${id}?dnt=1` : null;
    }
  } catch {
    /* not a URL */
  }
  return null;
}

/** A question's video (Rise's question media), loaded only for questions that have one. */
export function QuestionVideo({ video }: { video: { source: "file" | "embed"; src: string; title: string; captions: { id: string; src: string; label: string; lang: string }[]; transcript?: string } }) {
  const t = useT();
  const { presentation } = useRuntime();
  const editing = useEditing();
  const embed = video.source === "embed" ? embedUrl(video.src) : null;
  const label = video.title || t("video");
  if (!(video.source === "file" ? video.src : embed)) return null;
  return (
    <figure className="cf-video__figure cf-kc__video">
      <div className="cf-video__frame">
        {video.source === "file" ? (
          <video controls controlsList={presentation.videoSpeed ? undefined : "noplaybackrate"} preload="metadata" playsInline aria-label={label}>
            <source src={video.src} />
            {video.captions.filter((c) => c.src).map((c, i) => (
              <track key={c.id} kind="captions" src={c.src} srcLang={c.lang} label={c.label} default={i === 0} />
            ))}
          </video>
        ) : editing ? (
          // In the editor a live iframe would swallow clicks; show a still placeholder instead.
          <div className="cf-video__placeholder">
            <span>▶</span> {label}
          </div>
        ) : (
          <iframe src={embed!} title={label} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        )}
      </div>
      {video.transcript && (
        <details className="cf-transcript">
          <summary>
            <FileText size="1em" aria-hidden /> {t("transcript")}
          </summary>
          <Rich html={video.transcript} className="cf-prose" />
        </details>
      )}
    </figure>
  );
}

export function VideoBlock({ block }: BlockProps<BlockOf<"video">>) {
  const t = useT();
  const { source, src, title, poster, captions, caption, transcript, preventSkip } = block.content;
  const editing = useEditing();
  const embed = source === "embed" ? embedUrl(src) : null;
  const label = title || plainWords(caption) || t("video");
  const { presentation, markComplete } = useRuntime();
  const videoEl = useRef<HTMLVideoElement>(null);
  const file = source === "file" && !!src;
  useNoSkip(videoEl, preventSkip && !editing && file);
  useResumePosition(videoEl, block.id, !editing && file);
  useFinish(videoEl, () => markComplete(block.id), !editing && file);
  return (
    <Frame block={block} width={block.variant === "wide" ? "wide" : undefined}>
      <figure className="cf-video__figure">
        <div className="cf-video__frame">
          {source === "file" && src ? (
            <video ref={videoEl} controls controlsList={presentation.videoSpeed ? undefined : "noplaybackrate"} preload="metadata" playsInline poster={poster?.src} aria-label={label}>
              <source src={src} />
              {captions.filter((c) => c.src).map((c, i) => (
                <track key={c.id} kind="captions" src={c.src} srcLang={c.lang} label={c.label} default={i === 0} />
              ))}
            </video>
          ) : embed ? (
            editing ? (
              // In the editor a live iframe would swallow clicks; show a still placeholder instead.
              <div className="cf-video__placeholder">
                <span>▶</span> {label}
              </div>
            ) : (
              <iframe src={embed} title={label} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
            )
          ) : (
            <div className="cf-video__placeholder">
              <span>▶</span> {editing ? "Add a YouTube/Vimeo link or upload a video in the block settings" : t("videoUnavailable")}
            </div>
          )}
        </div>
        {(caption || editing) && <Txt format as="figcaption" className="cf-figure__caption" value={caption} field={["content", "caption"]} placeholder="Caption (optional)" />}
        {transcript && (
          <details className="cf-transcript">
            <summary>
              <FileText size="1em" aria-hidden /> {t("transcript")}
            </summary>
            <Rich html={transcript} className="cf-prose" field={["content", "transcript"]} />
          </details>
        )}
      </figure>
    </Frame>
  );
}
