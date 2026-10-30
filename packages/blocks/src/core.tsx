import type { Block, BlockStyle, ColumnWidth } from "@courseforge/schema";
import { BLOCK_CATALOG } from "@courseforge/schema/catalog";
import { Reveal, type EntranceName, type StaggerName } from "@courseforge/motion";
import { createContext, useCallback, useContext, useMemo, useState, type CSSProperties, type ReactNode } from "react";

/* ------------------------------------------------------------------ runtime */

interface LessonRuntime {
  courseId: string;
  completed: ReadonlySet<string>;
  markComplete: (blockId: string) => void;
}

const RuntimeCtx = createContext<LessonRuntime>({ courseId: "preview", completed: new Set(), markComplete: () => {} });
export const useRuntime = () => useContext(RuntimeCtx);

export function RuntimeProvider({ courseId, children }: { courseId: string; children: ReactNode }) {
  const [completed, setCompleted] = useState<Set<string>>(() => new Set());
  const markComplete = useCallback((id: string) => {
    setCompleted((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);
  const value = useMemo(() => ({ courseId, completed, markComplete }), [courseId, completed, markComplete]);
  return <RuntimeCtx.Provider value={value}>{children}</RuntimeCtx.Provider>;
}

/* ---------------------------------------------------------------- rich text */

const ALLOWED: Record<string, string[]> = {
  P: [], BR: [], STRONG: [], B: [], EM: [], I: [], U: [], S: [], CODE: [], MARK: [], SUB: [], SUP: [],
  UL: [], OL: [], LI: [], A: ["href"],
};

/** Allow-list sanitiser for the RichText subset (see schema/primitives.ts). */
export function sanitize(html: string): string {
  if (typeof DOMParser === "undefined") return html.replace(/<[^>]*>/g, "");
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      walk(child);
      const allowed = ALLOWED[child.tagName];
      if (!allowed) {
        child.replaceWith(...Array.from(child.childNodes));
        continue;
      }
      for (const attr of Array.from(child.attributes)) if (!allowed.includes(attr.name)) child.removeAttribute(attr.name);
      if (child.tagName === "A") {
        const href = child.getAttribute("href") ?? "";
        if (!/^(https?:|mailto:|#)/i.test(href)) child.removeAttribute("href");
        else if (/^https?:/i.test(href)) {
          child.setAttribute("target", "_blank");
          child.setAttribute("rel", "noopener noreferrer");
        }
      }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

export function Rich({ html, as: As = "div", className }: { html: string; as?: "div" | "span" | "p"; className?: string }) {
  const clean = useMemo(() => sanitize(html), [html]);
  return <As className={className} dangerouslySetInnerHTML={{ __html: clean }} />;
}

/* -------------------------------------------------------------------- frame */

export interface BlockProps<B extends Block = Block> {
  block: B;
}

const ENTRANCE_DEFAULT: Partial<Record<Block["type"], EntranceName>> = {
  image: "reveal",
  statement: "blur",
  stats: "fade",
};

/**
 * Every block renders inside a Frame: the full-width band (surface + padding)
 * and the centred column. The entrance animation is applied here so block
 * components never deal with scroll triggers themselves.
 */
export function Frame({
  block,
  children,
  width,
  surface,
  className,
  bleed = false,
  itemCount,
}: {
  block: Block;
  children: ReactNode;
  width?: ColumnWidth;
  surface?: BlockStyle["surface"];
  className?: string;
  /** Content ignores the column and gutters (full-bleed media). */
  bleed?: boolean;
  itemCount?: number;
}) {
  const s = block.style;
  const meta = BLOCK_CATALOG[block.type];
  const w = s.width ?? width ?? meta.defaultWidth;
  const surf = surface ?? s.surface;
  const entrance: EntranceName = s.entrance === "auto" ? (ENTRANCE_DEFAULT[block.type] ?? "rise") : s.entrance;
  // Coloured bands get more room by default so they read as deliberate sections.
  const band = surf !== "page";
  const pad = (v: BlockStyle["paddingTop"]) => (v === "none" ? "0px" : `var(--cf-pad-${band && v === "M" ? "L" : v})`);
  const style = { "--cf-pt": pad(s.paddingTop), "--cf-pb": pad(s.paddingBottom) } as CSSProperties;
  return (
    <section
      className={`cf-block cf-${block.type} ${className ?? ""}`}
      data-cf-block={block.type}
      data-variant={block.variant}
      data-surface={surf}
      data-width={w}
      data-bleed={bleed || undefined}
      id={`block-${block.id}`}
      style={style}
    >
      {s.backgroundImage && (
        <div className="cf-block__bg" aria-hidden>
          <img src={s.backgroundImage.src} alt="" style={{ objectPosition: `${s.backgroundImage.focal.x * 100}% ${s.backgroundImage.focal.y * 100}%` }} />
        </div>
      )}
      <Reveal
        className="cf-block__inner"
        entrance={entrance}
        stagger={s.stagger as StaggerName}
        staggerDefault={meta.hasItems ? "sequence" : "none"}
        count={itemCount}
      >
        {children}
      </Reveal>
    </section>
  );
}

export function BlockHeading({ children, level = 2 }: { children?: ReactNode; level?: 2 | 3 }) {
  if (!children) return null;
  const H = `h${level}` as const;
  return <H className={`cf-heading cf-h${level}`}>{children}</H>;
}
