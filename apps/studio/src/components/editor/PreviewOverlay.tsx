"use client";

import type { Course } from "@courseforge/schema";
import { ExternalLink, Monitor, Smartphone, Tablet, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

const DEVICES = [
  { id: "desktop", label: "Desktop", width: 1280, icon: Monitor },
  { id: "tablet", label: "Tablet", width: 820, icon: Tablet },
  { id: "mobile", label: "Mobile", width: 390, icon: Smartphone },
] as const;

/**
 * Learner preview: the real player in an iframe, fed the live course document
 * over postMessage, so it reflects edits as they happen (including unsaved ones).
 */
export function PreviewOverlay({ course, lessonId, onClose }: { course: Course; lessonId: string; onClose: () => void }) {
  const [device, setDevice] = useState<(typeof DEVICES)[number]["id"]>("desktop");
  const [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const width = DEVICES.find((d) => d.id === device)!.width;
  // Fixed at open: the iframe keeps its own navigation afterwards.
  const [src] = useState(() => `/demo/index.html?embed=1#/lesson/${lessonId}`);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => e.origin === location.origin && e.data?.type === "cf:ready" && setReady(true);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("message", onMsg);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("message", onMsg);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => frame.current?.contentWindow?.postMessage({ type: "cf:course", course }, location.origin), 120);
    return () => clearTimeout(t);
  }, [course, ready]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Learner preview"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 grid grid-rows-[52px_1fr] bg-[#0e1014]"
    >
      <div className="flex items-center gap-3 px-4 text-white">
        <span className="text-sm font-semibold">Preview</span>
        <span className="text-xs text-white/50">Live: edits appear as you make them</span>
        <div role="radiogroup" aria-label="Device" className="mx-auto flex rounded-lg bg-white/10 p-0.5">
          {DEVICES.map((d) => (
            <button
              key={d.id}
              role="radio"
              aria-checked={device === d.id}
              onClick={() => setDevice(d.id)}
              className={`flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-semibold transition ${device === d.id ? "bg-white text-ink" : "text-white/70 hover:text-white"}`}
            >
              <d.icon size={14} /> {d.label}
            </button>
          ))}
        </div>
        <a className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] text-white/75 hover:bg-white/10 hover:text-white" href={src.replace("embed=1", `src=/api/courses/${course.id}/export`)} target="_blank" rel="noopener">
          <ExternalLink size={14} /> New tab
        </a>
        <button aria-label="Close preview" className="grid size-8 place-items-center rounded-md text-white/75 hover:bg-white/10 hover:text-white" onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      <div className="grid min-h-0 place-items-center overflow-auto p-5">
        <motion.div
          animate={{ width: Math.min(width, typeof window === "undefined" ? width : window.innerWidth - 40) }}
          transition={{ type: "spring", stiffness: 260, damping: 32 }}
          className="h-full overflow-hidden rounded-xl bg-white shadow-[0_30px_80px_-20px_rgb(0_0_0/0.6)] ring-1 ring-white/10"
        >
          <iframe ref={frame} title="Learner preview" src={src} className="h-full w-full border-0" />
        </motion.div>
      </div>
    </motion.div>
  );
}
