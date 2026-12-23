/**
 * How long ago, for lists and threads: "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", then the
 * date ("Dec 3, 2026"). "never" when there's no date. Lowercase, to sit after a name; capitalize() for a cell.
 */
export function timeAgo(when: Date | string | null | undefined, now = Date.now()): string {
  if (!when) return "never";
  const d = typeof when === "string" ? new Date(when) : when;
  const s = Math.max(0, (now - d.getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 2 * 86400) return "yesterday";
  if (s < 30 * 86400) return `${Math.floor(s / 86400)} days ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** 0.756 → "76%"; nothing measured yet → "–". */
export const percent = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
