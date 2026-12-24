import { networkOf } from "./client-ip";

/**
 * How often one network may do something anyone can do without signing in. In memory: a restart clears it, which is
 * fine for slowing someone down.
 */
export class RateLimit {
  private seen = new Map<string, number[]>();
  constructor(private max: number, private windowMs: number, private maxKeys = 20_000) {}

  /** Count one more; false when that's too many. Everyone whose network is unknown ("") shares one count. */
  take(key: string, now = Date.now()): boolean {
    if (this.seen.size >= this.maxKeys) this.prune(now);
    const recent = (this.seen.get(key) ?? []).filter((t) => now - t < this.windowMs);
    const ok = recent.length < this.max;
    if (ok) recent.push(now);
    this.seen.set(key, recent);
    return ok;
  }

  private prune(now: number) {
    for (const [k, list] of this.seen) if (!list.some((t) => now - t < this.windowMs)) this.seen.delete(k);
    // Still full (a flood of networks): drop the oldest half rather than grow.
    if (this.seen.size >= this.maxKeys) for (const k of [...this.seen.keys()].slice(0, this.maxKeys / 2)) this.seen.delete(k);
  }
}

const HOUR = 3_600_000;
// On globalThis: one count per server, whichever bundle asks.
const g = globalThis as typeof globalThis & { __cfLimits?: { forgot: RateLimit; register: RateLimit; commenter: RateLimit; commentNetwork: RateLimit } };
export const limits = (g.__cfLimits ??= {
  forgot: new RateLimit(20, HOUR),
  register: new RateLimit(30, HOUR),
  commenter: new RateLimit(30, HOUR / 6),
  commentNetwork: new RateLimit(150, HOUR / 6),
});

/**
 * Reviewers without an account: 30 comments in ten minutes under one name, and 150 from one network whatever names are
 * typed (a whole office can review together). Throws a message to show them.
 */
export function limitComments(link: string, name: string, ip: string) {
  if (!limits.commentNetwork.take(`${link}:${networkOf(ip)}`) || !limits.commenter.take(`${link}:${name}`)) throw new Error("You're commenting very quickly. Wait a few minutes and try again.");
}
