/**
 * How to get back to a captured screen (server recapture). A screen's address opens most of them. One reached by
 * clicking, an open menu or a dialog, has the same address as the screen before it, and that screen says what was
 * clicked next. So the way there is: the nearest earlier screen its address opened, then each click since.
 */
export interface WalkScreen {
  id: string;
  url: string;
  /** What was clicked on this screen right after it was captured. */
  click: { cf: string } | null;
  /** When it was first captured, in ms. */
  at: number;
  by: string;
}

export interface Path {
  /** The address to open. */
  url: string;
  /** The clicks to repeat from there, each on the screen it was made on. Empty: the address is enough. */
  clicks: { screen: string; cf: string }[];
}

/** Two captures further apart than this weren't one walk through the app. */
const GAP = 30 * 60_000;
const MAX_CLICKS = 8;

/** Addresses that show the same page (a trailing slash or the order of the query doesn't matter). */
export function samePage(a: string, b: string): boolean {
  const key = (s: string) => {
    try {
      const u = new URL(s);
      u.searchParams.sort();
      return u.origin + u.pathname.replace(/\/+$/, "") + u.search + u.hash.replace(/^#$/, "");
    } catch {
      return s;
    }
  };
  return key(a) === key(b);
}

/** The way to a screen, from the collection's screens (any order). */
export function pathTo(id: string, screens: WalkScreen[]): Path | null {
  const order = [...screens].sort((a, b) => a.at - b.at);
  let i = order.findIndex((s) => s.id === id);
  if (i < 0) return null;
  const target = order[i]!;
  const clicks: Path["clicks"] = [];
  // Back through the walk while the address stays the same: those steps happened on one page.
  while (i > 0 && clicks.length < MAX_CLICKS) {
    const here = order[i]!, before = order[i - 1]!;
    if (!before.click || before.by !== here.by || here.at - before.at > GAP || !samePage(before.url, here.url)) break;
    clicks.unshift({ screen: before.id, cf: before.click.cf });
    i--;
  }
  return { url: target.url, clicks };
}
