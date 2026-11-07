/** Screen-capture types shared by the server (lib/capture.ts) and the studio UI. */
export type CaptureStep = { action: "goto" | "click" | "fill" | "select" | "press" | "hover" | "scroll" | "wait"; target?: string; value?: string; ms?: number };
export type Highlight = { target: string; label?: string; numbered?: boolean; color?: string };
export interface RecipeInput {
  name: string;
  url: string;
  steps?: CaptureStep[];
  width?: number;
  height?: number;
  scale?: number;
  crop?: string | null;
  highlights?: Highlight[];
  redactions?: string[];
  ignore?: string[];
  /** CSS selectors hidden in this screenshot (temporary messaging the profile's cleanup misses). */
  hide?: string[];
  alt?: string;
}

/** A name from a page's address: its last meaningful route segment ("#/devices/list" → "Devices list", an id → "Users (example)"). */
export function pageName(url: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "Page";
  }
  const route = (/^#!?\//.test(u.hash) ? u.hash.replace(/^#!?\/?/, "") : u.pathname).split(/[?#]/)[0]!;
  const segs = route.split("/").filter(Boolean);
  const isId = (s: string) => /^(?:[0-9a-f]{16,}|[0-9a-f-]{36}|\d+)$/i.test(s);
  const word = (s: string) => decodeURIComponent(s).replace(/[-_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/^./, (c) => c.toUpperCase());
  if (!segs.length) return "Home";
  const last = segs.at(-1)!;
  if (isId(last)) return segs.length > 1 ? `${word(segs.at(-2)!)} (example)` : "Page";
  // "devices/list" reads better as "Devices list"; a lone generic word takes its parent.
  return segs.length > 1 && /^(list|index|overview|home|all|details|view)$/i.test(last) ? `${word(segs.at(-2)!)} ${word(last).toLowerCase()}` : word(last);
}
