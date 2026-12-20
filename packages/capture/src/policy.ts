/**
 * Capture sessions (shared by the extension and the studio): the organization's capture domain policy, the
 * simulation step types, and the viewport limits.
 */

/** Which sites may be captured. Entries are host names ("example.com", "*.example.com"); a name covers its subdomains. */
export interface CapturePolicy {
  /** Empty: any site (except blocked ones). */
  allow: string[];
  block: string[];
}

/** Tidy a list a person typed (commas, spaces or lines; URLs or host names) into distinct lowercase host names. */
export function parseDomains(text: string | string[]): string[] {
  const items = (Array.isArray(text) ? text : text.split(/[\s,;]+/)).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const out = new Set<string>();
  for (let s of items) {
    if (/^[a-z][a-z0-9+.-]*:\/\//.test(s)) {
      try {
        s = new URL(s).hostname;
      } catch {
        continue;
      }
    }
    s = s.replace(/^\*\./, "").replace(/^\.+|\.+$/g, "").replace(/[/:].*$/, "");
    if (/^[a-z0-9.-]+$/.test(s) && s.length <= 253) out.add(s);
  }
  return [...out].slice(0, 200);
}

const covers = (domain: string, host: string) => host === domain || host.endsWith(`.${domain}`);

/** Whether a page may be captured under the policy: null if so, or why not. */
export function captureBlockedReason(url: string, policy: CapturePolicy | null | undefined): string | null {
  if (!policy) return null;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    return "This page's address isn't one that can be captured.";
  }
  if (policy.block.some((d) => covers(d, host))) return `Your organization doesn't allow capturing ${host}.`;
  if (policy.allow.length && !policy.allow.some((d) => covers(d, host))) return `${host} isn't on your organization's list of sites to capture.`;
  return null;
}

/** How a step shows in a simulation: a tooltip by the element, a modal, or the screen alone (Navattic's "Capture only"). */
export const STEP_TYPES = ["tooltip", "modal", "none"] as const;
export type StepType = (typeof STEP_TYPES)[number];
export const STEP_TYPE_LABELS: Record<StepType, string> = { tooltip: "Tooltip", modal: "Modal", none: "Capture only" };

/** The viewport sizes a session can resize to. */
export const VIEWPORT_LIMITS = { minWidth: 320, maxWidth: 3840, minHeight: 240, maxHeight: 2160 } as const;
/** Larger screens than this make captures that scale down poorly in a course. */
export const RECOMMENDED_VIEWPORT = { width: 1440, height: 900 } as const;

/** "16:10" for 1280×800: the nearest simple ratio within 1% (as screens are usually named), otherwise the decimal ("1.85:1"). */
export function aspectRatio(width: number, height: number): string {
  if (!(width > 0 && height > 0)) return "";
  const r = width / height;
  for (let d = 1; d <= 21; d++) {
    const n = Math.round(r * d);
    if (n > 0 && Math.abs(n / d - r) / r < 0.01) return n === 8 && d === 5 ? "16:10" : `${n}:${d}`;
  }
  return `${r.toFixed(2)}:1`;
}

/** Pictures a screenshot capture may be. */
export const isSafeImage = (mime: string) => /^image\/(png|jpeg|webp)$/.test(mime);
