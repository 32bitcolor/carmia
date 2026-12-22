import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Authenticator-app codes (RFC 6238): SHA-1, six digits, 30-second steps, which every app supports. */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const STEP_SECONDS = 30;

export function toBase32(bytes: Uint8Array): string {
  let out = "";
  let value = 0;
  let bits = 0;
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return bits ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
}

export function fromBase32(text: string): Buffer {
  const out: number[] = [];
  let value = 0;
  let bits = 0;
  for (const c of text) {
    const n = ALPHABET.indexOf(c);
    if (n < 0) throw new Error("Not base32");
    value = (value << 5) | n;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return Buffer.from(out);
}

/** 160 bits, the length RFC 4226 recommends. */
export const newTotpSecret = () => toBase32(randomBytes(20));

export const stepAt = (now = Date.now()) => Math.floor(now / 1000 / STEP_SECONDS);

export function codeAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", fromBase32(secret)).update(counter).digest();
  const at = mac[mac.length - 1]! & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** What someone typed or pasted, as six digits ("123 456" and "123-456" are fine), or null. */
export function cleanCode(raw: string): string | null {
  const v = raw.replace(/[\s-]/g, "");
  return /^[0-9]{6}$/.test(v) ? v : null;
}

/**
 * The step a code belongs to, or null. One step either side is allowed, for clocks that are a little off. Steps up
 * to `after` are refused: a code that has been used, or an older one, never works again.
 */
export function matchStep(secret: string, code: string, after = 0, now = Date.now()): number | null {
  const mid = stepAt(now);
  let found: number | null = null;
  for (const step of [mid - 1, mid, mid + 1]) if (timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code)) && step > after) found ??= step;
  return found;
}

/** The address an authenticator app reads from the QR code. */
export function otpauthUri(secret: string, account: string, issuer: string): string {
  const name = issuer.replace(/:/g, " ").trim() || "Carmia";
  return `otpauth://totp/${encodeURIComponent(name)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(name)}`;
}

/** The key in groups of four, for typing it in by hand. */
export const grouped = (secret: string) => secret.replace(/(.{4})(?=.)/g, "$1 ");
