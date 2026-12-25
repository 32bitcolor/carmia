/** Where a text link to a website opens. Stored as `data-open` on the link; a new tab when it has none. */
export type LinkOpens = "tab" | "window" | "same";
export const linkOpens = (value: string | null | undefined): LinkOpens => (value === "window" || value === "same" ? value : "tab");

/**
 * The target for each. "Same" is the whole tab, not only the course's own frame: inside an LMS the course is in a frame,
 * and most websites refuse to load in one. A window is a tab until followLink makes it one (and where scripts don't run).
 */
export const LINK_TARGET = { tab: "_blank", window: "_blank", same: "_top" } as const;

/** A button's or picture's link to a website or an email address, ready to spread on an <a>. Null for anything else, or an address that isn't one. */
export function linkProps(a: { kind: string; url?: string; email?: string; opens?: string }) {
  if (a.kind === "email") return a.email ? { href: `mailto:${a.email}` } : null;
  if (a.kind !== "url" || !a.url || !/^https?:\/\//i.test(a.url)) return null;
  const opens = linkOpens(a.opens);
  return { href: a.url, target: LINK_TARGET[opens], rel: "noopener noreferrer", ...(opens !== "tab" && { "data-open": opens }) };
}

/** The studio's own preview and review pages frame the course: leaving the whole tab would lose what the person is doing. */
const inStudio = () => new URLSearchParams(location.search).has("embed");

/** A click anywhere in the course: gives links that open in a window of their own one (a phone shows a tab). */
export function followLink(e: MouseEvent) {
  // With a modifier key the reader chooses where it opens.
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[data-open]");
  if (!a?.href) return;
  if (a.dataset.open === "same" && inStudio()) {
    e.preventDefault();
    window.open(a.href, "_blank", "noopener,noreferrer");
  }
  if (a.dataset.open !== "window") return;
  e.preventDefault();
  const [width, height] = [Math.min(1100, Math.round(screen.availWidth * 0.85)), Math.min(800, Math.round(screen.availHeight * 0.85))];
  const [left, top] = [Math.round(screenX + (outerWidth - width) / 2), Math.round(screenY + (outerHeight - height) / 2)];
  window.open(a.href, "_blank", `popup,noopener,noreferrer,width=${width},height=${height},left=${Math.max(0, left)},top=${Math.max(0, top)}`);
}
