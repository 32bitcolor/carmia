"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowLeftRight, ChevronDown, CircleHelp, Ellipsis, History, Keyboard, Loader2, Redo2, RefreshCw, ImageDown, Undo2, Check, CloudOff, Replace } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { findCf, OP_ATTRS, readScroll, restoreScroll, setView, type CaptureOp } from "@carmia/capture";
import { SaveAsImageDialog, type Look } from "../captures/SaveAsImage";
import * as api from "./api";
import { applyOps, isField } from "./engine";
import { cfChildren, cfId, cfParent, describe, isImage, isTextOnly, likelyOverlay, tagOf } from "./dom";
import { describeOp, emptyHistory, push, redo as redoH, undo as undoH, type History as Hist } from "./history";
import { Canvas } from "./Canvas";
import { BottomBar } from "./BottomBar";
import { ElementTree } from "./ElementTree";
import { TextBar, Toolbar, type AdvancedAction, type MoreAction } from "./Toolbar";
import { VersionsPanel } from "./Versions";
import { AnimatePanel, BackgroundPanel, BlurPanel, EmbedPanel, FindPanel, HtmlPanel, OverlayPanel, PickPanel, ScrollPanel, UpToDatePanel, colorHex, type PanelCtx } from "./panels";
import { Dialog, Kbd, MenuItem, menuBox, menuHeading, useMenu } from "./ui";

interface EditorCapture {
  id: string;
  name: string;
  url: string;
  viewport: { width: number; height: number };
  scroll: { cf: string; x: number; y: number }[];
  version: number;
  collectionId: string;
  collectionName: string;
}

type PanelKind = "html" | "style" | "versions" | "find" | "blur" | "background" | "scroll" | "uptodate" | "tether" | "sync" | "animate" | "embed" | "overlay";
type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";
type Confirm = { kind: "discard" } | { kind: "restore"; n: number } | { kind: "blur" } | { kind: "shortcuts" } | { kind: "reselect" } | null;

const BLUR_WARNED = "cf-capture-editor:blur-warned";

/**
 * The full-screen capture editor (docs/capture/PLAN.md 1C, modeled on Navattic's).
 *
 * The capture loads in a script-free same-origin iframe at its base version; the draft's ops are applied to
 * that live document for preview (engine.ts). Every edit is an op: pushed onto the history, applied to the
 * live document, and autosaved to the draft. Undo rebuilds the document from a pristine copy of the base.
 */
