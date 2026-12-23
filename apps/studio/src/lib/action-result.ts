import { errorText } from "./error-text";

/** What a server action returns. Failures are said, not thrown: a thrown error reaches the browser without its message. */
export type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
export const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: errorText(e) });
