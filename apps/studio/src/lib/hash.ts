import { createHash } from "node:crypto";

/** SHA-256 in hex: how tokens are stored, so a leaked database holds nothing that works. */
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
