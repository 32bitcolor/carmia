/**
 * Signing in to the operator app: one operator password (its scrypt hash in OPERATOR_PASSWORD_HASH),
 * server-side sessions behind an opaque cookie, a CSRF token on every form, and a login rate limit.
 *
 * The hash format is `scrypt:N:r:p:salt:hash` (base64url), with no `$`, so it can sit in a .env file
 * that docker compose reads without being mangled by variable interpolation.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

const scrypt = (password: string, salt: Buffer, len: number, opts: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) => scryptCb(password, salt, len, opts, (err, key) => (err ? reject(err) : resolve(key))));

const N = 32768;
const R = 8;
const P = 1;
const MAXMEM = 128 * N * R * 2;

export async function hashPassword(password: string): Promise<string> {
  if (password.length < 12) throw new Error("Use a password of at least 12 characters.");
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 32, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt:${N}:${R}:${P}:${salt.toString("base64url")}:${key.toString("base64url")}`;
}

/** Whether a stored hash is well formed (checked at start-up, so a typo fails loudly). */
export function validHash(stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [n, r, p] = parts.slice(1, 4).map(Number);
  return !!n && !!r && !!p && n >= 16384 && (n & (n - 1)) === 0 && r >= 8 && p >= 1 && !!parts[4] && Buffer.from(parts[5]!, "base64url").length >= 32;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!validHash(stored)) return false;
  const [, n, r, p, salt, hash] = stored.split(":");
  const expected = Buffer.from(hash!, "base64url");
  const N_ = Number(n);
  const R_ = Number(r);
  const actual = await scrypt(password.slice(0, 1000), Buffer.from(salt!, "base64url"), expected.length, { N: N_, r: R_, p: Number(p), maxmem: 128 * N_ * R_ * 2 });
  return timingSafeEqual(actual, expected);
}

/* ------------------------------------------------------------------ sessions */

export interface Session {
  id: string;
  csrf: string;
  /** False for the short-lived session the sign-in form gets (it carries the form's CSRF token). */
  authed: boolean;
  createdAt: number;
  seenAt: number;
  /** A one-time message for the next page (e.g. a new owner's setup link). */
  flash?: { kind: "ok" | "error"; text: string; link?: { label: string; href: string } };
}

export const IDLE_MS = 2 * 60 * 60_000;
export const MAX_MS = 12 * 60 * 60_000;

export class Sessions {
  private map = new Map<string, Session>();
  private now: () => number;
  constructor(now: () => number = Date.now) {
    this.now = now;
  }
  /** A new session (signing in always makes a new one, so a session id set before sign-in is never reused). */
  create(authed: boolean): Session {
    const s: Session = { id: randomBytes(32).toString("base64url"), csrf: randomBytes(32).toString("base64url"), authed, createdAt: this.now(), seenAt: this.now() };
    this.map.set(s.id, s);
    this.sweep();
    return s;
  }
  get(id: string | undefined): Session | null {
    if (!id) return null;
    const s = this.map.get(id);
    if (!s) return null;
    const t = this.now();
    if (t - s.seenAt > IDLE_MS || t - s.createdAt > MAX_MS) {
      this.map.delete(id);
      return null;
    }
    s.seenAt = t;
    return s;
  }
  destroy(id: string | undefined) {
    if (id) this.map.delete(id);
  }
  get size() {
    return this.map.size;
  }
  private sweep() {
    const t = this.now();
    for (const [id, s] of this.map) if (t - s.seenAt > IDLE_MS || t - s.createdAt > MAX_MS) this.map.delete(id);
    // Sign-in forms opened and never used can't pile up: past 1,000 sessions the oldest unsigned-in ones go.
    if (this.map.size > 1000) for (const [id, s] of this.map) if (!s.authed && this.map.size > 1000) this.map.delete(id);
  }
}

/* ------------------------------------------------------------------ CSRF */

/** Constant-time comparison of a submitted token with the expected one. */
export function tokenMatches(got: unknown, want: string | undefined): boolean {
  if (typeof got !== "string" || !want || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/**
 * Whether a state-changing request is same-origin: browsers send Origin on form posts; when they do, it must
 * be this app. (The token check below is the main defense; this one is cheap and catches the rest.)
 */
export function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ login rate limit */

/**
 * Failed sign-ins: at most 5 per address and 20 overall in 15 minutes; past that, every attempt is refused
 * until the window passes (even with the right password, so guessing gains nothing). A success clears the
 * address's count.
 */
export class LoginLimiter {
  private byIp = new Map<string, number[]>();
  private all: number[] = [];
  private now: () => number;
  readonly windowMs = 15 * 60_000;
  readonly perIp = 5;
  readonly overall = 20;
  constructor(now: () => number = Date.now) {
    this.now = now;
  }
  private recent(list: number[]) {
    const since = this.now() - this.windowMs;
    return list.filter((t) => t > since);
  }
  blocked(ip: string): boolean {
    this.all = this.recent(this.all);
    const mine = this.recent(this.byIp.get(ip) ?? []);
    this.byIp.set(ip, mine);
    return mine.length >= this.perIp || this.all.length >= this.overall;
  }
  fail(ip: string) {
    const t = this.now();
    this.all.push(t);
    this.byIp.set(ip, [...this.recent(this.byIp.get(ip) ?? []), t]);
  }
  succeed(ip: string) {
    this.byIp.delete(ip);
  }
}

/* ------------------------------------------------------------------ cookies */

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k && !(k in out)) out[k] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** The session cookie's name and attributes: `__Host-` (Secure, whole site, no Domain) unless told it's plain HTTP. */
export function sessionCookie(secure: boolean) {
  const name = secure ? "__Host-carmia_operator" : "carmia_operator";
  const attrs = `Path=/; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
  return {
    name,
    set: (value: string) => `${name}=${value}; ${attrs}; Max-Age=${Math.floor(MAX_MS / 1000)}`,
    clear: () => `${name}=; ${attrs}; Max-Age=0`,
  };
}
