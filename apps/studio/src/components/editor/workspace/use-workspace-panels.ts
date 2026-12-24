"use client";

/** Which of the editor's side panels, lesson drawer and dialogs are open, and the rules for switching between them. */
import { useCallback, useEffect, useState } from "react";

/** Modal dialogs and full-screen overlays (each opens and closes on its own). */
type DialogName = "preview" | "themeMode" | "find" | "altText" | "snapshots" | "sources" | "people" | "review" | "lms" | "shareLink" | "lti" | "translate" | "scenarioMap" | "canvasEditor";

export function useDialogs(initial: Partial<Record<DialogName, boolean>>) {
  const [open, setOpen] = useState(initial);
  const set = useCallback((name: DialogName, value: boolean) => setOpen((s) => (!!s[name] === value ? s : { ...s, [name]: value })), []);
  const show = useCallback((name: DialogName) => set(name, true), [set]);
  const hide = useCallback((name: DialogName) => set(name, false), [set]);
  const is = (name: DialogName) => !!open[name];
  return { is, show, hide };
}
export type Dialogs = ReturnType<typeof useDialogs>;

/**
 * The side panels (Settings, Design, Check, Comments, Images) and, on narrow windows, the lesson drawer.
 * Check and Comments are exclusive; Design closes both; Images closes the others.
 */
export function useSidePanels({ openSettingsOnSelect, startWithComments, wide, selectedId, lessonId, view }: { openSettingsOnSelect: boolean; startWithComments: boolean; wide: boolean; selectedId: string | null; lessonId: string | null; view: string }) {
  const [inspector, setInspector] = useState(openSettingsOnSelect);
  const [designOpen, setDesignOpen] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(startWithComments);
  const [imagesOpen, setImagesOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);

  // With "open settings on select" off (or on a narrow window, where the panel would cover
  // the canvas), each new selection starts with the panel closed.
  useEffect(() => {
    if (!openSettingsOnSelect || !wide) setInspector(false);
  }, [selectedId, openSettingsOnSelect, wide]);
  useEffect(() => setOutlineOpen(false), [lessonId, view]);
  useEffect(() => {
    if (!outlineOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOutlineOpen(false);
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [outlineOpen]);

  const openSettings = useCallback(() => setInspector(true), []);
  return {
    inspector,
    setInspector,
    openSettings,
    designOpen,
    setDesignOpen,
    checkOpen,
    setCheckOpen,
    commentsOpen,
    setCommentsOpen,
    imagesOpen,
    setImagesOpen,
    outlineOpen,
    setOutlineOpen,
    toggleDesign: () => (setDesignOpen((o) => !o), setCheckOpen(false), setCommentsOpen(false)),
    toggleCheck: () => (setCheckOpen((o) => !o), setCommentsOpen(false)),
    toggleComments: () => (setCommentsOpen((o) => !o), setCheckOpen(false)),
    openImages: () => (setImagesOpen(true), setDesignOpen(false), setCommentsOpen(false), setCheckOpen(false)),
    /** The narrow-window backdrop: close the drawer and every panel. */
    closeAll: () => (setOutlineOpen(false), setInspector(false), setDesignOpen(false), setCommentsOpen(false), setCheckOpen(false), setImagesOpen(false)),
  };
}
export type SidePanels = ReturnType<typeof useSidePanels>;
