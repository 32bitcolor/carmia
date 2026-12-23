/**
 * Word and web pages put a language on everything, often the wrong one (whatever the spell checker was set to).
 * Only text copied from an editor here keeps its marks: those, somebody chose.
 */
export function withoutPastedLanguages(html: string): string {
  return /data-pm-slice/.test(html) ? html : html.replace(/(<[a-z][^>]*?)\s(?:xml:)?lang=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "$1");
}
