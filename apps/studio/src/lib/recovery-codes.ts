import { createHash, randomBytes } from "node:crypto";
import { toBase32 } from "./totp";

export const RECOVERY_CODES = 10;

/** One code: 80 random bits, as four groups of four letters and digits. */
export const newRecoveryCode = () => toBase32(randomBytes(10)).toLowerCase().replace(/(.{4})(?=.)/g, "$1-");

/** What someone typed, normalized: case, spaces and dashes don't matter, and look-alikes that never occur are read as what they resemble. */
export function cleanRecoveryCode(raw: string): string | null {
  const v = raw.toUpperCase().replace(/[\s-]/g, "").replace(/0/g, "O").replace(/1/g, "I").replace(/8/g, "B");
  return /^[A-Z2-7]{16}$/.test(v) ? v : null;
}

/** The codes are random and long, so a plain hash is enough: there's nothing to guess. */
export const recoveryHash = (clean: string) => createHash("sha256").update(`carmia-recovery:${clean}`).digest("hex");
