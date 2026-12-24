import { hashPassword, verifyPassword } from "./auth";
import { LoginThrottle } from "./login-throttle";

/*
 * Passwords on links anyone can open: share links, course reviews and file reviews. One rule for how long they are, and
 * one limit on wrong guesses: per link and per network. On globalThis: one instance per server.
 */
const g = globalThis as typeof globalThis & { __cfLinkThrottle?: LoginThrottle };
const throttle: LoginThrottle = (g.__cfLinkThrottle ??= new LoginThrottle());
const LINK_LIMIT = 50;

/** The hash to store for a new link password; null for none. Links made before the rule keep their passwords. */
export async function hashLinkPassword(password: string | null | undefined): Promise<string | null> {
  if (!password) return null;
  if (password.length < 8 || password.length > 200) throw new Error("A link password is 8 to 200 characters.");
  return hashPassword(password);
}

/** Throws a message to show the visitor unless the password is right. `link` names the link, e.g. "review:<id>". */
export async function checkLinkPassword(link: string, hash: string, password: string, ip: string): Promise<void> {
  const attempt = throttle.attempt(link, ip, LINK_LIMIT);
  if (typeof attempt === "string") throw new Error("Too many wrong passwords. Wait 15 minutes and try again.");
  if (!password || !(await verifyPassword(password.slice(0, 200), hash))) throw new Error("That password isn't right.");
  attempt.right();
}
