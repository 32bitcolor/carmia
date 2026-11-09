import "server-only";
import { EncryptJWT, jwtDecrypt } from "jose";
import { createHash } from "node:crypto";
import type { PendingSignIn } from "@/lib/tavoro";

// The sign-in in progress (state, nonce, PKCE verifier, where to go after), kept in an
// encrypted cookie for ten minutes: the verifier must never reach the browser in clear.
export const PENDING_COOKIE = "cf_tavoro";
const key = () => createHash("sha256").update(`${process.env.SESSION_SECRET ?? ""}:tavoro-pending`).digest();

export async function sealPending(p: PendingSignIn) {
  return new EncryptJWT({ ...p }).setProtectedHeader({ alg: "dir", enc: "A256GCM" }).setIssuedAt().setExpirationTime("10m").encrypt(key());
}

export async function openPending(token: string | undefined): Promise<PendingSignIn | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtDecrypt(token, key());
    const { state, nonce, verifier, next } = payload as Record<string, unknown>;
    if (typeof state !== "string" || typeof nonce !== "string" || typeof verifier !== "string" || typeof next !== "string") return null;
    return { state, nonce, verifier, next };
  } catch {
    return null;
  }
}

export const safeNext = (n: string | null | undefined) => (n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/");
