/**
 * The address people use to reach this Carmia (the server's PUBLIC_URL, without a trailing slash): links in
 * emails, review and share links, OAuth and SSO callbacks, LMS packages. One definition for the whole studio.
 */
export const PUBLIC_URL = (process.env.PUBLIC_URL ?? "http://localhost:3100").replace(/\/$/, "");

/** Served over HTTPS: cookies are marked Secure. */
export const SECURE = PUBLIC_URL.startsWith("https:");
