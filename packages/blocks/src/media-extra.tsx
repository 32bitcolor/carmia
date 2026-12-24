import "@carmia/schema/labels/blocks";
import type { BlockOf } from "@carmia/schema";
import { motion, useMotionTokens } from "@carmia/motion";
import { Check, Copy, Download, FileArchive, FileSpreadsheet, FileText, FileType, Gauge, Globe, Pause, Play, Presentation } from "lucide-react";
import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { Frame, LessonIdContext, Rich, Txt, useEditing, useRuntime, useStarter, useT, type BlockProps } from "./core.tsx";
import { useFinish, useNoSkip } from "./media-guard.ts";
import { safeHref } from "./href.ts";
import { Transcript } from "./transcript.tsx";

/* ------------------------------------------------------------------ audio */

const clock = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

/** Decorative waveform bars, stable for a given file. */
function bars(seed: string, n = 56) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return Array.from({ length: n }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    const wave = 0.55 + 0.45 * Math.sin(i / 4.5);
    return 0.22 + 0.78 * wave * (((h >>> 0) % 1000) / 1000) ** 0.6;
  });
}

export function AudioBlock({ block }: BlockProps<BlockOf<"audio">>) {
  const t = useT();
  const { src, title, caption, transcript } = block.content;
  const editing = useEditing();
  const starter = useStarter(block);
  const { markComplete } = useRuntime();
  const audio = useRef<HTMLAudioElement>(null);
  const furthest = useRef(0);
  useNoSkip(audio, block.content.preventSkip && !editing);
  useFinish(audio, () => markComplete(block.id), !editing && !!src);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [speed, setSpeed] = useState(1);
  const shape = useMemo(() => bars(src || block.id), [src, block.id]);
  const progress = dur ? time / dur : 0;
  const label = title || t("audio");

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play();
    else a.pause();
  };
  return (
    <Frame block={block}>
      <figure className="cf-audio__card" data-surface={block.variant === "compact" ? undefined : "raised"} data-variant={block.variant}>
        {src ? (
          <>
            <audio
              ref={audio}
              src={src}
              preload="metadata"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onTimeUpdate={(e) => {
                setTime(e.currentTarget.currentTime);
                furthest.current = Math.max(furthest.current, e.currentTarget.currentTime);
              }}
              onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
            />
            <div className="cf-audio__row">
              <button className="cf-audio__play" onClick={toggle} aria-label={playing ? t("pause", { name: label }) : t("play", { name: label })}>
                {playing ? <Pause size="1.2em" fill="currentColor" /> : <Play size="1.2em" fill="currentColor" />}
              </button>
              <div className="cf-audio__main">
                {block.variant !== "compact" && <Txt as="p" className="cf-audio__title" value={title} field={["content", "title"]} placeholder="Title" />}
                <div className="cf-audio__wave" aria-hidden>
                  {shape.map((h, i) => (
                    <span key={i} style={{ height: `${h * 100}%` }} data-on={i / shape.length < progress || undefined} />
                  ))}
                </div>
                <input
                  type="range"
                  className="cf-audio__seek"
                  min={0}
                  max={dur || 0}
                  step={0.1}
                  value={time}
                  aria-label={t("seek", { name: label })}
                  aria-valuetext={t("timeOf", { time: clock(time), total: clock(dur) })}
                  onChange={(e) => audio.current && (audio.current.currentTime = block.content.preventSkip ? Math.min(Number(e.target.value), furthest.current) : Number(e.target.value))}
                />
              </div>
              <span className="cf-audio__time">
                {clock(time)} / {clock(dur)}
              </span>
              <button
                className="cf-audio__speed"
                aria-label={t("playbackSpeed", { n: speed })}
                onClick={() => {
                  const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
                  setSpeed(next);
                  if (audio.current) audio.current.playbackRate = next;
                }}
              >
                <Gauge size="0.95em" aria-hidden /> {speed}×
              </button>
            </div>
          </>
        ) : (
          starter ?? <p className="cf-audio__empty">{t("audioUnavailable")}</p>
        )}
        {(caption || editing) && <Txt format as="figcaption" className="cf-figure__caption" value={caption} field={["content", "caption"]} placeholder="Caption (optional)" />}
        <Transcript html={transcript} />
      </figure>
    </Frame>
  );
}

/* ------------------------------------------------------------------ embed */

