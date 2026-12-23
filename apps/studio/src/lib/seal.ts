import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { sessionSecret } from "./session-secret";

/**
 * AES-256-GCM for secrets the server must read back. The key comes from SESSION_SECRET, a different one for each
 * purpose, so something sealed for one use can't be opened as another. Opening returns null when it can't
 * (tampered with, or SESSION_SECRET changed).
 */
export function sealer(purpose: string) {
  const key = () => Buffer.from(hkdfSync("sha256", sessionSecret(), "courseforge", purpose, 32));
  return {
    seal(value: unknown): Uint8Array<ArrayBuffer> {
      const iv = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", key(), iv);
      const body = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
      return new Uint8Array(Buffer.concat([iv, c.getAuthTag(), body]));
    },
    open<T>(sealed: Uint8Array | null | undefined): T | null {
      if (!sealed) return null;
      try {
        const b = Buffer.from(sealed);
        const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12), { authTagLength: 16 });
        d.setAuthTag(b.subarray(12, 28));
        return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as T;
      } catch {
        return null;
      }
    },
  };
}
