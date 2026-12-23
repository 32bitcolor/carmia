"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Code2, Crosshair, Droplets, Expand, Film, Image as ImageIcon, Layers, Link2, Minimize2, MoveVertical, Plus, Replace, Search, Type, Upload, X, CalendarClock, ArrowDownUp } from "lucide-react";
import { OP_ATTRS, type CaptureOp } from "@carmia/capture";
import { captureColors, captureImages, cfId, describe, detectDate, findText, likelyOverlay, tagOf, toHex } from "./dom";
import { isField } from "./engine";
import { Note, Panel, Toggle } from "./ui";

export interface PanelCtx {
  doc: Document;
  el: HTMLElement | null;
  rev: number;
  commit: (op: CaptureOp, opts?: { coalesce?: boolean }) => void;
  toast: (msg: string) => void;
  upload: (file: File) => Promise<{ sha256: string; mime: string } | null>;
  pick: (prompt: string, then: (el: HTMLElement) => void) => void;
  select: (el: HTMLElement) => void;
  close: () => void;
}

const fieldCls = "field h-9";
const selectCls = "field h-9 pr-8";
const smallLabel = "mb-1 block text-[12.5px] font-semibold text-ink-2";

function NoSelection() {
  return <Note>Select an element on the canvas first.</Note>;
}

/* ================================================================== Edit HTML (HTML + Style) */

const CSS_PROPS = ["color", "background-color", "background", "font-size", "font-weight", "font-style", "font-family", "line-height", "letter-spacing", "text-align", "text-decoration", "text-transform", "padding", "margin", "border", "border-radius", "border-color", "box-shadow", "opacity", "display", "width", "height", "max-width", "min-height", "gap", "filter", "fill", "stroke", "visibility", "overflow", "z-index", "transform"];

const cleanHtml = (el: HTMLElement) => el.innerHTML.replace(/\s(contenteditable|spellcheck)="[^"]*"/g, "");

