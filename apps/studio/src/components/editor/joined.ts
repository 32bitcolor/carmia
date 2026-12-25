/**
 * Two items' words as one: the second's first paragraph goes on where the first's last one ends. (A space where
 * they were split is kept as a no-break space at the first's end: HTML drops an ordinary one there.)
 */
export function joined(above: string, html: string) {
  if (!above || !html) return above || html;
  if (!above.endsWith("</p>") || !/^<p[\s>]/.test(html)) return above + html;
  return above.slice(0, -4).replace(/(?:[ \u00a0]|&nbsp;)+$/, " ") + html.replace(/^<p[^>]*>/, "");
}
