/** Image library types and filter parsing, shared by the page, the client and the MCP server. Safe to import anywhere. */

export interface LibraryItem {
  /** "s:<recipe id>" for a screenshot, "i:<asset key>" for an uploaded or imported image. */
  id: string;
  kind: "screenshot" | "image";
  name: string;
  src: string;
  width: number;
  height: number;
  bytes: number;
  alt: string;
  labels: string[];
  folderId: string | null;
  archived: boolean;
  /** When it was added (uploaded, imported, or first captured). */
  addedAt: string;
  addedBy: string;
  /** When the image last changed (a screenshot's newest version). */
  updatedAt: string;
  /** When it was last known to be current: a screenshot's last capture or comparison; an image's upload. */
  checkedAt: string;
  ageDays: number;
  stale: boolean;
  /** Courses using it (any version, for screenshots). */
  courses: number;
  app?: { id: string; name: string };
  recipeId?: string;
  versions?: number;
  url?: string;
  /** An image saved from a Carmia Capture screen: the screen, the version saved and the screen's latest. */
  capture?: { href: string; name: string; version: number; latest: number };
}

export interface FolderView {
  id: string;
  name: string;
  parentId: string | null;
  /** Items directly in the folder (not archived). */
  count: number;
}

export interface LibraryFilters {
  q: string;
  type: "all" | "screenshots" | "images";
  /** "all", "unfiled", "archived" or a folder id. */
  folder: string;
  app: string;
  labels: string[];
  added: "" | "7" | "30" | "90" | "365" | "older";
  fresh: "" | "stale" | "fresh";
  usage: "" | "used" | "unused";
  sort: "added" | "added-asc" | "updated" | "stalest" | "name" | "size";
  view: "grid" | "list";
  limit: number;
}

export const PAGE = 60;

const one = <T extends string>(v: string | string[] | undefined, allowed: readonly T[], fallback: T): T => {
  const x = Array.isArray(v) ? v[0] : v;
  return (allowed as readonly string[]).includes(x ?? "") ? (x as T) : fallback;
};

export function parseFilters(sp: Record<string, string | string[] | undefined>): LibraryFilters {
  const str = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 200) ?? "";
  };
  const labels = ([] as string[]).concat(sp.label ?? []).map((l) => l.trim()).filter(Boolean).slice(0, 5);
  return {
    q: str("q").slice(0, 100),
    type: one(sp.type, ["all", "screenshots", "images"] as const, "all"),
    folder: str("folder") || "all",
    app: str("app"),
    labels,
    added: one(sp.added, ["", "7", "30", "90", "365", "older"] as const, ""),
    fresh: one(sp.fresh, ["", "stale", "fresh"] as const, ""),
    usage: one(sp.usage, ["", "used", "unused"] as const, ""),
    sort: one(sp.sort, ["added", "added-asc", "updated", "stalest", "name", "size"] as const, "added"),
    view: one(sp.view, ["grid", "list"] as const, "grid"),
    limit: Math.min(Math.max(Number(str("limit")) || PAGE, PAGE), 2000),
  };
}

/** Clean labels: trimmed, single spaces, at most 40 characters, no duplicates (ignoring case), at most 20. */
export function cleanLabels(input: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const l = String(raw).replace(/\s+/g, " ").trim().slice(0, 40);
    if (!l || seen.has(l.toLowerCase())) continue;
    seen.add(l.toLowerCase());
    out.push(l);
  }
  return out.slice(0, 20);
}

export const SORTS: [LibraryFilters["sort"], string][] = [
  ["added", "Newest first"],
  ["added-asc", "Oldest first"],
  ["updated", "Recently updated"],
  ["stalest", "Stalest first"],
  ["name", "Name (A–Z)"],
  ["size", "Largest first"],
];

export function ageLabel(days: number): string {
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 45) return `${Math.floor(days)} days ago`;
  if (days < 365) return `${Math.round(days / 30)} months ago`;
  const y = Math.floor(days / 365);
  return `${y} year${y === 1 ? "" : "s"} ago`;
}
