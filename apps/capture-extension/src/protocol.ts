/** Messages between the capture bar (content script), the popup and the service worker. */

export interface RawCapture {
  url: string;
  title: string;
  viewport: { width: number; height: number; dpr: number };
  html: string;
  scroll: { cf: string; x: number; y: number }[];
  sheets: string[];
  /** Click to capture: the element clicked right after the snapshot (the step's anchor). */
  click: { cf: string; x: number; y: number } | null;
  capturedAt: string;
  elements: number;
  /** Bytes behind blob: URLs in the html, as data: URLs (blob: URLs only work inside the page). */
  blobs?: Record<string, string>;
  /** Where each cross-origin frame (data-cf-frame key) sits, for click points inside frames. */
  frames?: Record<string, { x: number; y: number }>;
  /** Page-patch statistics, for the debug log. */
  stats?: unknown[];
}

/** One frame's own capture (frames.ts), stitched into its parent by the service worker. */
export interface FrameSnapshot {
  html: string;
  sheets: string[];
  scroll: { cf: string; x: number; y: number }[];
  elements: number;
  blobs: Record<string, string>;
  frames: Record<string, { x: number; y: number }>;
}

/** A click inside a frame (click to capture): the frame's own snapshot, taken before the click. */
export interface FrameClick {
  token: string;
  snapshot: FrameSnapshot;
  /** The clicked element's id in the snapshot, and the point in the frame's viewport. */
  cf: string | null;
  x: number;
  y: number;
  /** The clicked element's path from the frame's root element (for same-origin frames, which the top captures itself). */
  path: (number | "s")[];
}

/** Messages for capture fidelity (frames, debug), handled by fidelity.ts in the worker. */
export type ToFidelity =
  | { type: "frame-hello"; token: string }
  | { type: "frame-click"; click: FrameClick };

export interface Session {
  tabId: number;
  collectionId: string;
  collectionName: string;
  count: number;
  clickToCapture: boolean;
  /** Started from a Carmia start page (Finish then returns this tab to the collection). */
  fromPage?: boolean;
}

export interface Connection {
  server: string; // https://web.carmia.io, no trailing slash
  token: string;
  user?: { name: string; email: string; org: string };
}

export type ToWorker =
  | { type: "capture"; capture: RawCapture }
  | { type: "session" }
  | { type: "set-click-to-capture"; on: boolean }
  | { type: "finish" }
  | { type: "page-start"; collectionId: string; url: string };

export type ToBar = { type: "capture-now"; frame?: { token: string; path: (number | "s")[]; x: number; y: number } } | { type: "status"; session: Session | null; busy?: number; error?: string; captured?: number };

export interface CaptureResult {
  ok: boolean;
  error?: string;
  count?: number;
  missingAssets?: number;
}
