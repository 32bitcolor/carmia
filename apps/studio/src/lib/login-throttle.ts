import { networkOf } from "./client-ip";

/**
 * Failed sign-in tracking (in memory: a restart clears it, which is fine for a lockout).
 *
 * Two limits: per email (the organization's lockout setting: guessing one person's password) and per client
 * IP (a fixed cap: one network trying a few passwords against many accounts, which a per-email limit never
 * sees). Both maps are pruned, so a flood of made-up emails can't grow memory without bound.
 */
export const WINDOW_MS = 15 * 60_000;
/** Failures from one IP in the window before it must wait (generous: an office behind one NAT still fits). */
export const IP_LIMIT = 30;
const MAX_KEYS = 20_000;

export class LoginThrottle {
  private byEmail = new Map<string, number[]>();
  private byIp = new Map<string, number[]>();

  private recent(map: Map<string, number[]>, key: string, now: number): number[] {
    const list = (map.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    if (list.length) map.set(key, list);
    else map.delete(key);
    return list;
  }

  /** Why this attempt must wait, or null. */
  blocked(email: string, ip: string, emailLimit: number, now = Date.now()): "email" | "ip" | null {
    if (ip && this.recent(this.byIp, networkOf(ip), now).length >= IP_LIMIT) return "ip";
    if (emailLimit > 0 && this.recent(this.byEmail, email, now).length >= emailLimit) return "email";
    return null;
  }

  /**
   * Ask to check one password. It counts as a failure from the start, so guesses sent all at once can't slip past the
   * limit while the first is still being checked; `right()` takes it back. A string says why it must wait.
   */
  attempt(email: string, ip: string, emailLimit: number, now = Date.now()): "email" | "ip" | { failures: number; right(): void } {
    const wait = this.blocked(email, ip, emailLimit, now);
    if (wait) return wait;
    return { failures: this.fail(email, ip, now), right: () => (this.takeBack(this.byEmail, email, now), this.takeBack(this.byIp, networkOf(ip), now)) };
  }

  private takeBack(map: Map<string, number[]>, key: string, at: number) {
    const list = map.get(key);
    const i = list?.indexOf(at) ?? -1;
    if (i >= 0) map.set(key, list!.toSpliced(i, 1));
  }

  /** Record a failure; returns how many this email now has in the window. */
  fail(email: string, ip: string, now = Date.now()): number {
    this.prune(now);
    const e = [...this.recent(this.byEmail, email, now), now];
    this.byEmail.set(email, e);
    const net = networkOf(ip);
    if (net) this.byIp.set(net, [...this.recent(this.byIp, net, now), now]);
    return e.length;
  }

  /** A successful sign-in clears that email's failures (not the IP's: a sprayer could pass with one known password). */
  succeed(email: string) {
    this.byEmail.delete(email);
  }

  private prune(now: number) {
    for (const map of [this.byEmail, this.byIp]) {
      if (map.size < MAX_KEYS) continue;
      for (const [k, list] of map) if (!list.some((t) => now - t < WINDOW_MS)) map.delete(k);
      // Still full of live entries (a flood): drop the oldest half rather than grow.
      if (map.size >= MAX_KEYS) [...map.keys()].slice(0, map.size / 2).forEach((k) => map.delete(k));
    }
  }

  get size() {
    return { emails: this.byEmail.size, ips: this.byIp.size };
  }
}

// On globalThis: one instance per server, whichever bundle asks for it.
const g = globalThis as typeof globalThis & { __cfThrottle?: LoginThrottle };
export const loginThrottle: LoginThrottle = (g.__cfThrottle ??= new LoginThrottle());