export function HtmlPanel({ ctx, tab: initialTab = "html" }: { ctx: PanelCtx; tab?: "html" | "style" }) {
  const { el } = ctx;
  const [tab, setTab] = useState<"html" | "style">(initialTab);
  const [expanded, setExpanded] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const id = cfId(el);
  const field = el && isField(el);
  const img = el?.tagName === "IMG";

  const read = () => ({
    html: el && !field ? cleanHtml(el) : "",
    styles: el ? Array.from({ length: el.style.length }, (_, i) => el.style.item(i)).map((p) => ({ property: p, value: el.style.getPropertyValue(p) + (el.style.getPropertyPriority(p) ? " !important" : "") })) : [],
    value: el && field ? el.value : "",
    placeholder: el?.getAttribute("placeholder") ?? "",
    readOnly: !!el?.hasAttribute("readonly"),
    alt: el?.getAttribute("alt") ?? "",
  });
  const [orig, setOrig] = useState(read);
  const [draft, setDraft] = useState(orig);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState<{ property: string; value: string } | null>(null);
  // A different element (or an edit elsewhere) starts over.
  useEffect(() => {
    const r = read();
    setOrig(r);
    setDraft(r);
    setAdding(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, ctx.rev]);

  if (!el || !id) return <Panel title="Edit HTML" icon={<Code2 size={16} />} onClose={ctx.close}><NoSelection /></Panel>;

  const dirty = JSON.stringify(orig) !== JSON.stringify(draft) || !!(adding?.property && adding.value);

  const save = () => {
    if (field) {
      if (draft.value !== orig.value) ctx.commit({ op: "TEXT", id, text: draft.value }, { coalesce: false });
      if (draft.placeholder !== orig.placeholder) ctx.commit({ op: "TEXT", id, text: draft.placeholder, field: "placeholder" }, { coalesce: false });
      if (draft.readOnly !== orig.readOnly) ctx.commit({ op: "ATTR", id, set: [{ name: "readonly", value: draft.readOnly ? "" : null }] });
    } else if (draft.html !== orig.html) ctx.commit({ op: "HTML", id, html: draft.html });
    if (img && draft.alt !== orig.alt) ctx.commit({ op: "ATTR", id, set: [{ name: "alt", value: draft.alt }] });
    const styles = [...draft.styles, ...(adding?.property && adding.value ? [{ property: adding.property.trim(), value: adding.value.trim() }] : [])];
    const set: { property: string; value: string | null }[] = [];
    for (const o of orig.styles) if (!styles.some((s) => s.property === o.property)) set.push({ property: o.property, value: null });
    for (const s of styles) {
      const o = orig.styles.find((x) => x.property === s.property);
      if (!o || o.value !== s.value) set.push({ property: s.property, value: s.value.trim() === "" ? null : s.value.trim() });
    }
    if (set.length) ctx.commit({ op: "STYLE", id, set }, { coalesce: false });
    setAdding(null);
    ctx.toast("Saved");
  };

  const shown = draft.styles.filter((s) => !query || s.property.includes(query.toLowerCase()) || s.value.toLowerCase().includes(query.toLowerCase()));

  return (
      <Panel
        title={`Edit HTML · ${tagOf(el)}`}
        icon={<Code2 size={16} />}
        onClose={ctx.close}
        minimized={minimized}
        onMinimize={() => setMinimized((m) => !m)}
        footer={
          <>
            <button type="button" className="btn-ghost h-8 border border-line" disabled={!dirty} onClick={() => (setDraft(orig), setAdding(null))}>
              Discard
            </button>
            <button type="button" className="btn-primary h-8" disabled={!dirty} onClick={save}>
              Save
            </button>
          </>
        }
      >
        <div role="tablist" aria-label="Edit HTML" className="flex gap-1 rounded-lg bg-canvas p-1">
          {(["html", "style"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`eh-tab-${t}`}
              aria-selected={tab === t}
              aria-controls={`eh-panel-${t}`}
              className={`h-7 flex-1 rounded-md text-[12.5px] font-semibold ${tab === t ? "bg-white text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`}
              onClick={() => setTab(t)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  const next = t === "html" ? "style" : "html";
                  setTab(next);
                  (e.currentTarget.parentElement?.querySelector(`#eh-tab-${next}`) as HTMLElement | null)?.focus();
                }
              }}
            >
              {t === "html" ? "HTML" : `Style${draft.styles.length ? ` (${draft.styles.length})` : ""}`}
            </button>
          ))}
        </div>

        {tab === "html" ? (
          <div role="tabpanel" id="eh-panel-html" aria-labelledby="eh-tab-html" className="space-y-3">
            {field ? (
              <>
                <div>
                  <label className={smallLabel} htmlFor="eh-value">Value</label>
                  <input id="eh-value" data-autofocus className={fieldCls} value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} />
                </div>
                <div>
                  <label className={smallLabel} htmlFor="eh-ph">Placeholder</label>
                  <input id="eh-ph" className={fieldCls} value={draft.placeholder} onChange={(e) => setDraft({ ...draft, placeholder: e.target.value })} />
                </div>
                <div className="flex items-center justify-between">
                  <label htmlFor="eh-ro" className="text-[13px] font-semibold text-ink-2">Read-only</label>
                  <Toggle id="eh-ro" label="Read-only" checked={draft.readOnly} onChange={(v) => setDraft({ ...draft, readOnly: v })} />
                </div>
              </>
            ) : (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[12.5px] font-semibold text-ink-2" htmlFor="eh-html">
                    Inner HTML
                  </label>
                  <button type="button" className="btn-ghost h-7 px-1.5" aria-label={expanded ? "Shrink the code area" : "Expand the code area"} aria-pressed={expanded} onClick={() => setExpanded((x) => !x)}>
                    {expanded ? <Minimize2 size={14} /> : <Expand size={14} />}
                  </button>
                </div>
                <textarea
                  id="eh-html"
                  data-autofocus
                  spellCheck={false}
                  className={`field block w-full resize-y py-2 font-mono text-[12px] leading-[1.55] ${expanded ? "h-[min(60vh,560px)]" : "h-56"}`}
                  value={draft.html}
                  onChange={(e) => setDraft({ ...draft, html: e.target.value })}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") (e.preventDefault(), dirty && save());
                  }}
                />
                <p className="mt-1.5 text-[12px] text-ink-3">Scripts and event handlers are removed when you save. {navigator.platform.includes("Mac") ? "⌘" : "Ctrl"}+Enter saves.</p>
              </div>
            )}
            {img && (
              <div>
                <label className={smallLabel} htmlFor="eh-alt">Alt text</label>
                <input id="eh-alt" className={fieldCls} value={draft.alt} onChange={(e) => setDraft({ ...draft, alt: e.target.value })} />
              </div>
            )}
          </div>
        ) : (
          <div role="tabpanel" id="eh-panel-style" aria-labelledby="eh-tab-style" className="space-y-3">
            {draft.styles.length > 3 && (
              <div className="relative">
                <Search size={14} className="absolute top-2.5 left-2.5 text-ink-3" aria-hidden="true" />
                <input className={`${fieldCls} pl-8`} placeholder="Search properties" aria-label="Search properties" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
            )}
            {draft.styles.length === 0 && !adding && <p className="text-ink-3">No styles set on this element.</p>}
            <ul className="space-y-1.5">
              {shown.map((s) => (
                <li key={s.property} className="flex items-center gap-1.5">
                  <span className="w-[42%] truncate font-mono text-[12px] text-[#7a3db8]" title={s.property}>{s.property}</span>
                  <input
                    aria-label={`Value of ${s.property}`}
                    className="field h-8 flex-1 font-mono text-[12px]"
                    value={s.value}
                    onChange={(e) => setDraft({ ...draft, styles: draft.styles.map((x) => (x.property === s.property ? { ...x, value: e.target.value } : x)) })}
                  />
                  <button type="button" className="btn-ghost h-8 px-1.5" aria-label={`Remove ${s.property}`} onClick={() => setDraft({ ...draft, styles: draft.styles.filter((x) => x.property !== s.property) })}>
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
            {adding ? (
              <div className="flex items-center gap-1.5">
                <input data-autofocus list="eh-props" aria-label="New property" placeholder="property" className="field h-8 w-[42%] font-mono text-[12px]" value={adding.property} onChange={(e) => setAdding({ ...adding, property: e.target.value })} />
                <datalist id="eh-props">{CSS_PROPS.map((p) => <option key={p} value={p} />)}</datalist>
                <input aria-label="New value" placeholder="value" className="field h-8 flex-1 font-mono text-[12px]" value={adding.value} onChange={(e) => setAdding({ ...adding, value: e.target.value })} onKeyDown={(e) => e.key === "Enter" && adding.property && adding.value && save()} />
                <button type="button" className="btn-ghost h-8 px-1.5" aria-label="Cancel new property" onClick={() => setAdding(null)}>
                  <X size={14} />
                </button>
              </div>
            ) : (
              <button type="button" className="btn-ghost h-8 px-2 text-accent" onClick={() => setAdding({ property: "", value: "" })}>
                <Plus size={15} /> Add property
              </button>
            )}
          </div>
        )}
      </Panel>
  );
}

