/**
 * Finding and rewriting the files a capture refers to (images, fonts, CSS backgrounds).
 * Pure string work, shared by the service worker and the tests.
 */

const unescAttr = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** Apply fn to the html and, recursively, to every iframe srcdoc inside it. */
export function mapHtml(html: string, fn: (h: string) => string): string {
  const mapped = html.replace(/\ssrcdoc="([^"]*)"/g, (_m, inner: string) => ` srcdoc="${escAttr(mapHtml(unescAttr(inner), fn))}"`);
  return fn(mapped);
}

/** Every http(s) or data: URL the capture loads as a file: src, poster, srcset and CSS url(). Links (href) are not files. */
export function assetUrls(html: string): Set<string> {
  const out = new Set<string>();
  const add = (u: string) => {
    const v = unescAttr(u.trim());
    if (/^https?:\/\//i.test(v) || /^data:(image|font|application\/font|application\/x-font)/i.test(v)) out.add(v);
  };
  mapHtml(html, (h) => {
    for (const m of h.matchAll(/\s(?:src|poster)="([^"]+)"/g)) add(m[1]!);
    for (const m of h.matchAll(/\s(?:srcset|imagesrcset)="([^"]+)"/g))
      for (const part of unescAttr(m[1]!).split(/,\s+/)) add(part.trim().split(/\s+/)[0] ?? "");
    for (const m of h.matchAll(/url\(\s*(?:&quot;|"|'|)([^"')&]+(?:&amp;[^"')&]*)*)(?:&quot;|"|'|)\s*\)/g)) add(m[1]!);
    return h;
  });
  return out;
}

/** Replace each URL (raw and attribute-escaped forms) with its replacement, in the html and every srcdoc. */
export function replaceUrls(html: string, map: Map<string, string>): string {
  if (!map.size) return html;
  const pairs: [string, string][] = [];
  for (const [from, to] of map) {
    pairs.push([from, to]);
    const esc = escAttr(from);
    if (esc !== from) pairs.push([esc, escAttr(to)]);
  }
  pairs.sort((a, b) => b[0].length - a[0].length); // longest first: a URL can be a prefix of another
  return mapHtml(html, (h) => {
    for (const [from, to] of pairs) h = h.split(from).join(to);
    return h;
  });
}

/** Fill <style data-cf-href="…"></style> placeholders with fetched CSS. */
export function fillSheets(html: string, sheets: Map<string, string>): string {
  return mapHtml(html, (h) =>
    h.replace(/<style([^>]*) data-cf-href="([^"]*)"><\/style>/g, (m, attrs: string, href: string) => {
      const css = sheets.get(unescAttr(href));
      return css === undefined ? m : `<style${attrs}>${css.replace(/<\/style/gi, "<\\/style")}</style>`;
    }),
  );
}
