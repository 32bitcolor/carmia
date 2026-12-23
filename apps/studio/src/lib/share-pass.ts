import { createHmac, timingSafeEqual } from "node:crypto";
import { verifyPassword } from "./auth";
import { LoginThrottle } from "./login-throttle";
import { sessionSecret } from "./session-secret";

/*
 * Share-link passwords. The right password sets a cookie for that link: an HMAC of the link id and its
 * password hash, so changing or removing the password signs everyone out. The share page, the course data,
 * progress events and survey answers all check it (they're same-origin, so the browser sends it).
 */

export const passCookieName = (packageId: string) => `cf_sharepw_${packageId.slice(-10)}`;
const value = (packageId: string, hash: string) => createHmac("sha256", sessionSecret()).update(`share-pass:${packageId}:${hash}`).digest("hex").slice(0, 40);

/** Does this request carry the link's password cookie? Links without a password always pass. */
export function passOk(row: { id: string; passwordHash: string | null }, cookie: string | null | undefined): boolean {
  if (!row.passwordHash) return true;
  const got = cookie?.match(new RegExp(`(?:^|;\\s*)${passCookieName(row.id)}=([a-f0-9]{40})`))?.[1];
  if (!got) return false;
  const want = Buffer.from(value(row.id, row.passwordHash));
  return timingSafeEqual(Buffer.from(got), want);
}

// Wrong guesses, per link and per client IP (as sign-in). On globalThis: one instance per server.
const g = globalThis as typeof globalThis & { __cfShareThrottle?: LoginThrottle };
const throttle: LoginThrottle = (g.__cfShareThrottle ??= new LoginThrottle());
const LINK_LIMIT = 50;

/** Check a learner's password; returns the cookie value to set. Throws a message to show them. */
export async function unlock(row: { id: string; passwordHash: string | null }, password: string, ip: string): Promise<string> {
  if (!row.passwordHash) return "";
  const key = `share:${row.id}`;
  if (throttle.blocked(key, ip, LINK_LIMIT)) throw new Error("Too many wrong passwords. Wait 15 minutes and try again.");
  if (!password || !(await verifyPassword(password.slice(0, 200), row.passwordHash))) {
    throttle.fail(key, ip);
    throw new Error("That password isn't right.");
  }
  return value(row.id, row.passwordHash);
}