/* ================================================================== Blur */

export function BlurPanel({ ctx, onRedact }: { ctx: PanelCtx; onRedact: () => void }) {
  const { el } = ctx;
  const id = cfId(el);
  const [px, setPx] = useState(() => Number(el?.getAttribute(OP_ATTRS.blur) ?? 0));
  useEffect(() => setPx(Number(el?.getAttribute(OP_ATTRS.blur) ?? 0)), [id, el]);
  if (!el || !id) return <Panel title="Blur" icon={<Droplets size={16} />} onClose={ctx.close}><NoSelection /></Panel>;
  return (
    <Panel title="Blur" icon={<Droplets size={16} />} onClose={ctx.close}>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <label htmlFor="blur-px" className="text-[12.5px] font-semibold text-ink-2">Amount</label>
          <output htmlFor="blur-px" className="font-mono text-[12px] text-ink-2">{px}px</output>
        </div>
        <input
          id="blur-px"
          data-autofocus
          type="range"
          min={0}
          max={30}
          step={1}
          value={px}
          className="w-full accent-[var(--color-accent)]"
          onChange={(e) => {
            const v = Number(e.target.value);
            setPx(v);
            ctx.commit({ op: "BLUR", id, px: v });
          }}
        />
      </div>
      <Note tone="warn">Blur only changes how it looks: the text is still in the capture, and anyone who opens it can read it. To remove the text for good, redact it.</Note>
      <button type="button" className="btn-ghost h-8 border border-line" onClick={onRedact}>
        Redact instead
      </button>
    </Panel>
  );
}

/* ================================================================== Background */

export function BackgroundPanel({ ctx }: { ctx: PanelCtx }) {
  const { el } = ctx;
  const id = cfId(el);
  const file = useRef<HTMLInputElement>(null);
  const [sha, setSha] = useState<string | null>(null);
  const [position, setPosition] = useState("center");
  const [size, setSize] = useState("cover");
  const [repeat, setRepeat] = useState("no-repeat");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!el) return;
    const m = /\/api\/captures\/assets\/([0-9a-f]{64})/.exec(el.style.backgroundImage);
    setSha(m?.[1] ?? null);
    setPosition(el.style.backgroundPosition || "center");
    setSize(el.style.backgroundSize || "cover");
    setRepeat(el.style.backgroundRepeat || "no-repeat");
  }, [id, el]);
  if (!el || !id) return <Panel title="Background" icon={<ImageIcon size={16} />} onClose={ctx.close}><NoSelection /></Panel>;
  const apply = (next: Partial<{ sha: string | null; position: string; size: string; repeat: string }>) => {
    const s = next.sha !== undefined ? next.sha : sha;
    if (!s) return;
    ctx.commit({ op: "BACKGROUND", id, sha256: s, position: next.position ?? position, size: next.size ?? size, repeat: next.repeat ?? repeat });
  };
  return (
    <Panel title="Background" icon={<ImageIcon size={16} />} onClose={ctx.close}>
      <input
        ref={file}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          const up = await ctx.upload(f);
          setBusy(false);
          if (up) (setSha(up.sha256), apply({ sha: up.sha256 }));
        }}
      />
      <div className="grid h-28 place-items-center overflow-hidden rounded-lg border border-dashed border-line bg-canvas" style={sha ? { backgroundImage: `url(/api/captures/assets/${sha})`, backgroundPosition: position, backgroundSize: size, backgroundRepeat: repeat } : undefined}>
        {!sha && <span className="text-[12.5px] text-ink-3">No background image</span>}
      </div>
      <div className="flex gap-2">
        <button type="button" data-autofocus className="btn-ghost h-8 flex-1 border border-line" disabled={busy} onClick={() => file.current?.click()}>
          <Upload size={14} /> {busy ? "Uploading…" : sha ? "Replace image" : "Upload image"}
        </button>
        {sha && (
          <button type="button" className="btn-ghost h-8 border border-line text-red-700" onClick={() => (setSha(null), ctx.commit({ op: "BACKGROUND", id, sha256: null }))}>
            Remove
          </button>
        )}
      </div>
      {(
        [
          ["Position", position, setPosition, "position", ["center", "top", "bottom", "left", "right", "top left", "top right", "bottom left", "bottom right"]],
          ["Size", size, setSize, "size", ["cover", "contain", "auto", "100% 100%"]],
          ["Repeat", repeat, setRepeat, "repeat", ["no-repeat", "repeat", "repeat-x", "repeat-y"]],
        ] as const
      ).map(([label, value, set, key, options]) => (
        <div key={label}>
          <label className={smallLabel} htmlFor={`bg-${key}`}>{label}</label>
          <select id={`bg-${key}`} className={selectCls} value={value} disabled={!sha} onChange={(e) => (set(e.target.value), apply({ [key]: e.target.value }))}>
            {options.map((o) => <option key={o}>{o}</option>)}
          </select>
        </div>
      ))}
    </Panel>
  );
}

