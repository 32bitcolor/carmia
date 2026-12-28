"use client";

import type { Course } from "@carmia/schema";
import { Monitor, RotateCw, Smartphone, Tablet } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

export const DEVICES = [
  { id: "desktop", label: "Desktop", width: 1280, height: 800, icon: Monitor },
  { id: "tablet", label: "Tablet", width: 820, height: 1180, icon: Tablet },
  { id: "phone", label: "Phone", width: 390, height: 844, icon: Smartphone },
] as const;
export type Device = (typeof DEVICES)[number]["id"];
export type PreviewPage = "cover" | "lesson";

/**
 * The real learner player in a frame, fed `course` over postMessage on every change (no reload), at a
 * device's real width and scaled down to fit. Tablets and phones turn sideways too. `page` moves the
 * player between the cover and a lesson by its own router.
 */
export function PlayerPreview({ course, device, landscape, page, lessonId, title = "Live preview" }: { course: Course; device: Device; landscape: boolean; page: PreviewPage; lessonId?: string; title?: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [listening, setListening] = useState(false);
  const route = page === "cover" ? "#/" : `#/lesson/${lessonId ?? course.lessons[0]?.id ?? ""}`;
  // Fixed at mount: later page changes go through the player's own router.
  const [src] = useState(() => `/demo/index.html?embed=1${route}`);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => e.origin === location.origin && e.source === frame.current?.contentWindow && e.data?.type === "cf:ready" && setReady(true);
    window.addEventListener("message", onMsg);
    setListening(true);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => frame.current?.contentWindow?.postMessage({ type: "cf:course", course }, location.origin), 90);
    return () => clearTimeout(t);
  }, [course, ready]);

  useEffect(() => {
    const w = frame.current?.contentWindow;
    if (!ready || !w) return;
    try {
      if (w.location.hash !== route) w.location.hash = route;
    } catch {
      /* not loaded yet */
    }
  }, [route, ready]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e!.contentRect.width, h: e!.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const d = DEVICES.find((x) => x.id === device)!;
  const sideways = landscape && device !== "desktop";
  const dw = sideways ? d.height : d.width;
  const dh = sideways ? d.width : d.height;
  // Desktop fills the height available; tablets and phones keep their shape.
  const scale = size.w ? Math.min(1, size.w / dw, device === "desktop" ? 1 : size.h / dh) : 1;
  const h = device === "desktop" ? size.h / scale : dh;

  return (
    <div ref={box} className="relative grid h-full min-h-0 w-full place-items-center overflow-hidden">
      {listening && size.w > 0 && (
        <div
          className={`overflow-hidden bg-paper shadow-[0_24px_70px_-24px_rgb(0_0_0/0.35)] ring-1 ring-shade/10 ${device === "desktop" ? "rounded-lg" : "rounded-[22px] ring-[6px] ring-[#1d2026]"}`}
          style={{ width: dw * scale, height: h * scale }}
        >
          <iframe ref={frame} src={src} title={title} className="origin-top-left border-0 bg-paper" style={{ width: dw, height: h, transform: `scale(${scale})` }} />
        </div>
      )}
    </div>
  );
}

/** Device and orientation buttons. */
export function DeviceSwitch({ device, onDevice, landscape, onLandscape, dark = false }: { device: Device; onDevice: (d: Device) => void; landscape: boolean; onLandscape: (v: boolean) => void; dark?: boolean }) {
  const off = dark ? "text-white/70 hover:text-white" : "text-ink-3 hover:text-ink";
  return (
    <div className="flex items-center gap-1">
      <div role="radiogroup" aria-label="Device" className={`flex rounded-lg p-0.5 ${dark ? "bg-white/10" : "bg-shade/[0.05]"}`}>
        {DEVICES.map((d) => (
          <button key={d.id} type="button" role="radio" aria-checked={device === d.id} aria-label={d.label} title={d.label} onClick={() => onDevice(d.id)} className={`grid h-8 w-9 place-items-center rounded-md transition ${device === d.id ? "bg-raised text-ink shadow-sm" : off}`}>
            <d.icon size={15} />
          </button>
        ))}
      </div>
      <button type="button" aria-pressed={landscape} disabled={device === "desktop"} aria-label="Landscape" title={device === "desktop" ? "Turn a tablet or phone sideways" : landscape ? "Portrait" : "Landscape"} onClick={() => onLandscape(!landscape)} className={`grid h-8 w-9 place-items-center rounded-md transition disabled:opacity-40 ${landscape && device !== "desktop" ? (dark ? "bg-white text-black" : "bg-ink text-panel") : off}`}>
        <RotateCw size={15} />
      </button>
    </div>
  );
}
