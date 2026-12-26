/** Messages between the capture bar (content script), the popup and the service worker. */
import type { CapturePolicy } from "@carmia/capture";

export interface RawCapture {
  url: string;
  title: string;
  viewport: { width: number; height: number; dpr: number };
  html: string;
  scroll: { cf: string; x: number; y: number }[];
  sheets: string[];
  /** Click to capture: the element clicked right after the snapshot (marked on the screen). */
  click: { cf: string; x: number; y: number } | null;
  capturedAt: string;
  elements: number;
  /** Bytes behind blob: URLs in the html, as data: URLs (blob: URLs only work inside the page). */
  blobs?: Record<string, string>;
  /** Where each cross-origin frame (data-cf-frame key) sits, for click points inside frames. */
  frames?: Record<string, { x: number; y: number }>;
  /** Page-patch statistics, for the debug log. */
  stats?: unknown[];
  /** The bar's own name for this capture until Carmia gives it an id (its thumbnail is filed under it). */
  ref?: string;
}

/**
 * How a session captures (chosen when it starts):
 * - manual: the Capture button, Shift+click or the shortcut (Alt+Shift+C);
 * - click: every click captures the screen just before it (pause and resume on the bar);
 * - screenshot / click-screenshot: the same, as a picture of the visible area instead of an editable page.
 */
export type CaptureMode = "manual" | "click" | "screenshot" | "click-screenshot";
export const CAPTURE_MODES: { id: CaptureMode; label: string; group: "Web capture" | "Media capture" }[] = [
  { id: "manual", label: "Manual capture", group: "Web capture" },
  { id: "click", label: "Click to capture", group: "Web capture" },
  { id: "screenshot", label: "Screenshot", group: "Media capture" },
  { id: "click-screenshot", label: "Click to screenshot", group: "Media capture" },
];
export const isScreenshotMode = (m: CaptureMode) => m === "screenshot" || m === "click-screenshot";
export const isClickMode = (m: CaptureMode) => m === "click" || m === "click-screenshot";

/** A screen to take again (Recapture): its page, and the size it was taken at. */
export interface RecaptureItem {
  id: string;
  position: number;
  name: string;
  url: string;
  viewport: { width: number; height: number };
  kind: "web" | "image";
}

/** A recapture session: the screens to take again, in order, and how far it got. */
interface RecaptureRun {
  items: RecaptureItem[];
  /** The screen the next capture replaces (items.length: all done). */
  index: number;
  done: { id: string; position: number; carried: number; total: number; lost: number }[];
  skipped: string[];
}

/** A capture taken in this session, as the bar's list shows it. */
export interface SessionCapture {
  id: string;
  /** The bar's name for it (its thumbnail's key). */
  ref: string;
  position: number;
  kind: "web" | "image";
  title: string;
  url: string;
  /** What was clicked, in words ("button “Add user”"), shown in the captures list. */
  clicked?: string | null;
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
  /** Screens in the collection (all sessions). */
  count: number;
  mode: CaptureMode;
  /** Click modes: clicks don't capture while paused. */
  paused: boolean;
  /** 0.2 sessions (still read): click to capture on or off. */
  clickToCapture?: boolean;
  /** Started from a Carmia start page (Finish then returns this tab to the collection). */
  fromPage?: boolean;
  /** The collection was deleted in Carmia: this many captures wait for a new one (waiting.ts). */
  gone?: { waiting: number; /** Already moved to this collection, but not everything saved there yet. */ to?: string };
  /** Recapturing screens instead of adding new ones. */
  recapture?: RecaptureRun;
  /** Captures taken in this session, oldest first. */
  captures: SessionCapture[];
  /** The collection's screen size (0×0: not set yet). */
  collectionViewport: { width: number; height: number };
  /** "Resize to match collection?" is offered once per session. */
  resizeOffered?: boolean;
  /** The hotkey hint was dismissed for this session. */
  hintDismissed?: boolean;
  /** Info notices dismissed for this session (by id). */
  dismissed?: string[];
  /** The organization's capture domain policy (from Carmia when the session started). */
  policy: CapturePolicy | null;
  /** False once Chrome has refused a thumbnail for want of access, until a picture works or access is given. */
  thumbs?: boolean;
  startedAt?: string;
  /** The tab the session started in: the one Finish brings back to Carmia, wherever capturing went on. */
  startTabId?: number;
}