/* ================================================================== Scroll settings */

/** The element that actually scrolls: the selection or its nearest scrollable ancestor, else the page. */
function scrollTarget(el: HTMLElement): HTMLElement {
  const win = el.ownerDocument.defaultView!;
  for (let e: HTMLElement | null = el; e && e !== el.ownerDocument.body; e = e.parentElement) {
    const cs = win.getComputedStyle(e);
    if ((/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 1) || (/(auto|scroll)/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1)) return e;
  }
  return el.ownerDocument.documentElement;
}

export function ScrollPanel({ ctx }: { ctx: PanelCtx }) {
  const { el, doc } = ctx;
  const target = el ? scrollTarget(el) : null;
  const tid = cfId(target);
  const read = (axis: "x" | "y") => {
    const v = target?.getAttribute(axis === "x" ? OP_ATTRS.scrollX : OP_ATTRS.scrollY);
    return { lock: !!v?.includes(";lock"), offset: v ? Number(v.split(";")[0]) || 0 : null };
  };
  const [y, setY] = useState(() => read("y"));
  const [x, setX] = useState(() => read("x"));
  useEffect(() => (setY(read("y")), setX(read("x"))), [tid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!el || !target || !tid) return <Panel title="Scroll settings" icon={<MoveVertical size={16} />} onClose={ctx.close}><NoSelection /></Panel>;
  const scroller = target === doc.documentElement ? (doc.scrollingElement as HTMLElement) : target;
  const now = (axis: "x" | "y") => Math.round(axis === "x" ? scroller.scrollLeft : scroller.scrollTop);
  const apply = () => {
    ctx.commit({ op: "SCROLL", id: tid, axis: "y", offset: y.offset ?? now("y"), lock: y.lock }, { coalesce: false });
    if (x.lock || x.offset !== null || now("x") > 0) ctx.commit({ op: "SCROLL", id: tid, axis: "x", offset: x.offset ?? now("x"), lock: x.lock }, { coalesce: false });
    ctx.toast("Scroll settings applied");
  };
  const axis = (name: string, a: "x" | "y", v: typeof y, set: typeof setY) => (
    <fieldset className="space-y-2 rounded-lg border border-line p-3">
      <legend className="px-1 text-[12.5px] font-semibold text-ink-2">{name}</legend>
      <div className="flex items-center justify-between">
        <label htmlFor={`sc-lock-${a}`} className="text-[13px]">Lock scrolling</label>
        <Toggle id={`sc-lock-${a}`} label={`Lock ${name.toLowerCase()} scrolling`} checked={v.lock} onChange={(lock) => set({ ...v, lock })} />
      </div>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label htmlFor={`sc-off-${a}`} className={smallLabel}>Start offset (px)</label>
          <input id={`sc-off-${a}`} type="number" min={0} className={fieldCls} value={v.offset ?? ""} placeholder={String(now(a))} onChange={(e) => set({ ...v, offset: e.target.value === "" ? null : Math.max(0, Number(e.target.value)) })} />
        </div>
        <button type="button" className="btn-ghost h-9 border border-line px-2.5 text-[12.5px]" onClick={() => set({ ...v, offset: now(a) })}>
          Use current
        </button>
      </div>
    </fieldset>
  );
  return (
    <Panel title="Scroll settings" icon={<MoveVertical size={16} />} onClose={ctx.close} footer={<button type="button" className="btn-primary h-8" onClick={apply}>Apply</button>}>
      <Note>
        Scroll {target === doc.documentElement ? "the page" : <code className="font-mono">{tagOf(target)}</code>} in the canvas to where it should start, then Apply. Lock keeps viewers from scrolling it.
      </Note>
      {axis("Vertical", "y", y, setY)}
      {axis("Horizontal", "x", x, setX)}
    </Panel>
  );
}

/* ================================================================== Find & replace */

export function FindPanel({ ctx, initial }: { ctx: PanelCtx; initial?: string }) {
  const { doc } = ctx;
  const [kind, setKind] = useState<"text" | "image" | "color">("text");
  const [find, setFind] = useState(initial ?? "");
  const [replace, setReplace] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [img, setImg] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [toColor, setToColor] = useState("#1a7a72");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  // ctx.rev: the document is edited in place, so it counts the edits.
  /* eslint-disable react-hooks/exhaustive-deps */
  const matches = useMemo(() => (kind === "text" ? findText(doc, find, { matchCase, wholeWord }) : []), [doc, find, matchCase, wholeWord, kind, ctx.rev]);
  const images = useMemo(() => (kind === "image" ? captureImages(doc) : []), [doc, kind, ctx.rev]);
  const colors = useMemo(() => (kind === "color" ? captureColors(doc) : []), [doc, kind, ctx.rev]);
  /* eslint-enable react-hooks/exhaustive-deps */

  const replaceAll = () => {
    if (kind === "text" && find) {
      ctx.commit({ op: "FIND_REPLACE", kind: "text", find, replace, matchCase, wholeWord }, { coalesce: false });
      ctx.toast(`Replaced ${matches.length} match${matches.length === 1 ? "" : "es"}`);
    }
    if (kind === "color" && color) {
      ctx.commit({ op: "FIND_REPLACE", kind: "color", find: color, replace: toColor }, { coalesce: false });
      ctx.toast(`Replaced ${color} with ${toColor}`);
      setColor(toColor);
    }
  };

  return (
    <Panel
      title="Find and replace"
      icon={<Replace size={16} />}
      onClose={ctx.close}
      footer={
        kind !== "image" && (
          <button type="button" className="btn-primary h-8" disabled={kind === "text" ? !find || matches.length === 0 : !color} onClick={replaceAll}>
            Replace all{kind === "text" && matches.length ? ` (${matches.length}${matches.length >= 200 ? "+" : ""})` : ""}
          </button>
        )
      }
    >
      <div role="tablist" aria-label="What to replace" className="flex gap-1 rounded-lg bg-canvas p-1">
        {(
          [
            ["text", "Text"],
            ["image", "Images"],
            ["color", "Colors"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} className={`h-7 flex-1 rounded-md text-[12.5px] font-semibold ${kind === k ? "bg-white text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`} onClick={() => setKind(k)}>
            {label}
          </button>
        ))}
      </div>

      {kind === "text" && (
        <>
          <div>
            <label className={smallLabel} htmlFor="fr-find">Find</label>
            <input id="fr-find" data-autofocus className={fieldCls} value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key === "Enter" && matches[0] && ctx.select(ctx.doc.querySelector(`[data-cf="${CSS.escape(matches[0].id)}"]`) as HTMLElement)} />
          </div>
          <div>
            <label className={smallLabel} htmlFor="fr-replace">Replace with</label>
            <input id="fr-replace" className={fieldCls} value={replace} onChange={(e) => setReplace(e.target.value)} />
          </div>
          <div className="flex gap-4 text-[12.5px]">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} className="accent-[var(--color-accent)]" /> Match case</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} className="accent-[var(--color-accent)]" /> Whole word</label>
          </div>
          {find && (
            <div>
              <p className="mb-1.5 text-[12px] font-semibold text-ink-3" role="status">
                {matches.length === 0 ? "No matches" : `${matches.length}${matches.length >= 200 ? "+" : ""} match${matches.length === 1 ? "" : "es"}`}
              </p>
              <ul className="space-y-1">
                {matches.slice(0, 100).map((m, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      className="block w-full truncate rounded-md px-2 py-1.5 text-left text-[12.5px] text-ink-2 hover:bg-black/[0.04]"
                      onClick={() => {
                        const el = ctx.doc.querySelector<HTMLElement>(`[data-cf="${CSS.escape(m.id)}"]`);
                        if (el) (el.scrollIntoView({ block: "center" }), ctx.select(el));
                      }}
                    >
                      {m.where !== "text" && <span className="mr-1 rounded bg-canvas px-1 font-mono text-[10.5px] text-ink-3">{m.where}</span>}
                      <span className="text-ink-3">{m.before}</span>
                      <mark className="rounded-sm bg-amber-200 px-0.5 text-ink">{m.match}</mark>
                      <span className="text-ink-3">{m.after}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Note>Replaces text everywhere in this capture, including field values, placeholders, alt text and tooltips.</Note>
        </>
      )}

      {kind === "image" && (
        <>
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f || !img) return;
              setBusy(true);
              const up = await ctx.upload(f);
              setBusy(false);
              if (!up) return;
              ctx.commit({ op: "FIND_REPLACE", kind: "image", find: img, replace: up.sha256 }, { coalesce: false });
              ctx.toast("Image replaced everywhere");
              setImg(up.sha256);
            }}
          />
          {images.length === 0 ? (
            <Note>This capture has no pictures to replace.</Note>
          ) : (
            <>
              <p className="text-[12.5px] text-ink-3">Choose a picture, then upload the one to use instead. Every place it appears changes.</p>
              <ul className="grid grid-cols-3 gap-2" aria-label="Pictures in this capture">
                {images.map((im) => (
                  <li key={im.sha}>
                    <button type="button" aria-pressed={img === im.sha} aria-label={`Picture used ${im.count} time${im.count === 1 ? "" : "s"}`} onClick={() => setImg(im.sha)} className={`relative grid aspect-square w-full place-items-center overflow-hidden rounded-lg border bg-canvas p-1 ${img === im.sha ? "border-accent ring-2 ring-accent/30" : "border-line hover:border-ink-3"}`}>
                      <img src={im.src} alt="" className="max-h-full max-w-full object-contain" />
                      {im.count > 1 && <span className="absolute right-1 bottom-1 rounded bg-ink/80 px-1 text-[10px] font-semibold text-white">×{im.count}</span>}
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn-primary h-8 w-full" disabled={!img || busy} onClick={() => file.current?.click()}>
                <Upload size={14} /> {busy ? "Uploading…" : "Upload replacement"}
              </button>
            </>
          )}
        </>
      )}

      {kind === "color" && (
        <>
          <p className="text-[12.5px] text-ink-3">Colors this screen uses, most used first. Choose one and what it becomes.</p>
          <ul className="grid grid-cols-8 gap-1.5" aria-label="Colors in this capture">
            {colors.map((c) => (
              <li key={c.hex}>
                <button type="button" aria-pressed={color === c.hex} aria-label={`${c.hex}, used ${c.count} times`} title={`${c.hex} · ${c.count}`} onClick={() => setColor(c.hex)} className={`block aspect-square w-full rounded-md border ${color === c.hex ? "ring-2 ring-accent ring-offset-1" : "border-black/10"}`} style={{ background: c.hex }} />
              </li>
            ))}
          </ul>
          {color && (
            <div className="flex items-end gap-3">
              <div className="flex-1">
                <span className={smallLabel}>Find</span>
                <span className="flex h-9 items-center gap-2 rounded-lg border border-line px-2 font-mono text-[12px]"><span className="size-5 rounded border border-black/10" style={{ background: color }} /> {color}</span>
              </div>
              <div className="flex-1">
                <label className={smallLabel} htmlFor="fr-color">Replace with</label>
                <span className="flex h-9 items-center gap-2 rounded-lg border border-line px-2 font-mono text-[12px]">
                  <input id="fr-color" type="color" value={toColor} onChange={(e) => setToColor(e.target.value)} className="size-6 cursor-pointer rounded border-0 bg-transparent p-0" />
                  {toColor}
                </span>
              </div>
            </div>
          )}
          <Note>Changes the color in this screen’s styles, so everything painted with it changes together.</Note>
        </>
      )}
    </Panel>
  );
}

/* ================================================================== Up-to-date */

export function UpToDatePanel({ ctx }: { ctx: PanelCtx }) {
  const { el } = ctx;
  const id = cfId(el);
  const found = useMemo(() => (el ? detectDate(el.textContent ?? "") : null), [el]);
  const [dateText, setDateText] = useState(found?.dateText ?? "");
  const [format, setFormat] = useState(found?.format ?? "MMM D, YYYY");
  const [count, setCount] = useState(0);
  const [unit, setUnit] = useState<"hour" | "day" | "week" | "month" | "year">("day");
  const [direction, setDirection] = useState<"past" | "future">("past");
  useEffect(() => {
    setDateText(found?.dateText ?? "");
    setFormat(found?.format ?? "MMM D, YYYY");
  }, [found]);
  if (!el || !id) return <Panel title="Up-to-date" icon={<CalendarClock size={16} />} onClose={ctx.close}><NoSelection /></Panel>;
  const inText = !!dateText && (el.textContent ?? "").includes(dateText);
  return (
    <Panel
      title="Up-to-date"
      icon={<CalendarClock size={16} />}
      onClose={ctx.close}
      footer={
        <button type="button" className="btn-primary h-8" disabled={!inText || !format} onClick={() => (ctx.commit({ op: "UP_TO_DATE", id, dateText, format, offset: count ? { unit, count, direction } : undefined }, { coalesce: false }), ctx.toast("The date now stays current"))}>
          Keep it current
        </button>
      }
    >
      <Note>The date is worked out each time someone views the capture: from their day, plus or minus the offset. “Last sign-in: {dateText || "Dec 18, 2026"}” stays recent forever.</Note>
      <div>
        <label className={smallLabel} htmlFor="ud-text">Date in this element</label>
        <input id="ud-text" data-autofocus className={fieldCls} value={dateText} onChange={(e) => setDateText(e.target.value)} aria-invalid={!!dateText && !inText} aria-describedby="ud-hint" />
        <p id="ud-hint" className="mt-1 text-[12px] text-ink-3">{!dateText ? "No date found. Type it exactly as it appears." : inText ? "Found in the element’s text." : "That text isn’t in this element."}</p>
      </div>
      <div>
        <label className={smallLabel} htmlFor="ud-format">Format</label>
        <input id="ud-format" list="ud-formats" className={`${fieldCls} font-mono`} value={format} onChange={(e) => setFormat(e.target.value)} />
        <datalist id="ud-formats">{["MMM D, YYYY", "MMMM D, YYYY", "M/D/YYYY", "MM/DD/YYYY", "YYYY-MM-DD", "D MMM YYYY", "MMM D", "dddd, MMMM D"].map((f) => <option key={f} value={f} />)}</datalist>
      </div>
      <fieldset>
        <legend className={smallLabel}>Offset from the viewer’s day</legend>
        <div className="flex gap-2">
          <input type="number" min={0} max={999} aria-label="Offset amount" className={`${fieldCls} w-20`} value={count} onChange={(e) => setCount(Math.max(0, Number(e.target.value) || 0))} />
          <select aria-label="Offset unit" className={selectCls} value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}>
            {["hour", "day", "week", "month", "year"].map((u) => <option key={u} value={u}>{u}s</option>)}
          </select>
          <select aria-label="Offset direction" className={selectCls} value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)}>
            <option value="past">ago</option>
            <option value="future">from now</option>
          </select>
        </div>
      </fieldset>
    </Panel>
  );
}

