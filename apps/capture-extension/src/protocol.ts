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
}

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

export type ToBar = { type: "capture-now" } | { type: "status"; session: Session | null; busy?: number; error?: string; captured?: number };

export interface CaptureResult {
  ok: boolean;
  error?: string;
  count?: number;
  missingAssets?: number;
}
