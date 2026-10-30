import type { BlockOf } from "@courseforge/schema";
import { RevealItem, motion } from "@courseforge/motion";
import { Check, CircleCheck, Info, Lightbulb, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { BlockHeading, Frame, Rich, Txt, useEditing, useRuntime, type BlockProps } from "./core.tsx";

export function TextBlock({ block }: BlockProps<BlockOf<"text">>) {
  const { heading, body, columns } = block.content;
  const editing = useEditing();
  const v = block.variant;
  if (v === "columns") {
    const cols = columns?.length ? columns : [body];
    return (
      <Frame block={block} width="wide">
        <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
        <div className="cf-columns" style={{ "--cf-cols": cols.length } as React.CSSProperties}>
          {cols.map((c, i) => (
            <Rich key={i} html={c} className="cf-prose" field={columns?.length ? ["content", "columns", i] : ["content", "body"]} />
          ))}
        </div>
      </Frame>
    );
  }
  return (
    <Frame block={block}>
      {v !== "paragraph" && (
        <BlockHeading field={["content", "heading"]} placeholder="Heading">
          {heading}
        </BlockHeading>
      )}
      {v !== "heading" && (body || editing) && <Rich html={body} className="cf-prose" field={["content", "body"]} placeholder="Write something…" />}
    </Frame>
  );
}

export function StatementBlock({ block }: BlockProps<BlockOf<"statement">>) {
  const { text, attribution } = block.content;
  const band = block.variant === "band";
  return (
    <Frame
      block={block}
      surface={band && block.style.surface === "page" ? "brand" : undefined}
      // Left-aligned variants share the reading column's edge; centred ones sit narrower.
      width={block.variant === "bold" || block.variant === "marker" ? "text" : band ? "text" : "narrow"}
    >
      <figure className="cf-statement__body">
        <Rich html={text} className="cf-statement__text" field={["content", "text"]} />
        <Txt as="figcaption" className="cf-statement__by" value={attribution} field={attribution ? ["content", "attribution"] : undefined} />
      </figure>
    </Frame>
  );
}

const NOTE_ICON = { info: Info, tip: Lightbulb, warning: TriangleAlert, success: CircleCheck } as const;

export function NoteBlock({ block }: BlockProps<BlockOf<"note">>) {
  const Icon = NOTE_ICON[block.variant];
  return (
    <Frame block={block}>
      <aside className="cf-note__box" role="note">
        <span className="cf-note__icon" aria-hidden>
          <Icon size="1.25em" strokeWidth={1.9} />
        </span>
        <div>
          <Txt as="p" className="cf-note__title" value={block.content.title} field={["content", "title"]} placeholder="Title (optional)" />
          <Rich html={block.content.body} className="cf-prose" field={["content", "body"]} />
        </div>
      </aside>
    </Frame>
  );
}

export function QuoteBlock({ block }: BlockProps<BlockOf<"quote">>) {
  const { text, name, role, avatar, image } = block.content;
  const onImage = block.variant === "on-image";
  const editing = useEditing();
  return (
    <Frame block={block} width={onImage ? "full" : undefined} bleed={onImage}>
      {onImage && image && (
        <div className="cf-quote__media" aria-hidden>
          <img src={image.src} alt="" style={{ objectPosition: `${image.focal.x * 100}% ${image.focal.y * 100}%` }} />
        </div>
      )}
      <figure className="cf-quote__figure" data-surface={block.variant === "card" ? "raised" : undefined}>
        <span className="cf-quote__mark" aria-hidden>
          “
        </span>
        <blockquote className="cf-quote__text">
          <Rich html={text} field={["content", "text"]} />
        </blockquote>
        {(name || role || editing) && (
          <figcaption className="cf-quote__by">
            {avatar && <img className="cf-quote__avatar" src={avatar.src} alt="" />}
            <span>
              <Txt className="cf-quote__name" value={name} field={["content", "name"]} placeholder="Name" />
              <Txt className="cf-quote__role" value={role} field={["content", "role"]} placeholder="Role" />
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
  const { heading, items } = block.content;
  const { courseId } = useRuntime();
  const { checked, toggle } = useChecklist(courseId, block.id);
  const editing = useEditing();
  const v = block.variant;
  const Tag = v === "numbered" ? "ol" : "ul";
  return (
    <Frame block={block} width={v === "cards" ? "wide" : undefined} itemCount={items.length}>
      <BlockHeading field={["content", "heading"]}>{heading}</BlockHeading>
      <Tag className="cf-list__items" role="list">
        {items.map((it, i) => (
          <RevealItem as="li" key={it.id} className="cf-list__item" data-surface={v === "cards" ? "raised" : undefined}>
            {v === "checklist" && editing ? (
              <div className="cf-check">
                <span className="cf-check__box" aria-hidden />
                <Rich html={it.text} as="span" className="cf-check__label" field={["content", "items", i, "text"]} />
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
                <Rich html={it.text} className="cf-list__text" field={["content", "items", i, "text"]} />
              </>
            )}
          </RevealItem>
        ))}
      </Tag>
      {v === "checklist" && (
        <p className="cf-list__progress" aria-live="polite">
          <Check size="1em" aria-hidden /> {checked.size} of {items.length} done
        </p>
      )}
    </Frame>
  );
}

export function DividerBlock({ block }: BlockProps<BlockOf<"divider">>) {
  const v = block.variant;
  return (
    <Frame block={block}>
      {v === "numbered" ? (
        <div className="cf-divider__numbered" role="separator">
          <span>{block.content.number ?? 1}</span>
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
    </Frame>
  );
}