/* ================================================================== Tether / Scroll sync (pick a second element) */

export function PickPanel({ ctx, kind }: { ctx: PanelCtx; kind: "tether" | "sync" }) {
  const { el, doc } = ctx;
  const id = cfId(el);
  const attr = el?.getAttribute(kind === "tether" ? OP_ATTRS.tether : OP_ATTRS.scrollSync) ?? null;
  const current = attr ? attr.split(";")[0]! : null;
  const currentEl = current ? doc.querySelector<HTMLElement>(`[data-cf="${CSS.escape(current)}"]`) : null;
  const title = kind === "tether" ? "Tether position" : "Sync element scroll";
  const icon = kind === "tether" ? <Link2 size={16} /> : <ArrowDownUp size={16} />;
  if (!el || !id) return <Panel title={title} icon={icon} onClose={ctx.close}><NoSelection /></Panel>;
  const pick = () =>
    ctx.pick(kind === "tether" ? "Click the element to tether to" : "Click the element to scroll with", (to) => {
      const toId = cfId(to);
      if (!toId || to === el) return ctx.toast("Choose a different element.");
      if (kind === "tether") {
        const a = el.getBoundingClientRect();
        const b = to.getBoundingClientRect();
        ctx.commit({ op: "TETHER", id, to: toId, dx: Math.round(a.left - b.left), dy: Math.round(a.top - b.top) }, { coalesce: false });
        ctx.toast(`Tethered to ${describe(to)}`);
      } else {
        ctx.commit({ op: "SCROLL_SYNC", id, with: toId }, { coalesce: false });
        ctx.toast(`Scrolls with ${describe(to)}`);
      }
    });
  return (
    <Panel title={title} icon={icon} onClose={ctx.close}>
      <Note>
        {kind === "tether"
          ? "Pin a floating element (a dropdown, a popover) to another one, so it stays next to it when the layout scales or scrolls."
          : "Scroll two areas together: scrolling one scrolls the other the same distance, like a table’s frozen header."}
      </Note>
      <p className="text-[13px]">
        {currentEl ? (
          <>
            {kind === "tether" ? "Tethered to" : "Scrolls with"} <code className="font-mono text-[12px]">{describe(currentEl)}</code>
          </>
        ) : (
          <span className="text-ink-3">{kind === "tether" ? "Not tethered." : "Not synced."}</span>
        )}
      </p>
      <div className="flex gap-2">
        <button type="button" data-autofocus className="btn-ghost h-8 flex-1 border border-line" onClick={pick}>
          <Crosshair size={14} /> {currentEl ? "Pick another element" : "Pick element"}
        </button>
        {current && (
          <button type="button" className="btn-ghost h-8 border border-line text-red-700" onClick={() => ctx.commit(kind === "tether" ? { op: "TETHER", id, to: null } : { op: "SCROLL_SYNC", id, with: null }, { coalesce: false })}>
            Remove
          </button>
        )}
      </div>
    </Panel>
  );
}

