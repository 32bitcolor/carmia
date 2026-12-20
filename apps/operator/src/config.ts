/** Settings from the environment (docs/hosting/operator.md). */
import { validHash } from "./auth.ts";

export interface Settings {
  host: string;
  port: number;
  studioUrl: string;
  secret: string;
  passwordHash: string;
  secureCookie: boolean;
}

/** Read and check the settings; throws a message naming what's wrong. */
export function readSettings(env: Record<string, string | undefined>): Settings {
  const bind = env.OPERATOR_BIND || "127.0.0.1:3400";
  const m = /^(\[[0-9a-fA-F:]+\]|[^:]+):(\d{1,5})$/.exec(bind);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 65535) throw new Error(`OPERATOR_BIND must be host:port (e.g. 127.0.0.1:3400 or 10.0.1.39:3400), not "${bind}".`);
  const passwordHash = env.OPERATOR_PASSWORD_HASH ?? "";
  if (!validHash(passwordHash)) throw new Error("OPERATOR_PASSWORD_HASH is missing or isn't a hash from `pnpm --filter @carmia/operator hash-password`.");
  const secret = env.INTERNAL_SECRET ?? "";
  if (secret.length < 32) throw new Error("INTERNAL_SECRET must be set to the studio's value (at least 32 characters).");
  return {
    host: m[1]!.replace(/^\[|\]$/g, ""),
    port: Number(m[2]),
    studioUrl: env.STUDIO_INTERNAL_URL || "http://127.0.0.1:3000",
    secret,
    passwordHash,
    secureCookie: env.OPERATOR_SECURE_COOKIE !== "0",
  };
}
