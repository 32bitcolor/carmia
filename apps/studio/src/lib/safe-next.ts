/**
 * A same-site path to return to after signing in, or "/". Rejects anything a browser could read as another
 * site: "//host", "/\host" (backslashes count as slashes), and control characters (tabs and newlines are
 * stripped from URLs, so "/\t/host" becomes "//host").
 */
export function safeNext(n: string | null | undefined): string {
  if (!n || !n.startsWith("/") || n.length > 2000) return "/";
  if (/^\/[/\\]/.test(n) || /[\\\x00-\x1f\x7f]/.test(n)) return "/";
  return n;
}