/* ================================================================== Animate text */

export function AnimatePanel({ ctx }: { ctx: PanelCtx }) {
  const { el } = ctx;
  const id = cfId(el);
  const cur = el?.getAttribute(OP_ATTRS.animate);
  const [delay, setDelay] = useState(cur ? Number(cur) : 0.5);
  if (!el || !id) return <Panel title="Animate text" icon={<Type size={16} />} onClose={ctx.close}><NoSelection /></Panel>;
  return (
    <Panel
      title="Animate text"
      icon={<Type size={16} />}
      onClose={ctx.close}
      footer={
        <>
          {cur !== null && cur !== undefined && (
            <button type="button" className="btn-ghost h-8 border border-line text-red-700" onClick={() => ctx.commit({ op: "ANIMATE_TEXT", id, delay: null }, { coalesce: false })}>
              Remove
            </button>
          )}
          <button type="button" className="btn-primary h-8" onClick={() => (ctx.commit({ op: "ANIMATE_TEXT", id, delay }, { coalesce: false }), ctx.toast("The text types itself in when shown"))}>
            {cur ? "Update" : "Animate"}
          </button>
        </>
      }
    >
      <Note>The text types itself in, as if someone were typing it, when the screen is shown. Good for search boxes and forms.</Note>
      <div>
        <label className={smallLabel} htmlFor="an-delay">Start after (seconds)</label>
        <input id="an-delay" data-autofocus type="number" min={0} max={60} step={0.1} className={fieldCls} value={delay} onChange={(e) => setDelay(Math.max(0, Math.min(60, Number(e.target.value) || 0)))} />
      </div>
    </Panel>
  );
}

