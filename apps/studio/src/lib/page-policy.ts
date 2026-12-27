/**
 * The content security policy for the studio's own pages: only scripts this page was sent with run (each carries the
 * page's one-time nonce), and what those scripts load themselves. Markup that finds its way into a page can't run
 * code, whatever it is: an inline script, an event handler, a javascript: address or a script from an upload.
 *
 * Next.js reads the nonce from the request's policy and puts it on its own scripts. Styles stay open: the editor and
 * the course theme set them inline.
 */
export function pagePolicy(nonce: string, dev = process.env.NODE_ENV === "development") {
  return [
    // React's development build uses eval for its stack traces.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
  ].join("; ");
}

/** A new one for every page sent. */
export const pageNonce = () => btoa(crypto.randomUUID());

/** Routes that write their own HTML (share links, LMS launches, sign-in callbacks, the API) set their own headers. */
export const isPage = (path: string) => !/^\/(api|s|auth|e2e)(\/|$)/.test(path);