/** An open tab, as the bar's "Switch tab" list shows it. */
export interface OpenTab {
  id: number;
  title: string;
  host: string;
  /** The tab being captured now. */
  current: boolean;
  /** Why it can't be captured, if it can't. */
  why?: string;
}

/** Settings → Capturing. */
export interface Settings {
  /** The mode the popup starts with (default: click). */
  defaultMode?: CaptureMode;
  hideHotkeyHints?: boolean;
  hideInfoHints?: boolean;
}

export interface Connection {
  server: string; // https://web.carmia.io, no trailing slash
  /**
   * A personal token, when the person chose to paste one. Without it, requests go as whoever is signed in to this
   * Carmia in this browser: Chrome adds the sign-in itself, and Carmia Capture never sees it.
   */
  token?: string;
  user?: { name: string; email: string; org: string };
}

export type ToWorker =
  | { type: "capture"; capture: RawCapture }
  | { type: "session" }
  /** The capture shortcut as set at chrome://extensions/shortcuts ("" when none). */
  | { type: "shortcut" }
  | { type: "set-click-to-capture"; on: boolean }
  | { type: "finish" }
  | { type: "page-start"; collectionId: string; url: string; mode?: CaptureMode; recapture?: string }
  | SessionMessage;

/** Session messages (handled in session.ts); each answers with the updated session, or { ok: false, error }. */
export type SessionMessage =
  | { type: "start"; tabId: number; collectionId: string; mode: CaptureMode; fromPopup?: boolean }
  | { type: "set-mode"; mode: CaptureMode }
  | { type: "pause"; paused: boolean }
  /** Recapture: skip the current screen (and go to the next one's page), or go to the current one's page. */
  | { type: "recapture-skip" }
  | { type: "recapture-goto" }
  /** Take a picture of the visible tab now (the bar has hidden itself): for a screenshot capture, or a capture's thumbnail. */
  | { type: "grab"; ref: string; full: boolean }
  | { type: "save-screenshot"; ref: string; url: string; title: string; viewport: RawCapture["viewport"]; click: { x: number; y: number } | null }
  | { type: "thumbs"; refs: string[] }
  /** One capture's large picture (base64 JPEG, or null), and opening the capture itself in Carmia. */
  | { type: "preview"; ref: string }
  | { type: "open-capture"; id: string }
  | { type: "delete-capture"; id: string }
  | { type: "cancel" }
  /** The collection is gone: the ones to choose from, and going on in one of them (or a new one). */
  | { type: "collections" }
  | { type: "move-to-collection"; id: string | null }
  | { type: "resize"; width: number; height: number; inner: { width: number; height: number }; screen?: { left: number; top: number; width: number; height: number } }
  | { type: "session-flag"; flag: "resizeOffered" | "hintDismissed" | "dismissed"; value?: string }
  | { type: "request-access"; all?: boolean; origins?: string[] }
  /** The open tabs capturing could go on in, and moving it to one. */
  | { type: "tabs" }
  | { type: "use-tab"; tabId: number }
  | { type: "show-tab" }
  /** Open the settings page, at Help or at its start (handled in background.ts). */
  | { type: "open-help" }
  | { type: "open-settings" }
  /** Open the connected Carmia's sign-in page (handled in background.ts). */
  | { type: "open-sign-in" };

export type ToBar = { type: "ping" } | { type: "capture-now"; frame?: { token: string; path: (number | "s")[]; x: number; y: number } } | { type: "status"; session: Session | null; busy?: number; error?: string; captured?: number };

export interface CaptureResult {
  ok: boolean;
  error?: string;
  count?: number;
  missingAssets?: number;
  /** Sites whose files couldn't be copied because Carmia Capture has no access to them. */
  needAccess?: string[];
  /** Not saved because the person is signed out of Carmia. */
  signedOut?: boolean;
  /** Not saved because the collection was deleted. The capture is kept (`session.gone`). */
  gone?: boolean;
  session?: Session;
  /** A recapture was saved: which screen, and how many of its edits carried over. */
  recaptured?: { position: number; carried: number; total: number; lost: number };
}