/* ================================================================== Embed video */

const VIDEO = /^(https?:\/\/)?([\w-]+\.)*(youtube\.com|youtu\.be|vimeo\.com|loom\.com|wistia\.(com|net)|vidyard\.com)\/\S+$/i;

export function EmbedPanel({ ctx }: { ctx: PanelCtx }) {
  const { el } = ctx;
  const id = cfId(el);
  const [url, setUrl] = useState("");
  const [position, setPosition] = useState<"before" | "after" | "prepend" | "append">("append");
  if (!el || !id) return <Panel title="Embed video" icon={<Film size={16} />} onClose={ctx.close}><NoSelection /></Panel>;
  const ok = VIDEO.test(url.trim());
  return (
    <Panel
      title="Embed video"
      icon={<Film size={16} />}
      onClose={ctx.close}
      footer={
        <button type="button" className="btn-primary h-8" disabled={!ok} onClick={() => (ctx.commit({ op: "EMBED", id, position, url: url.trim() }, { coalesce: false }), setUrl(""), ctx.toast("Video embedded"))}>
          Embed
        </button>
      }
    >
      <div>
        <label className={smallLabel} htmlFor="em-url">Video link</label>
        <input id="em-url" data-autofocus type="url" className={fieldCls} placeholder="https://www.youtube.com/watch?v=…" value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!url && !ok} aria-describedby="em-hint" />
        <p id="em-hint" className="mt-1 text-[12px] text-ink-3">YouTube, Vimeo, Loom, Wistia or Vidyard.</p>
      </div>
      <div>
        <label className={smallLabel} htmlFor="em-pos">Where</label>
        <select id="em-pos" className={selectCls} value={position} onChange={(e) => setPosition(e.target.value as typeof position)}>
          <option value="append">Inside, at the end</option>
          <option value="prepend">Inside, at the start</option>
          <option value="before">Before this element</option>
          <option value="after">After this element</option>
        </select>
      </div>
    </Panel>
  );
}

