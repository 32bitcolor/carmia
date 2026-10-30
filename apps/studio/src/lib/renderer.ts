import "server-only";
import type { Course } from "@courseforge/schema";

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
