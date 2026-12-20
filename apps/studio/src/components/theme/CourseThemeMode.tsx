"use client";

import type { Y } from "@carmia/collab";
import type { ThemeTokens } from "@carmia/design";
import type { BlockDefaults, Course } from "@carmia/schema";
import { ArrowLeft, Blocks, BookOpen, Image as ImageIcon, Menu, Palette, PanelTop, Shapes, Type, Undo2 } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimationSettings, BlockDefaultsSettings, CoverSettings, HeaderSettings, MicroLearnerSettings, NavigationSettings, Seg, TitleSlideSettings, useDesign } from "../editor/design-sections";
import { useThemeChoice, type KitOption } from "../editor/ThemePicker";
import { ColorsSection } from "./ColorsSection";
import { FontsSection } from "./FontsSection";
import { DeviceSwitch, PlayerPreview, type Device, type PreviewPage } from "./PlayerPreview";
import { StyleSection } from "./StyleSection";

type SectionId = "style" | "colors" | "fonts" | "cover" | "navigation" | "headers" | "blocks";
interface SectionDef {
  id: SectionId;
  label: string;
  icon: ReactNode;
  /** The page the preview shows while this section is open. */
  page: PreviewPage;
}

/**
 * Theme mode (Rise's full-screen Theme): sections on the left, the real player on the right showing the
 * course as learners see it, on a desktop, tablet or phone. Every change applies at once and is saved
 * like any edit; Discard changes takes the course back to how it was when Theme mode opened.
 */