/* ================================================================== Overlay drilling */

export function OverlayPanel({ ctx }: { ctx: PanelCtx }) {
  const { el, doc } = ctx;
  const layer = el ? likelyOverlay(el) : null;
  const open = Array.from(doc.querySelectorAll<HTMLElement>(`[${OP_ATTRS.overlay}]`));
  return (
    <Panel title="Overlay drilling" icon={<Layers size={16} />} onClose={ctx.close}>
      <Note>
        A transparent layer over the page (a modal backdrop, a loading veil) can block clicks to what’s behind it. Opening it lets clicks pass through, so you can select and edit what’s underneath, and viewers can click it too.
      </Note>
      {layer && !layer.hasAttribute(OP_ATTRS.overlay) ? (
        <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
          <p className="text-[13px] font-semibold text-amber-950">This element is likely an overlay</p>
          <p className="text-[12.5px] text-amber-900"><code className="font-mono">{describe(layer)}</code> covers the screen.</p>
          <button type="button" data-autofocus className="btn-primary h-8" onClick={() => (ctx.commit({ op: "OVERLAY", id: cfId(layer)!, on: true }, { coalesce: false }), ctx.toast("Overlay opened: click what’s behind it"))}>
            Open overlay editor
          </button>
        </div>
      ) : el && !open.length ? (
        <div className="space-y-2">
          <p className="text-[12.5px] text-ink-3">The selection doesn’t look like an overlay. You can still let clicks pass through it.</p>
          <button type="button" data-autofocus className="btn-ghost h-8 border border-line" onClick={() => ctx.commit({ op: "OVERLAY", id: cfId(el)!, on: true }, { coalesce: false })}>
            Let clicks pass through
          </button>
        </div>
      ) : !el ? (
        <Note>Select the layer that blocks clicks.</Note>
      ) : null}
      {open.length > 0 && (
        <div>
          <p className={smallLabel}>Open overlays</p>
          <ul className="space-y-1">
            {open.map((o) => (
              <li key={cfId(o)} className="flex items-center justify-between gap-2 rounded-lg border border-line px-2.5 py-1.5">
                <code className="truncate font-mono text-[12px]">{describe(o)}</code>
                <button type="button" className="btn-ghost h-7 px-2 text-[12.5px]" onClick={() => ctx.commit({ op: "OVERLAY", id: cfId(o)!, on: false }, { coalesce: false })}>
                  Close
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

/* ================================================================== Text color helpers (Edit text bar) */

export const colorHex = (el: HTMLElement, prop: "color" | "backgroundColor") => toHex(el.ownerDocument.defaultView!.getComputedStyle(el)[prop]) ?? (prop === "color" ? "#000000" : "#ffffff");

