import "@carmia/schema/labels/blocks";
import type { BlockOf } from "@carmia/schema";
import { Code2 } from "lucide-react";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { CodeFrameContext, Frame, Txt, useEditing, useRuntime, useT, type BlockProps } from "./core.tsx";

/* ------------------------------------------------------------- code block */

/**
 * Author-written HTML/CSS/JS in a sandboxed frame: scripts run in an opaque
 * origin (no access to the course, cookies or storage). The activity signals
 * completion with postMessage({ type: "complete" }), as in Rise, and may ask
 * for a height with postMessage({ type: "resize", height }).
 */
export function CodeBlockBlock({ block }: BlockProps<BlockOf<"code-block">>) {
  const t = useT();
  const { title, html, css, js, height } = block.content;
  const editing = useEditing();
  const { markComplete } = useRuntime();
  const host = useContext(CodeFrameContext);
  const frame = useRef<HTMLIFrameElement>(null);
  const [h, setH] = useState(height);
  const doc = useMemo(
    () =>
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css.replace(/<\/style/gi, "<\\/style")}</style></head><body>${html}<script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`,
    [html, css, js],
  );
  useEffect(() => setH(height), [height]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const d = e.data as { type?: string; height?: number };
      if (host && d?.type === "code-frame") frame.current?.contentWindow?.postMessage({ codeFrame: doc }, "*");
      if (d?.type === "complete") markComplete(block.id);
      if (d?.type === "resize" && typeof d.height === "number") setH(Math.min(2000, Math.max(80, Math.round(d.height))));
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [block.id, markComplete, host, doc]);
  return (
    <Frame block={block}>
      <div className="cf-codeblock" data-editing={editing || undefined}>
        <iframe key={host ? doc : undefined} ref={frame} title={title || t("interactiveActivity")} {...(host ? { src: host } : { srcDoc: doc })} sandbox="allow-scripts allow-forms allow-popups allow-modals" style={{ height: h }} loading="lazy" />
        {editing && (
          <p className="cf-codeblock__note">
            <Code2 size="1em" aria-hidden /> Edit the HTML, CSS and JavaScript in the block settings. It runs live in the preview and for learners.
          </p>
        )}
      </div>
    </Frame>
  );
}

/* -------------------------------------------------------------------- math */

export function MathBlock({ block }: BlockProps<BlockOf<"math">>) {
  const { latex, caption } = block.content;
  const editing = useEditing();
  const [out, setOut] = useState<{ html: string; error?: string } | null>(null);
  useEffect(() => {
    let live = true;
    // MathML: browsers render and screen readers read it natively, so no math fonts ship with the course.
    void import("katex").then(({ default: katex }) => {
      if (!live) return;
      try {
        setOut({ html: katex.renderToString(latex || "\\;", { output: "mathml", displayMode: true, throwOnError: true, trust: false }) });
      } catch (e) {
        setOut({ html: "", error: e instanceof Error ? e.message.replace(/^KaTeX parse error: /, "") : "Invalid LaTeX" });
      }
    });
    return () => {
      live = false;
    };
  }, [latex]);
  return (
    <Frame block={block}>
      <figure className="cf-math__figure">
        {out?.error ? (
          <p className="cf-math__error">{editing ? `LaTeX error: ${out.error}` : latex}</p>
        ) : out ? (
          <div className="cf-math__formula" dangerouslySetInnerHTML={{ __html: out.html }} />
        ) : (
          <code className="cf-math__source">{latex}</code>
        )}
        {(caption || editing) && <Txt format as="figcaption" className="cf-figure__caption" value={caption} field={["content", "caption"]} placeholder="Caption (optional)" />}
      </figure>
    </Frame>
  );
}