export function CourseThemeMode({ doc, course, theme, kits, undo, lessonId, set, setBlockDefaults, onClose, onError, canManageKits }: {
  doc: Y.Doc;
  course: Course;
  theme: ThemeTokens;
  kits: KitOption[];
  undo: Y.UndoManager | null;
  lessonId: string;
  set: (patch: Record<string, unknown>) => void;
  setBlockDefaults: (defaults: BlockDefaults, applyTo?: string[]) => void;
  onClose: () => void;
  onError: (e: unknown) => void;
  canManageKits: boolean;
}) {
  const d = useDesign(course, theme, set, setBlockDefaults);
  const { micro, deck } = d;
  const hasCover = !micro && course.cover.enabled;
  const sections: SectionDef[] = [
    { id: "style", label: "Themes and kits", icon: <Shapes size={17} />, page: hasCover ? "cover" : "lesson" },
    { id: "colors", label: "Colors", icon: <Palette size={17} />, page: "lesson" },
    { id: "fonts", label: "Fonts", icon: <Type size={17} />, page: "lesson" },
    ...(micro ? [] : [{ id: "cover" as const, label: deck ? "Title slide" : "Cover page", icon: <ImageIcon size={17} />, page: "cover" as const }]),
    ...(micro || deck ? [] : [{ id: "navigation" as const, label: "Navigation", icon: <Menu size={17} />, page: "lesson" as const }]),
    { id: "headers", label: micro ? "Page header" : "Lesson headers", icon: <PanelTop size={17} />, page: "lesson" },
    { id: "blocks", label: "Blocks", icon: <Blocks size={17} />, page: "lesson" },
  ];
  const [active, setActive] = useState<SectionId>("style");
  const [page, setPage] = useState<PreviewPage>(sections[0]!.page);
  const [device, setDevice] = useState<Device>(() => (typeof window !== "undefined" && window.innerWidth < 640 ? "phone" : "desktop"));
  const [landscape, setLandscape] = useState(false);
  const [pane, setPane] = useState<"edit" | "preview">("edit");
  const { busy, applyKit, applyPreset } = useThemeChoice(doc, onError);
  const locks = course.theme.kit?.locks ?? [];
  const kitLocked = locks.length > 0;
  // Discard: undo this session's own changes (co-editors' changes are never undone).
  const start = useRef(undo?.undoStack.length ?? 0);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (!undo) return;
    const on = () => setChanged(undo.undoStack.length > start.current);
    undo.on("stack-item-added", on);
    undo.on("stack-item-popped", on);
    return () => {
      undo.off("stack-item-added", on);
      undo.off("stack-item-popped", on);
    };
  }, [undo]);
  const discard = () => {
    if (!undo) return;
    undo.stopCapturing();
    while (undo.undoStack.length > start.current) undo.undo();
  };

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('[role="dialog"][aria-label^="Choose"]')) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const open = (s: SectionDef) => {
    setActive(s.id);
    if (s.page === "cover" ? hasCover || deck : true) setPage(s.page === "cover" && !hasCover && !deck ? "lesson" : s.page);
  };
  const current = sections.find((s) => s.id === active) ?? sections[0]!;

  const body = (() => {
    switch (active) {
      case "style":
        return <StyleSection theme={course.theme} kits={kits} busy={busy} locked={kitLocked} onKit={(id) => void applyKit(id)} onPreset={(id) => applyPreset(id, course.theme)} canManageKits={canManageKits} />;
      case "colors":
        return <ColorsSection theme={course.theme} tokens={theme} at={d.at} locked={locks.includes("colors")} modeLocked={locks.includes("mode")} />;
      case "fonts":
        return <FontsSection theme={course.theme} tokens={theme} set={set} at={d.at} locked={locks.includes("typography")} onError={onError} />;
      case "cover":
        return deck ? <TitleSlideSettings d={d} /> : <CoverSettings d={d} />;
      case "navigation":
        return <NavigationSettings d={d} />;
      case "headers":
        return <HeaderSettings d={d} />;
      case "blocks":
        return (
          <div className="space-y-5">
            <AnimationSettings d={d} />
            {micro && <MicroLearnerSettings d={d} />}
            <Seg label="Corners" value={course.theme.brand.shape ?? theme.shape} onChange={(v) => !locks.includes("shape") && d.at(["theme", "brand", "shape"], v)} options={[{ id: "sharp", label: "Sharp" }, { id: "soft", label: "Soft" }, { id: "round", label: "Round" }]} />
            <Seg label="Motion" value={course.theme.motion ?? theme.preset.motion} onChange={(v) => !locks.includes("motion") && d.at(["theme", "motion"], v)} options={[{ id: "calm", label: "Calm" }, { id: "crisp", label: "Crisp" }, { id: "playful", label: "Playful" }, { id: "cinematic", label: "Cinematic" }]} />
            <div className="space-y-2 border-t border-line pt-4">
              <h3 className="text-[13px] font-bold">Block defaults</h3>
              <p className="text-[12px] leading-snug text-ink-3">How new blocks of a type start: their variant, background, width and spacing.</p>
              <BlockDefaultsSettings d={d} />
            </div>
          </div>
        );
    }
  })();

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-labelledby="theme-mode-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="fixed inset-0 z-50 grid grid-rows-[56px_auto_minmax(0,1fr)] bg-canvas md:grid-rows-[56px_minmax(0,1fr)]"
    >
      <header className="flex min-w-0 items-center gap-2 border-b border-line bg-white px-3 sm:px-4">
        <button type="button" className="btn-ghost h-9 px-2" onClick={onClose} aria-label="Back to the editor" title="Back to the editor (Esc)">
          <ArrowLeft size={17} />
        </button>
        <div className="min-w-0 flex-1">
          <h2 id="theme-mode-title" ref={heading} tabIndex={-1} className="text-[15px] leading-tight font-bold outline-none">
            Theme
          </h2>
          <p className="truncate text-[12px] text-ink-3">{course.title}</p>
        </div>
        <span className="hidden items-center gap-1.5 text-[12px] text-ink-3 sm:flex" role="status">
          <span className="size-2 rounded-full bg-emerald-500" aria-hidden /> Changes save as you go
        </span>
        <button type="button" className="btn-ghost h-9 px-2.5 text-[13px]" disabled={!changed} onClick={discard} title="Undo every change made since Theme mode opened">
          <Undo2 size={15} /> <span className="max-sm:sr-only">Discard changes</span>
        </button>
        <button type="button" className="btn-primary h-9" onClick={onClose}>
          Done
        </button>
      </header>

      {/* Phones: settings or preview, one at a time. */}
      <div role="tablist" aria-label="Theme view" className="flex gap-1 border-b border-line bg-white px-3 py-2 md:hidden">
        {(["edit", "preview"] as const).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={pane === p} onClick={() => setPane(p)} className={`h-9 flex-1 rounded-lg text-[14px] font-semibold ${pane === p ? "bg-accent text-white" : "text-ink-2 hover:bg-black/[0.04]"}`}>
            {p === "edit" ? "Settings" : "Preview"}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 grid-cols-1 md:grid-cols-[minmax(0,456px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,500px)_minmax(0,1fr)]">
        <div className={`min-h-0 grid-cols-[88px_minmax(0,1fr)] border-line bg-white md:grid md:border-r ${pane === "edit" ? "grid max-md:grid-cols-1 max-md:grid-rows-[auto_minmax(0,1fr)]" : "hidden"}`}>
          <nav aria-label="Theme sections" className="min-h-0 overflow-x-auto border-line max-md:border-b md:overflow-y-auto md:border-r">
            <ul className="flex gap-1 p-2 md:flex-col">
              {sections.map((s) => (
                <li key={s.id} className="shrink-0">
                  <button
                    type="button"
                    aria-current={active === s.id ? "true" : undefined}
                    onClick={() => open(s)}
                    className={`flex w-full flex-col items-center gap-1 rounded-lg px-1.5 py-2 text-center text-[11px] leading-tight font-semibold transition max-md:flex-row max-md:px-3 max-md:text-[12.5px] ${active === s.id ? "bg-accent/10 text-accent" : "text-ink-2 hover:bg-black/[0.04] hover:text-ink"}`}
                  >
                    <span aria-hidden>{s.icon}</span>
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <section aria-labelledby="theme-section-title" className="min-h-0 overflow-y-auto">
            <div className="sticky top-0 z-10 border-b border-line bg-white/95 px-5 py-3 backdrop-blur">
              <h3 id="theme-section-title" className="text-[15px] font-bold">
                {current.label}
              </h3>
            </div>
            <div className="space-y-4 px-5 py-5">{body}</div>
          </section>
        </div>

        <div className={`min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] md:grid ${pane === "preview" ? "grid" : "hidden"}`}>
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-white/70 px-4 py-2 backdrop-blur">
            {!micro && (
              <div role="radiogroup" aria-label="Preview page" className="flex rounded-lg bg-black/[0.05] p-0.5">
                {(["cover", "lesson"] as const).map((p) => (
                  <button key={p} type="button" role="radio" aria-checked={page === p} disabled={p === "cover" && !hasCover && !deck} onClick={() => setPage(p)} className={`flex h-8 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-semibold transition disabled:opacity-40 ${page === p ? "bg-white text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`}>
                    {p === "cover" ? <ImageIcon size={14} aria-hidden /> : <BookOpen size={14} aria-hidden />} {p === "cover" ? (deck ? "Title slide" : "Cover") : deck ? "Slides" : "Lesson"}
                  </button>
                ))}
              </div>
            )}
            <span className="hidden text-[12px] text-ink-3 lg:inline">Live: the course as learners see it</span>
            <div className="ml-auto">
              <DeviceSwitch device={device} onDevice={setDevice} landscape={landscape} onLandscape={setLandscape} />
            </div>
          </div>
          <div className="min-h-0 p-3 sm:p-5">
            <PlayerPreview course={course} device={device} landscape={landscape} page={deck && page === "lesson" ? "lesson" : page} lessonId={lessonId} title="Theme preview" />
          </div>
        </div>
      </div>
    </motion.div>
  );
}