export function EmbedBlock({ block }: BlockProps<BlockOf<"embed">>) {
  const t = useT();
  const { url, title, aspect, height, caption } = block.content;
  const editing = useEditing();
  const starter = useStarter(block);
  const safe = /^https:\/\//i.test(url) ? url : "";
  const label = title || t("embeddedContent");
  const style = aspect === "fixed" ? { height } : { aspectRatio: aspect.replace(":", " / ") };
  return (
    <Frame block={block} width={block.variant === "wide" ? "wide" : undefined}>
      <figure className="cf-embed__figure">
        <div className="cf-embed__frame" style={style} data-border={block.content.border === false ? "none" : undefined}>
          {safe && !editing ? (
            <iframe src={safe} title={label} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="fullscreen; clipboard-write" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation" />
          ) : (
            <div className="cf-embed__placeholder">
              {(!safe && starter) || (
                <>
                  <Globe size="1.6em" aria-hidden />
                  <span>{safe ? `${label} · ${new URL(safe).hostname}` : t("contentUnavailable")}</span>
                </>
              )}
            </div>
          )}
        </div>
        {safe && !editing && (
          <a className="cf-embed__open" href={safe} target="_blank" rel="noopener noreferrer">
            {t("openInNewTab")}
          </a>
        )}
        {(caption || editing) && <Txt format as="figcaption" className="cf-figure__caption" value={caption} field={["content", "caption"]} placeholder="Caption (optional)" />}
      </figure>
    </Frame>
  );
}

/* -------------------------------------------------------------- storyline */

/**
 * Uploaded Storyline output, run in a frame with no same-origin access: it is
 * someone else's JavaScript, so it can't touch the studio's cookies or APIs.
 * (The files are also served with a sandbox CSP.) The editor shows a card
 * instead of running it.
 */
/** What the Storyline bridge (injected into the package's pages by the studio) posts when the content reports a result. */
export const STORYLINE_MESSAGE = "cf-storyline-result";

/** A bridge message, checked field by field (it comes from someone else's JavaScript). */
function readStorylineMessage(data: unknown): { completed: boolean; success: "passed" | "failed" | "unknown"; score?: number } | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.type !== STORYLINE_MESSAGE || typeof d.completed !== "boolean") return null;
  const success = d.success === "passed" || d.success === "failed" ? d.success : "unknown";
  const score = typeof d.score === "number" && Number.isFinite(d.score) ? Math.min(100, Math.max(0, d.score)) : undefined;
  return { completed: d.completed, success, ...(score !== undefined && { score }) };
}

/** Is `source` this frame's window, or a frame nested inside it (older publishes are framesets)? */
function fromFrame(source: MessageEventSource | null, frame: Window | null | undefined) {
  let w = source as Window | null;
  for (let i = 0; w && frame && i < 6; i++) {
    if (w === frame) return true;
    if (w === w.parent) return false;
    w = w.parent;
  }
  return false;
}