export function CaptureEditor({ capture, captures, initialVersions, image }: { image: { name: string; alt: string; folders: { id: string; label: string; depth: number }[]; hasClick: boolean }; capture: EditorCapture; captures: { id: string; name: string; position: number }[]; initialVersions: api.VersionInfo[] }) {
  const router = useRouter();
  const id = capture.id;
  const [mod, setMod] = useState("Ctrl");
  useEffect(() => setMod(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"), []);

  /* ---------------------------------------------------------------- server state */
  const [loaded, setLoaded] = useState(false);
  const [versions, setVersions] = useState(initialVersions);
  const [current, setCurrent] = useState(capture.version);
  const [base, setBase] = useState(capture.version);
  const baseRef = useRef(base);
  baseRef.current = base;
  const [stale, setStale] = useState<number | null>(null);

  /* ---------------------------------------------------------------- edit state */
  const hist = useRef<Hist>(emptyHistory());
  const [, setHistTick] = useState(0);
  const setHist = (h: Hist) => ((hist.current = h), setHistTick((t) => t + 1));
  const docRef = useRef<Document | null>(null);
  const pristine = useRef<Element | null>(null);
  /** The edits the document was last drawn with, whole. */
  const drawn = useRef<CaptureOp[] | null>(null);
  const [rev, setRev] = useState(0);
  const bump = () => setRev((r) => r + 1);
  const [selId, setSelId] = useState<string | null>(null);
  const [hoverEl, setHoverEl] = useState<HTMLElement | null>(null);
  const [editing, setEditing] = useState<{ id: string; el: HTMLElement; snapshot: string; plain: boolean; text: string; outline: [string, string] } | null>(null);
  const [panel, setPanel] = useState<PanelKind | null>(null);
  const [menu, setMenu] = useState<"more" | "advanced" | null>(null);
  const [topMenu, setTopMenu] = useState<"options" | "swap" | null>(null);
  const [tree, setTree] = useState(false);
  const [preview, setPreview] = useState<number | null>(null);
  const [picking, setPicking] = useState<{ prompt: string; onPick: (el: HTMLElement) => void } | null>(null);
  const [toast, setToast] = useState<{ msg: string; undo?: boolean } | null>(null);
  const [save, setSave] = useState<SaveState>("idle");
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState<"publish" | "discard" | "restore" | null>(null);
  const [announce, setAnnounce] = useState("");
  /** Save as image: what the canvas showed when it was asked for. */
  const [look, setLook] = useState<Look | null>(null);
  /** The view to come back to when the document reloads with the same elements (after publishing). */
  const keepView = useRef<ReturnType<typeof readScroll> | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);

  const doc = docRef.current;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- rev counts edits made in place
  const selEl = useMemo(() => (selId && doc ? (findCf(doc, selId) as HTMLElement | null) : null), [selId, doc, rev]);
  const ops = hist.current.ops;

  const say = useCallback((msg: string, undo = false) => setToast({ msg, undo }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 6000 : 3200);
    return () => clearTimeout(t);
  }, [toast]);

  /* ---------------------------------------------------------------- load the draft */
  useEffect(() => {
    let off = false;
    api
      .getEditState(id)
      .then((s) => {
        if (off) return;
        setVersions(s.versions);
        setCurrent(s.capture.version);
        if (s.draft && s.draft.ops.length) {
          hist.current = emptyHistory(s.draft.ops);
          setBase(s.draft.baseVersion);
          setSave("saved");
          if (s.draft.baseVersion !== s.capture.version) setStale(s.capture.version);
        } else setBase(s.capture.version);
        setLoaded(true);
      })
      .catch((e: unknown) => {
        if (off) return;
        say(e instanceof Error ? e.message : "Couldn't load the draft.");
        setLoaded(true);
      });
    return () => {
      off = true;
    };
  }, [id, say]);

  /* ---------------------------------------------------------------- autosave */
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dirty = useRef(false);
  const inflight = useRef<Promise<void> | null>(null);

  const flush = useCallback(async (keepalive = false): Promise<boolean> => {
    clearTimeout(timer.current);
    if (inflight.current) await inflight.current;
    if (!dirty.current) return true;
    dirty.current = false;
    setSave("saving");
    const list = hist.current.ops;
    let ok = true;
    inflight.current = (list.length ? api.saveDraft(id, baseRef.current, list, { keepalive }).then(() => undefined) : api.deleteDraft(id))
      .then(() => {
        if (!dirty.current) setSave(list.length ? "saved" : "idle");
      })
      .catch((e: unknown) => {
        ok = false;
        dirty.current = true;
        if (e instanceof api.StaleDraftError) {
          setSave("dirty");
          setStale(Number.isFinite(e.current) ? e.current : baseRef.current + 1);
        } else {
          setSave("error");
          if (!(e instanceof api.ApiError && e.status === 404)) say(e instanceof Error ? e.message : "Couldn't save your draft.");
        }
      })
      .finally(() => {
        inflight.current = null;
      });
    await inflight.current;
    return ok;
  }, [id, say]);

  const scheduleSave = useCallback(() => {
    dirty.current = true;
    setSave("dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 700);
  }, [flush]);

  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (!dirty.current && !inflight.current) return;
      void flush(true);
      e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [flush]);

  /* ---------------------------------------------------------------- the live document */
  const onReady = (d: Document) => {
    docRef.current = d;
    pristine.current = null;
    setHoverEl(null);
    if (preview === null) {
      pristine.current = d.documentElement.cloneNode(true) as Element;
      restoreScroll(d, capture.scroll);
      const skipped = applyOps(d, hist.current.ops);
      drawn.current = hist.current.ops;
      if (keepView.current) setView(d, keepView.current);
      keepView.current = null;
      if (skipped.length) say(`${skipped.length} change${skipped.length === 1 ? "" : "s"} no longer match this screen and ${skipped.length === 1 ? "was" : "were"} skipped.`);
    }
    bump();
  };

  /** Back to the base, then every op again (after undo, discard, a text edit's cancel). */
  const rebuild = (keep = true) => {
    const d = docRef.current;
    if (!d || !pristine.current) return;
    // Everything stays scrolled where it was: a list part way down doesn't jump back.
    const view = readScroll(d);
    d.replaceChild(pristine.current.cloneNode(true), d.documentElement);
    restoreScroll(d, capture.scroll);
    applyOps(d, hist.current.ops);
    drawn.current = hist.current.ops;
    if (keep) setView(d, view);
    setHoverEl(null);
    bump();
  };

  // The screen and its draft load side by side. When the screen came first, it's showing without the draft's edits.
  useEffect(() => {
    if (loaded && preview === null && drawn.current && drawn.current !== hist.current.ops) rebuild();
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the draft arrives

  const commit = (op: CaptureOp, opts: { coalesce?: boolean } = {}) => {
    const d = docRef.current;
    if (!d || preview !== null) return;
    const [h, change] = push(hist.current, op, Date.now(), opts.coalesce ?? true);
    setHist(h);
    if (change.kind !== "rebuild" && applyOps(d, [change.op]).length) say("That change couldn’t be made here.");
    setAnnounce(describeOp(op));
    bump();
    scheduleSave();
  };

  const undo = () => {
    if (editing) return;
    const r = undoH(hist.current);
    if (!r) return;
    const undone = hist.current.ops[hist.current.ops.length - 1]!;
    setHist(r[0]);
    rebuild(undone.op !== "SCROLL"); // undoing a scroll setting shows where it goes back to
    setAnnounce(`Undid: ${describeOp(undone)}`);
    scheduleSave();
  };
  const redo = () => {
    if (editing) return;
    const r = redoH(hist.current);
    if (!r || r[1].kind !== "append") return;
    setHist(r[0]);
    if (docRef.current) applyOps(docRef.current, [r[1].op]);
    setAnnounce(`Redid: ${describeOp(r[1].op)}`);
    bump();
    scheduleSave();
  };

  /* ---------------------------------------------------------------- selection */
  const canvasEl = () => document.querySelector<HTMLElement>("[data-canvas]");
  const select = (el: HTMLElement | null, opts: { scroll?: boolean } = {}) => {
    if (editing && el !== editing.el) finishEdit();
    setMenu(null);
    setSelId(cfId(el));
    if (el) {
      setAnnounce(`Selected ${describe(el)}`);
      if (opts.scroll) el.scrollIntoView({ block: "nearest", inline: "nearest" });
    } else setAnnounce("Nothing selected");
  };

  const onPick = (el: HTMLElement) => {
    if (picking) {
      const p = picking;
      setPicking(null);
      p.onPick(el);
      return;
    }
    select(el);
  };

  const traverse = (dir: "up" | "down" | "left" | "right") => {
    const d = docRef.current;
    if (!d) return;
    if (!selEl) {
      const first = cfChildren(d.body ?? d.documentElement)[0];
      if (first) select(first, { scroll: true });
      return;
    }
    let to: HTMLElement | null | undefined = null;
    if (dir === "up") to = cfParent(selEl);
    else if (dir === "down") to = isTextOnly(selEl) ? null : cfChildren(selEl)[0];
    else {
      const p = cfParent(selEl);
      const sibs = p ? cfChildren(p) : [];
      const i = sibs.indexOf(selEl);
      to = sibs[i + (dir === "right" ? 1 : -1)];
    }
    if (to) select(to, { scroll: true });
  };

  /* ---------------------------------------------------------------- inline text editing */
  const startEdit = () => {
    const el = selEl;
    const d = docRef.current;
    if (!el || !d || !el.isConnected) return;
    if (isField(el)) return setPanel("html");
    if (isImage(el)) return imageInput.current?.click();
    if (!(el.textContent ?? "").trim()) return say("This element has no text. Use Edit HTML to add some.");
    const plain = isTextOnly(el);
    setEditing({ id: cfId(el)!, el, snapshot: el.innerHTML, plain, text: el.textContent ?? "", outline: [el.style.getPropertyValue("outline"), el.style.getPropertyPriority("outline")] });
    setMenu(null);
    // The editor draws its own (dashed) outline; the capture's focus ring would double it while typing.
    el.style.setProperty("outline", "none", "important");
    el.setAttribute("contenteditable", plain ? "plaintext-only" : "true");
    el.focus({ preventScroll: true });
    const sel = d.getSelection();
    sel?.selectAllChildren(el);
    setAnnounce("Editing text. Enter or Done to finish, Escape to cancel.");
  };

  /** Leave inline editing: no contenteditable, the element's own outline back. */
  const unedit = (e: NonNullable<typeof editing>) => {
    e.el.removeAttribute("contenteditable");
    if (e.outline[0]) e.el.style.setProperty("outline", e.outline[0], e.outline[1]);
    else e.el.style.removeProperty("outline");
    if (!e.el.getAttribute("style")) e.el.removeAttribute("style");
  };

  const finishEdit = () => {
    const e = editing;
    if (!e) return;
    setEditing(null);
    const el = e.el;
    unedit(e);
    if (e.plain) {
      const text = el.textContent ?? "";
      el.innerHTML = e.snapshot;
      if (text !== e.text) commit({ op: "TEXT", id: e.id, text }, { coalesce: false });
    } else {
      const html = el.innerHTML.replace(/\s(contenteditable|spellcheck)="[^"]*"/g, "");
      el.innerHTML = e.snapshot;
      if (html !== e.snapshot) commit({ op: "HTML", id: e.id, html }, { coalesce: false });
    }
    canvasEl()?.focus({ preventScroll: true });
  };

  const cancelEdit = () => {
    const e = editing;
    if (!e) return;
    setEditing(null);
    unedit(e);
    e.el.innerHTML = e.snapshot;
    bump();
    canvasEl()?.focus({ preventScroll: true });
  };

  /* ---------------------------------------------------------------- actions */
  const upload = async (file: File) => {
    try {
      return await api.uploadAsset(file);
    } catch (e) {
      say(e instanceof Error ? e.message : "Couldn't upload that file.");
      return null;
    }
  };

  const more = (a: MoreAction) => {
    const el = selEl;
    const sid = cfId(el);
    if (!el || !sid) return;
    if (a === "hide") commit({ op: "HIDE", id: sid, hidden: !el.hasAttribute(OP_ATTRS.hidden) }, { coalesce: false });
    else if (a === "blur") {
      if (localStorage.getItem(BLUR_WARNED)) setPanel("blur");
      else setConfirm({ kind: "blur" });
    } else if (a === "redact") {
      commit({ op: "REDACT", id: sid }, { coalesce: false });
      say("Redacted. The text is gone from this capture once you publish.", true);
    } else if (a === "duplicate") {
      let n = 1;
      while (docRef.current?.querySelector(`[data-cf="${CSS.escape(`${sid}-d${n}`)}"]`)) n++;
      const newId = `${sid}-d${n}`;
      commit({ op: "DUPLICATE", id: sid, newId }, { coalesce: false });
      setSelId(newId);
    } else if (a === "background") setPanel("background");
    else if (a === "scroll") setPanel("scroll");
    else if (a === "delete") {
      const parent = cfParent(el);
      commit({ op: "DELETE", id: sid }, { coalesce: false });
      setSelId(cfId(parent));
      say(`Deleted ${tagOf(el)}`, true);
    }
  };

  const advanced = (a: AdvancedAction) => {
    const el = selEl;
    if (a === "hover") {
      if (el) commit({ op: "FORCE_HOVER", id: cfId(el)!, on: !el.hasAttribute(OP_ATTRS.hover) }, { coalesce: false });
      return;
    }
    setPanel(a);
  };

  const openOverlay = () => {
    const layer = selEl && likelyOverlay(selEl);
    if (!layer) return;
    commit({ op: "OVERLAY", id: cfId(layer)!, on: true }, { coalesce: false });
    setSelId(null);
    say("Overlay opened: you can now click what’s behind it.");
  };

  const publishNow = async () => {
    if (!ops.length || busy) return;
    if (editing) finishEdit();
    setBusy("publish");
    try {
      if (!(await flush())) return;
      const n = await api.publish(id);
      setHist(emptyHistory());
      dirty.current = false;
      setSave("idle");
      keepView.current = docRef.current ? readScroll(docRef.current) : null;
      setBase(n);
      setCurrent(n);
      setPreview(null);
      say(`Published as version ${n}`);
      api.getEditState(id).then((s) => setVersions(s.versions), () => {});
    } catch (e) {
      if (e instanceof api.StaleDraftError) setStale(e.current);
      else say(e instanceof Error ? e.message : "Couldn't publish.");
    } finally {
      setBusy(null);
    }
  };

  /** Save as image: exactly what the canvas shows, unpublished changes included (or the version being looked at). */
  const saveImage = async () => {
    const d = docRef.current;
    if (!d) return;
    if (editing) finishEdit();
    const view = readScroll(d);
    if (preview !== null) return setLook({ view, version: preview });
    if (!(await flush())) return;
    setLook(hist.current.ops.length ? { view, draft: true } : { view, version: base });
  };

  const discardNow = async () => {
    setConfirm(null);
    setBusy("discard");
    try {
      clearTimeout(timer.current);
      if (inflight.current) await inflight.current;
      await api.deleteDraft(id);
      dirty.current = false;
      setHist(emptyHistory());
      setSave("idle");
      if (base !== current) setBase(current);
      else rebuild();
      say("Changes discarded");
    } catch (e) {
      say(e instanceof Error ? e.message : "Couldn't discard.");
    } finally {
      setBusy(null);
    }
  };

  const restoreNow = async (n: number) => {
    setConfirm(null);
    setBusy("restore");
    try {
      if (hist.current.ops.length) {
        clearTimeout(timer.current);
        if (inflight.current) await inflight.current;
        await api.deleteDraft(id);
        dirty.current = false;
        setHist(emptyHistory());
      }
      const v = await api.restoreVersion(id, n);
      setSave("idle");
      setPreview(null);
      setBase(v);
      setCurrent(v);
      setSelId(null);
      say(`Version ${n} restored as version ${v}`);
      api.getEditState(id).then((s) => setVersions(s.versions), () => {});
    } catch (e) {
      say(e instanceof Error ? e.message : "Couldn't restore.");
    } finally {
      setBusy(null);
    }
  };

  /** A 409: someone recaptured or restored. Keep the edits on the new version, or drop them. */
  const rebase = (keep: boolean) => {
    const to = stale!;
    setStale(null);
    if (!keep) {
      dirty.current = false;
      setHist(emptyHistory());
      void api.deleteDraft(id).catch(() => {});
      setSave("idle");
    }
    setCurrent(to);
    setBase(to);
    if (keep) scheduleSave();
    api.getEditState(id).then((s) => setVersions(s.versions), () => {});
  };

  const leave = async (href: string) => {
    if (editing) finishEdit();
    await flush();
    router.push(href);
  };

  /* ---------------------------------------------------------------- keyboard */
  const keys = useRef<(e: KeyboardEvent, fromFrame: boolean) => void>(() => {});
  keys.current = (e, fromFrame) => {
    const k = e.key.toLowerCase();
    const modKey = e.ctrlKey || e.metaKey;
    if (editing && fromFrame) {
      if (e.key === "Escape") (e.preventDefault(), cancelEdit());
      else if (e.key === "Enter" && !e.shiftKey && editing.plain) (e.preventDefault(), finishEdit());
      return;
    }
    const t = (fromFrame ? null : (e.target as HTMLElement)) ?? null;
    const typing = !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    if (modKey && k === "f") {
      e.preventDefault();
      if (editing) finishEdit();
      setPanel("find");
      return;
    }
    if (typing || confirm || document.querySelector("dialog[open]")) return;
    if (modKey && ((k === "z" && e.shiftKey) || k === "y")) return (e.preventDefault(), redo());
    if (modKey && k === "z") return (e.preventDefault(), undo());
    if (modKey || e.altKey) return;
    if (e.key === "Escape") {
      if (picking) return (e.preventDefault(), setPicking(null));
      if (menu || topMenu) return;
      if (selId) return (e.preventDefault(), select(null));
      return;
    }
    // Arrow keys and Enter act on the canvas only when the keyboard isn't in a panel, the tree or a toolbar.
    const inUi = !!t && !!t.closest("[data-editor-panel],[role=tree],[role=toolbar],[role=menu],header,nav,dialog");
    if (inUi || preview !== null) return;
    const dir = ({ ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" } as const)[e.key as "ArrowUp"];
    if (dir) {
      e.preventDefault();
      traverse(dir);
    } else if (e.key === "Enter" && selEl && (!t || t.matches("[data-canvas], body"))) {
      e.preventDefault();
      startEdit();
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e, false);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  /* ---------------------------------------------------------------- render */
  const readOnly = preview !== null || !loaded || stale !== null;
  const frameSrc = api.renderUrl(id, preview ?? base);
  const parent = selEl ? cfParent(selEl) : null;
  const child = selEl && !isTextOnly(selEl) ? cfChildren(selEl)[0] : undefined;
  const overlayHint = !!selEl && !!likelyOverlay(selEl) && !likelyOverlay(selEl)!.hasAttribute(OP_ATTRS.overlay);

  const textStyle = editing
    ? (() => {
        const cs = editing.el.ownerDocument.defaultView!.getComputedStyle(editing.el);
        return { size: parseFloat(cs.fontSize) || 16, bold: Number(cs.fontWeight) >= 600, italic: cs.fontStyle === "italic", underline: cs.textDecorationLine.includes("underline"), color: colorHex(editing.el, "color"), background: colorHex(editing.el, "backgroundColor") };
      })()
    : null;

  const toolbar =
    !selEl || readOnly || picking ? null : editing && textStyle ? () => (
      <TextBar
        style={textStyle}
        onStyle={(property, value) => commit({ op: "STYLE", id: editing.id, set: [{ property, value }] })}
        onHtml={() => (finishEdit(), setPanel("html"))}
        onDone={finishEdit}
      />
    ) : (flip: boolean) => (
      <Toolbar
        el={selEl}
        isImage={isImage(selEl)}
        canEditText={isField(selEl) || !!(selEl.textContent ?? "").trim()}
        menu={menu}
        setMenu={setMenu}
        overlayHint={overlayHint}
        hasParent={!!parent}
        hasChild={!!child}
        onEditText={startEdit}
        onReplaceImage={() => imageInput.current?.click()}
        onHtml={() => setPanel("html")}
        onMore={more}
        onAdvanced={advanced}
        onParent={() => parent && select(parent, { scroll: true })}
        onChild={() => child && select(child, { scroll: true })}
        onOpenOverlay={openOverlay}
        flip={flip}
      />
    );

  const ctx: PanelCtx | null = doc
    ? {
        doc,
        el: selEl,
        rev,
        commit,
        toast: (m) => say(m),
        upload,
        pick: (prompt, onPick) => setPicking({ prompt, onPick }),
        select: (el) => select(el, { scroll: true }),
        close: () => (setPanel(null), canvasEl()?.focus({ preventScroll: true })),
      }
    : null;

  const panelKey = `${panel}:${selId ?? ""}`;
  const sidePanel =
    panel === "versions" ? (
      <VersionsPanel versions={versions} current={current} draftEdits={ops.length} preview={preview} busy={!!busy} onPreview={(n) => (setPreview(n), setSelId(null))} onRestore={(n) => (ops.length ? setConfirm({ kind: "restore", n }) : restoreNow(n))} onClose={() => (setPanel(null), setPreview(null))} />
    ) : ctx && panel && preview === null ? (
      panel === "html" || panel === "style" ? (
        <HtmlPanel key={panelKey} ctx={ctx} tab={panel === "style" ? "style" : "html"} />
      ) : panel === "find" ? (
        <FindPanel key="find" ctx={ctx} />
      ) : panel === "blur" ? (
        <BlurPanel key={panelKey} ctx={ctx} onRedact={() => (setPanel(null), more("redact"))} />
      ) : panel === "background" ? (
        <BackgroundPanel key={panelKey} ctx={ctx} />
      ) : panel === "scroll" ? (
        <ScrollPanel key={panelKey} ctx={ctx} />
      ) : panel === "uptodate" ? (
        <UpToDatePanel key={panelKey} ctx={ctx} />
      ) : panel === "tether" || panel === "sync" ? (
        <PickPanel key={panelKey} ctx={ctx} kind={panel} />
      ) : panel === "animate" ? (
        <AnimatePanel key={panelKey} ctx={ctx} />
      ) : panel === "embed" ? (
        <EmbedPanel key={panelKey} ctx={ctx} />
      ) : panel === "overlay" ? (
        <OverlayPanel key={panelKey} ctx={ctx} />
      ) : null
    ) : null;

  return (
    <div className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[56px_minmax(0,1fr)] overflow-hidden bg-canvas text-ink">
      <TopBar
        capture={capture}
        selected={selEl}
        mod={mod}
        save={save}
        edits={ops.length}
        canUndo={ops.length > 0 && !editing && !readOnly}
        canRedo={hist.current.redo.length > 0 && !editing && !readOnly}
        onUndo={undo}
        onRedo={redo}
        busy={busy}
        menu={topMenu}
        setMenu={setTopMenu}
        versionsOpen={panel === "versions"}
        onBack={() => leave(`/captures/${capture.collectionId}/${id}`)}
        onVersions={() => setPanel(panel === "versions" ? null : "versions")}
        onShortcuts={() => setConfirm({ kind: "shortcuts" })}
        onReselect={() => setConfirm({ kind: "reselect" })}
        onRecapture={() => leave(`/captures/${capture.collectionId}/capture?recapture=${id}`)}
        onManage={() => leave(`/captures/${capture.collectionId}`)}
        onSaveImage={saveImage}
        canSaveImage={!!doc && loaded && stale === null}
        onPublish={publishNow}
        onDiscard={() => setConfirm({ kind: "discard" })}
        onRetry={() => void flush()}
      />

      <main className="relative flex min-h-0">
        <div className="flex min-w-0 flex-1 flex-col">
          {preview !== null && (
            <div role="status" className="flex shrink-0 items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-[13px] text-amber-950">
              <History size={15} aria-hidden="true" />
              <span className="flex-1">
                Viewing <strong>version {preview}</strong>{preview === current ? " (current)" : ""}. It can’t be edited here.
              </span>
              {preview !== current && (
                <button type="button" className="btn-ghost h-8 border border-amber-300 bg-white" disabled={!!busy} onClick={() => (ops.length ? setConfirm({ kind: "restore", n: preview }) : restoreNow(preview))}>
                  Restore this version
                </button>
              )}
              <button type="button" className="btn-primary h-8" onClick={() => setPreview(null)}>
                Back to editing
              </button>
            </div>
          )}
          <Canvas
            src={frameSrc}
            viewport={capture.viewport}
            title={`Capture: ${capture.name}`}
            selected={selEl}
            hovered={readOnly ? null : hoverEl}
            editing={editing?.el ?? null}
            picking={picking?.prompt ?? null}
            readOnly={readOnly}
            onReady={onReady}
            onHover={(el) => setHoverEl(el)}
            onPick={onPick}
            onFrameKey={(e) => keys.current(e, true)}
            toolbar={toolbar}
            label={`Capture canvas: ${capture.name}. Arrow keys move the selection through the page’s elements: up to the parent, down to the first child, left and right to siblings. Enter edits text, Escape deselects.`}
          />
          {tree && doc && (
            <section aria-label="Elements" className="flex h-[38%] min-h-[160px] shrink-0 flex-col border-t border-line bg-white">
              <ElementTree doc={doc} rev={rev} selected={selEl} onSelect={(el) => select(el, { scroll: true })} onHover={(el) => setHoverEl(el)} />
            </section>
          )}
          <BottomBar selected={selEl} onSelect={(el) => select(el, { scroll: true })} onHover={(el) => setHoverEl(el)} onFind={() => setPanel("find")} treeOpen={tree} onToggleTree={() => setTree((t) => !t)} mod={mod} />
        </div>
        {sidePanel && <div className="flex w-[340px] shrink-0 flex-col max-lg:w-0">{sidePanel}</div>}
      </main>

      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          const sid = cfId(selEl);
          if (!f || !sid) return;
          const up = await upload(f);
          if (up) commit({ op: "IMAGE", id: sid, sha256: up.sha256, mime: up.mime }, { coalesce: false });
        }}
      />

      <p className="sr-only" aria-live="polite">
        {announce}
      </p>

      {toast && (
        <div role="status" className="fixed bottom-16 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl bg-ink py-2 pr-2 pl-4 text-[13px] text-white shadow-xl">
          {toast.msg}
          {toast.undo ? (
            <button type="button" className="rounded-lg bg-white/15 px-2.5 py-1 text-[12.5px] font-semibold hover:bg-white/25" onClick={() => (undo(), setToast(null))}>
              Undo
            </button>
          ) : (
            <span className="w-2" />
          )}
        </div>
      )}

      <AnimatePresence>{look && <SaveAsImageDialog captureId={id} look={look} {...image} onClose={() => setLook(null)} />}</AnimatePresence>

      {confirm?.kind === "discard" && (
        <Dialog
          title="Discard your changes?"
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button type="button" className="btn-ghost h-9 border border-line" onClick={() => setConfirm(null)} autoFocus>Keep editing</button>
              <button type="button" className="btn h-9 bg-red-600 text-white hover:bg-red-700" onClick={discardNow}>Discard {ops.length} change{ops.length === 1 ? "" : "s"}</button>
            </>
          }
        >
          <p>The capture goes back to version {current}. This can’t be undone.</p>
        </Dialog>
      )}
      {confirm?.kind === "restore" && (
        <Dialog
          title={`Restore version ${confirm.n}?`}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button type="button" className="btn-ghost h-9 border border-line" onClick={() => setConfirm(null)} autoFocus>Cancel</button>
              <button type="button" className="btn-primary h-9" onClick={() => restoreNow(confirm.n)}>Discard changes and restore</button>
            </>
          }
        >
          <p>You have {ops.length} unpublished change{ops.length === 1 ? "" : "s"}. Restoring version {confirm.n} discards them.</p>
        </Dialog>
      )}
      {confirm?.kind === "blur" && (
        <Dialog
          title="Blur keeps the text"
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button type="button" className="btn-ghost h-9 border border-line" onClick={() => (localStorage.setItem(BLUR_WARNED, "1"), setConfirm(null), more("redact"))}>Redact instead</button>
              <button type="button" className="btn-primary h-9" autoFocus onClick={() => (localStorage.setItem(BLUR_WARNED, "1"), setConfirm(null), setPanel("blur"))}>Blur anyway</button>
            </>
          }
        >
          <p>Blur only changes how it looks. The text is still in the capture, and anyone who opens it can read it.</p>
          <p>To remove names, emails or numbers for good, <strong>redact</strong> them instead: the text is replaced by blocks of the same width.</p>
        </Dialog>
      )}
      {confirm?.kind === "shortcuts" && (
        <Dialog title="Keyboard shortcuts" onClose={() => setConfirm(null)} footer={<button type="button" className="btn-primary h-9" autoFocus onClick={() => setConfirm(null)}>Done</button>}>
          <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2">
            {(
              [
                ["Select parent / first child", "↑ / ↓"],
                ["Previous / next sibling", "← / →"],
                ["Edit text", "Enter"],
                ["Deselect, cancel", "Esc"],
                ["Find and replace", `${mod} F`],
                ["Undo", `${mod} Z`],
                ["Redo", mod === "⌘" ? "⌘ ⇧ Z" : "Ctrl Y"],
              ] as const
            ).map(([a, k]) => (
              <div key={a} className="contents">
                <dt>{a}</dt>
                <dd><Kbd>{k}</Kbd></dd>
              </div>
            ))}
          </dl>
        </Dialog>
      )}
      {confirm?.kind === "reselect" && (
        <Dialog title="Reselect capture" onClose={() => setConfirm(null)} footer={<button type="button" className="btn-ghost h-9 border border-line" autoFocus onClick={() => setConfirm(null)}>Cancel</button>}>
          <p>Edit another screen in “{capture.collectionName}”. Your changes here stay in their draft.</p>
          <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
            {captures.map((c) => (
              <li key={c.id}>
                <button type="button" disabled={c.id === id} onClick={() => (setConfirm(null), leave(`/captures/${capture.collectionId}/${c.id}/edit`))} className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-black/[0.04] disabled:bg-accent/[0.06]">
                  <span className="grid size-7 shrink-0 place-items-center rounded-md bg-canvas text-[12px] font-semibold text-ink-2">{c.position}</span>
                  <span className="min-w-0 flex-1 truncate text-ink">{c.name}</span>
                  {c.id === id && <span className="text-[12px] text-ink-3">Editing</span>}
                </button>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
      {stale !== null && (
        <Dialog
          title="This capture has a newer version"
          onClose={() => {}}
          footer={
            <>
              <button type="button" className="btn-ghost h-9 border border-line" onClick={() => rebase(false)}>Discard my changes</button>
              <button type="button" className="btn-primary h-9" autoFocus onClick={() => rebase(true)}>Apply my changes to version {stale}</button>
            </>
          }
        >
          <p>
            Version {stale} was made after you started editing (a recapture, or a restore somewhere else). Your {ops.length} change{ops.length === 1 ? " was" : "s were"} made on version {base}.
          </p>
          <p>Apply them to version {stale}: changes to elements that are no longer there are skipped.</p>
        </Dialog>
      )}
    </div>
  );
}

/* ================================================================== the top bar */

function TopBar({
  capture,
  selected,
  mod,
  save,
  edits,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  busy,
  menu,
  setMenu,
  versionsOpen,
  onBack,
  onVersions,
  onShortcuts,
  onReselect,
  onRecapture,
  onManage,
  onSaveImage,
  canSaveImage,
  onPublish,
  onDiscard,
  onRetry,
}: {
  onSaveImage: () => void;
  canSaveImage: boolean;
  capture: EditorCapture;
  selected: HTMLElement | null;
  mod: string;
  save: SaveState;
  edits: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  busy: "publish" | "discard" | "restore" | null;
  menu: "options" | "swap" | null;
  setMenu: (m: "options" | "swap" | null) => void;
  versionsOpen: boolean;
  onBack: () => void;
  onVersions: () => void;
  onShortcuts: () => void;
  onReselect: () => void;
  onRecapture: () => void;
  onManage: () => void;
  onPublish: () => void;
  onDiscard: () => void;
  onRetry: () => void;
}) {
  const optBtn = useRef<HTMLButtonElement>(null);
  const optRef = useRef<HTMLDivElement>(null);
  const swapBtn = useRef<HTMLButtonElement>(null);
  const swapRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setMenu(null), [setMenu]);
  useMenu(menu === "options", close, optRef, optBtn);
  useMenu(menu === "swap", close, swapRef, swapBtn);
  const status =
    save === "saving" ? <><Loader2 size={13} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Saving…</>
    : save === "dirty" ? <><span className="size-2 rounded-full bg-amber-400" aria-hidden="true" /> Unsaved</>
    : save === "error" ? (
      <button type="button" className="flex items-center gap-1.5 text-red-700 underline-offset-2 hover:underline" onClick={onRetry}>
        <CloudOff size={13} aria-hidden="true" /> Couldn’t save · Retry
      </button>
    )
    : save === "saved" && edits ? <><Check size={13} className="text-emerald-600" aria-hidden="true" /> Draft saved</>
    : null;

  return (
    <header className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-line bg-white px-3 max-xl:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex min-w-0 items-center gap-1.5">
        <button type="button" className="btn-ghost shrink-0 px-2" onClick={onBack} aria-label="Back to the capture" title="Back to the capture">
          <ArrowLeft size={17} />
        </button>
        <div className="min-w-0 max-md:hidden">
          <p className="truncate text-[11.5px] leading-tight text-ink-3">{capture.collectionName}</p>
          <h1 className="truncate text-[14px] leading-tight font-semibold tracking-tight">{capture.name}</h1>
        </div>
        <div className="ml-1 flex shrink-0 items-center">
          <button type="button" className="btn-ghost h-8 px-2" aria-label="Undo" title={`Undo (${mod}+Z)`} disabled={!canUndo} onClick={onUndo}>
            <Undo2 size={16} />
          </button>
          <button type="button" className="btn-ghost h-8 px-2" aria-label="Redo" title={mod === "⌘" ? "Redo (⌘+Shift+Z)" : "Redo (Ctrl+Y)"} disabled={!canRedo} onClick={onRedo}>
            <Redo2 size={16} />
          </button>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 px-1 text-[12.5px] whitespace-nowrap text-ink-3 max-lg:sr-only" role="status">{status}</span>
      </div>

      {/* Center: what's selected, or the search hint. */}
      <div className="max-xl:hidden">
        {selected ? (
          <span className="rounded-lg bg-canvas px-2.5 py-1 text-[12.5px] whitespace-nowrap text-ink-2">
            Selected: <code className="font-mono font-semibold text-[#1d4fd0]">{tagOf(selected)}</code>
          </span>
        ) : (
          <span className="flex items-center gap-1.5 text-[12.5px] whitespace-nowrap text-ink-3">
            <Kbd>{mod} F</Kbd> to search
          </span>
        )}
      </div>

      <div className="flex min-w-0 items-center justify-end gap-1">
        <div className="relative">
          <button ref={optBtn} type="button" className="btn-ghost h-8 px-2" aria-haspopup="menu" aria-expanded={menu === "options"} aria-label="Capture options" title="Capture options" onClick={() => setMenu(menu === "options" ? null : "options")}>
            <Ellipsis size={17} />
          </button>
          {menu === "options" && (
            <div ref={optRef} role="menu" aria-label="Capture options" className={`absolute top-10 right-0 w-60 ${menuBox}`}>
              <p className={menuHeading} role="presentation">Capture</p>
              <MenuItem icon={<History size={15} />} label="Versions" onSelect={() => (setMenu(null), onVersions())} />
              <p className={menuHeading} role="presentation">Help</p>
              <MenuItem icon={<Keyboard size={15} />} label="Keyboard shortcuts" onSelect={() => (setMenu(null), onShortcuts())} />
              <a role="menuitem" href="/help" target="_blank" rel="noopener" className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-ink-2 hover:bg-black/[0.04] focus:bg-black/[0.04] focus:outline-none" onClick={() => setMenu(null)}>
                <CircleHelp size={15} aria-hidden="true" /> Help center<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          )}
        </div>
        <div className="relative">
          <button ref={swapBtn} type="button" className="btn-ghost h-8 gap-1 px-2.5 max-2xl:px-2" aria-haspopup="menu" aria-expanded={menu === "swap"} onClick={() => setMenu(menu === "swap" ? null : "swap")} aria-label="Swap capture" title="Swap capture">
            <ArrowLeftRight size={15} aria-hidden="true" /> <span className="whitespace-nowrap max-2xl:hidden">Swap capture</span> <ChevronDown size={14} aria-hidden="true" />
          </button>
          {menu === "swap" && (
            <div ref={swapRef} role="menu" aria-label="Swap capture" className={`absolute top-10 right-0 w-60 ${menuBox}`}>
              <MenuItem icon={<Replace size={15} />} label="Reselect capture" onSelect={() => (setMenu(null), onReselect())} />
              <MenuItem icon={<RefreshCw size={15} />} label="Recapture" title="Take this screen again; its edits carry over" onSelect={() => (setMenu(null), onRecapture())} />
              <MenuItem icon={<ArrowLeftRight size={15} />} label="Manage all captures" onSelect={() => (setMenu(null), onManage())} />
            </div>
          )}
        </div>
        <button type="button" className="btn-ghost h-8 px-2.5 max-2xl:px-2" aria-pressed={versionsOpen} onClick={onVersions} aria-label="View changes" title="View changes: versions of this capture">
          <History size={15} aria-hidden="true" /> <span className="whitespace-nowrap max-2xl:hidden">View changes</span>
        </button>
        <button type="button" className="btn-ghost h-8 px-2.5 max-2xl:px-2" disabled={!canSaveImage} onClick={onSaveImage} aria-label="Save as image" title="Save exactly what the capture shows now to the image library">
          <ImageDown size={15} aria-hidden="true" /> <span className="whitespace-nowrap max-2xl:hidden">Save as image</span>
        </button>
        <span className="mx-1 h-6 w-px bg-line" aria-hidden="true" />
        <button type="button" className="btn-ghost h-8 border border-line px-3 max-lg:px-2" disabled={!edits || !!busy} onClick={onDiscard} aria-label="Discard changes">
          <span className="max-2xl:hidden">Discard changes</span>
          <span className="2xl:hidden">Discard</span>
        </button>
        <button type="button" className="btn-primary h-8 px-3" disabled={!edits || !!busy} onClick={onPublish} aria-label={edits ? `Publish changes (${edits})` : "Publish changes"}>
          {busy === "publish" ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          <span className="whitespace-nowrap max-2xl:hidden">Publish changes</span>
          <span className="2xl:hidden">Publish</span>
          {edits > 0 && <span className="rounded-full bg-white/20 px-1.5 text-[11.5px]">{edits}</span>}
        </button>
      </div>
    </header>
  );
}
