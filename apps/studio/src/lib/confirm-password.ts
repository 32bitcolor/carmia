import "server-only";
import { verifyPassword } from "./auth";
import { loginThrottle } from "./login-throttle";

export const TOO_MANY_WRONG = "Too many wrong passwords. Wait 15 minutes and try again.";

/**
 * Someone signed in types their password again (to change it, their email or two-factor). Counted apart from sign-ins,
 * so guessing at an unlocked computer can't lock the person out of signing in. False when it's right.
 */
export async function wrongPassword(userId: string, password: string, hash: string): Promise<false | "wrong" | "wait"> {
  const key = `confirm:${userId}`;
  const attempt = loginThrottle.attempt(key, "", 10);
  if (typeof attempt === "string") return "wait";
  if (!(await verifyPassword(password.slice(0, 200), hash))) return "wrong";
  loginThrottle.succeed(key);
  return false;
}