export function StorylineBlock({ block }: BlockProps<BlockOf<"storyline">>) {
  const t = useT();
  const { package: pkg, title, aspect, height, caption } = block.content;
  const editing = useEditing();
  const starter = useStarter(block);
  const { track, markComplete } = useRuntime();
  const lessonId = useContext(LessonIdContext);
  const frame = useRef<HTMLIFrameElement>(null);
  // The content's own SCORM result (completion, pass/fail, score), relayed by the bridge.
  useEffect(() => {
    if (editing || !pkg.src) return;
    const onMessage = (e: MessageEvent) => {
      const r = fromFrame(e.source, frame.current?.contentWindow) ? readStorylineMessage(e.data) : null;
      if (!r) return;
      track({ type: "storyline", blockId: block.id, lessonId, ...r });
      if (r.completed || r.success === "passed") markComplete(block.id);
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, [editing, pkg.src, block.id, lessonId, track, markComplete]);
  const label = title || t("interactiveActivity");
  const style = aspect === "fixed" ? { height } : { aspectRatio: aspect.replace(":", " / ") };
  const address = safeHref(pkg.src);
  const ready = !!address;
  // Opened straight from disk (a web export on someone's computer) there is no origin worth protecting, and
  // browsers refuse to load file:// subresources into an opaque-origin frame. Over http(s) it stays isolated.
  const fromDisk = typeof location !== "undefined" && location.protocol === "file:";
  return (
    <Frame block={block} width={block.variant === "wide" ? "wide" : undefined}>
      <figure className="cf-embed__figure cf-storyline">
        <div className="cf-embed__frame" style={style}>
          {ready && !editing ? (
            <iframe ref={frame} src={address} title={label} loading="lazy" referrerPolicy="no-referrer" allow="fullscreen; autoplay" allowFullScreen sandbox={`allow-scripts allow-forms allow-popups allow-downloads allow-presentation${fromDisk ? " allow-same-origin" : ""}`} />
          ) : (
            <div className="cf-embed__placeholder">
              {(!ready && starter) || (
                <>
                  <Presentation size="1.6em" aria-hidden />
                  <span>{ready ? `${label} · ${pkg.name}` : t("contentUnavailable")}</span>
                </>
              )}
            </div>
          )}
        </div>
        {ready && !editing && (
          <a className="cf-embed__open" href={address} target="_blank" rel="noopener noreferrer">
            {t("openInNewTab")}
          </a>
        )}
        {(caption || editing) && <Txt format as="figcaption" className="cf-figure__caption" value={caption} field={["content", "caption"]} placeholder="Caption (optional)" />}
      </figure>
    </Frame>
  );
}

/* ------------------------------------------------------------- attachment */

const sizeText = (b?: number) => (b === undefined ? "" : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
function fileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (["xlsx", "xls", "csv"].includes(ext)) return FileSpreadsheet;
  if (["pptx", "ppt", "key"].includes(ext)) return Presentation;
  if (["zip"].includes(ext)) return FileArchive;
  if (["pdf"].includes(ext)) return FileType;
  return FileText;
}

export function AttachmentBlock({ block }: BlockProps<BlockOf<"attachment">>) {
  const t = useT();
  const { file, title, description } = block.content;
  const editing = useEditing();
  const starter = useStarter(block);
  const Icon = fileIcon(file.name);
  const ext = file.name.split(".").pop()?.toUpperCase();
  return (
    <Frame block={block}>
      <div className="cf-attachment__card" data-surface="raised">
        <span className="cf-attachment__icon" aria-hidden>
          <Icon size="1.6em" />
        </span>
        <div className="cf-attachment__body">
          <Txt as="p" className="cf-attachment__title" value={title || file.name} field={["content", "title"]} placeholder="Title" />
          {(description || editing) && <Rich html={description ?? ""} className="cf-prose cf-attachment__desc" field={["content", "description"]} placeholder="Description (optional)" />}
          {file.src || !starter ? <p className="cf-attachment__meta">{[ext, sizeText(file.size)].filter(Boolean).join(" · ")}</p> : starter}
        </div>
        {safeHref(file.src) && (
          <a className="cf-btn" href={safeHref(file.src)} download={file.name || true}>
            <Download size="1em" aria-hidden /> {t("download")}<span className="cf-sr"> {title || file.name}</span>
          </a>
        )}
      </div>
    </Frame>
  );
}

/* ----------------------------------------------------------- code snippet */

export function CodeSnippetBlock({ block }: BlockProps<BlockOf<"code-snippet">>) {
  const t = useT();
  const { code, language, filename, caption } = block.content;
  const editing = useEditing();
  const { reduced } = useMotionTokens();
  const [html, setHtml] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const id = useId();
  useEffect(() => {
    let live = true;
    void import("./highlight.ts").then((m) => live && setHtml(m.highlight(code, language)));
    return () => {
      live = false;
    };
  }, [code, language]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked (e.g. some LMS frames) */
    }
  };
  const lines = code.split("\n").length;
  return (
    <Frame block={block}>
      <figure className="cf-code" data-surface={block.content.background ? undefined : "inverse"} data-bg={block.content.background?.toLowerCase()} data-wrap={block.content.wrap || undefined}>
        <div className="cf-code__bar">
          <span className="cf-code__file">{filename || language}</span>
          <button className="cf-code__copy" onClick={copy} aria-describedby={`${id}-s`}>
            {copied ? <Check size="1em" aria-hidden /> : <Copy size="1em" aria-hidden />}
            <motion.span key={String(copied)} initial={reduced ? false : { opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }}>
              {copied ? t("copied") : t("copy")}
            </motion.span>
          </button>
          <span id={`${id}-s`} className="cf-sr" aria-live="polite">
            {copied ? t("codeCopied") : ""}
          </span>
        </div>
        <pre className="cf-code__pre" tabIndex={0} aria-label={t("codeLabel", { name: filename || language, n: lines })}>
          {html !== null ? <code className="hljs" dangerouslySetInnerHTML={{ __html: html }} /> : <code>{code}</code>}
        </pre>
        {(caption || editing) && <Txt format as="figcaption" className="cf-figure__caption" value={caption} field={["content", "caption"]} placeholder="Caption (optional)" />}
      </figure>
    </Frame>
  );
}
