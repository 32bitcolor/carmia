import "server-only";
import type { Course } from "@carmia/schema";

/**
 * Client for the renderer service (apps/renderer): screenshots a lesson in the
 * real player using headless Chromium. Kept out of the studio so the studio
 * image doesn't carry a browser.
 */
const RENDERER_URL = process.env.RENDERER_URL ?? "http://localhost:3300";

export async function renderLesson(course: Course, lessonId: string, device: "desktop" | "tablet" | "mobile", section: number): Promise<{ data: string; sections: number }> {
  const r = await fetch(`${RENDERER_URL}/render`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
    body: JSON.stringify({ course, lessonId, device, section }),
    signal: AbortSignal.timeout(45_000),
  }).catch(() => null);
  if (!r) throw new Error("The preview renderer isn't reachable right now.");
  if (!r.ok) throw new Error(`Preview failed: ${await r.text()}`);
  const sections = Number(r.headers.get("x-sections") ?? 1);
  return { data: Buffer.from(await r.arrayBuffer()).toString("base64"), sections };
}

/** The whole course as a PDF, rendered by the player's print mode. */
export async function renderPdf(course: Course, format: "A4" | "Letter" = "A4"): Promise<Uint8Array> {
  const r = await fetch(`${RENDERER_URL}/pdf`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
    body: JSON.stringify({ course, format }),
    signal: AbortSignal.timeout(120_000),
  }).catch(() => null);
  if (!r) throw new Error("The PDF renderer isn't reachable right now.");
  if (!r.ok) throw new Error(`PDF failed: ${await r.text()}`);
  return new Uint8Array(await r.arrayBuffer());
}

export interface CaptureSnapshot {
  /** base64 JPEG (or PNG, when asked) of the viewport as captured. */
  image: string;
  /** What's visible: data-cf id, kind (tag or role), text, box [x, y, w, h] in viewport pixels. */
  outline: { cf: string; kind: string; text: string; box: [number, number, number, number] }[];
  /** Where everything is scrolled to in the image. */
  view?: { cf: string; x: number; y: number }[];
  /** The outlined (clicked) element's box, when asked to mark one. */
  marked: [number, number, number, number] | null;
}

/** A Carmia Capture screen as the person saw it (inlined document → renderer, no network). */
export async function snapshotCapture(input: { html: string; viewport: { width: number; height: number }; scroll: unknown; /** An element to scroll into view first (data-cf id). */ show?: string | null; mark?: string | null; /** A lossless PNG (else JPEG). */ png?: boolean; /** Pixel density, 1–2. */ scale?: number; /** Keep see-through parts see-through (PNG). */ transparent?: boolean }): Promise<CaptureSnapshot> {
  const r = await fetch(`${RENDERER_URL}/snapshot`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(45_000),
  }).catch(() => null);
  if (!r) throw new Error("The preview renderer isn't reachable right now.");
  if (!r.ok) throw new Error(`Couldn't show that capture: ${await r.text()}`);
  return (await r.json()) as CaptureSnapshot;
}
