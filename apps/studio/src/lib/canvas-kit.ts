import type { BlockInput } from "@courseforge/schema";

/** Helpers for writing built-in canvas layouts (canvas-templates.ts and canvas-templates-more.ts). Frames are percentages. */
export type El = Record<string, unknown> & { id: string; kind: string; frame: { x: number; y: number; w: number; h: number } };
export const el = (id: string, kind: string, frame: [number, number, number, number], patch: Record<string, unknown> = {}): El => ({
  id,
  kind,
  frame: { x: frame[0], y: frame[1], w: frame[2], h: frame[3] },
  ...patch,
});
export const rise = (delay: number) => ({ entrance: { effect: "rise", delay, duration: 0.5 } });
export const fade = (delay: number) => ({ entrance: { effect: "fade", delay, duration: 0.6 } });
export const centred = { align: "center", valign: "center" } as const;

export const canvas = (id: string, title: string, elements: El[], extra: Record<string, unknown> = {}): BlockInput =>
  ({ id, type: "canvas", variant: "default", content: { title, aspect: "16:9", small: "stack", variables: [], triggers: [], elements, ...extra } }) as unknown as BlockInput;

/** Headshots (person-*.jpg) default to a focal point on the face, so wide crops keep the head in frame. */
export const img = (src: string, alt: string, focal = src.startsWith("person-") ? { x: 0.5, y: 0.3 } : { x: 0.5, y: 0.5 }) => ({ image: { src: `/golden/${src}`, alt, decorative: false, focal } });
export const pill = { shape: "pill", surface: "brand", ...centred, states: { hover: { scale: 1.04 } } } as const;
export const arrow = (color = "accent") => ({ line: { direction: "horizontal", dash: "solid", weight: 3, color, start: "none", end: "arrow" } });

/** The sample media every install ships (apps/player/public/golden). */
export const coachAudio = (label = "Coach's check-in (audio, 25 seconds)") => ({ audio: "/golden/coach-check-in.mp3", label });
export const sbiVideo = { video: "/golden/sbi-intro.mp4", captionsSrc: "/golden/sbi-intro.vtt", label: "Situation, behaviour, impact (video)" };
export const closeVideo = { video: "/golden/five-minute-close.mp4", captionsSrc: "/golden/five-minute-close.vtt", label: "The five-minute close (video)" };
