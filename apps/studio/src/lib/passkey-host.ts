import { isIP } from "node:net";

/**
 * The name passkeys are tied to, or null where browsers don't allow them: they need HTTPS (or this very computer) and
 * a name, not an IP address.
 */
export function passkeyHost(publicUrl: string): string | null {
  const u = new URL(publicUrl);
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return null;
  return u.protocol === "https:" || host === "localhost" || host.endsWith(".localhost") ? host : null;
}
