/**
 * An address that's safe to open: a web page, or a file beside the course. Undefined for anything that carries its own
 * code or content (javascript:, data:, vbscript: …), however it's written: browsers ignore spaces, tabs and line breaks
 * inside a scheme, so they're ignored here too.
 */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.replace(/[\u0000-\u0020\u007f-\u009f]/g, ""))?.[1]?.toLowerCase();
  return !scheme || ["http", "https", "blob", "file"].includes(scheme) ? url : undefined;
}
