/**
 * Runs before any of the page's own code. The page's policy (lib/page-policy.ts) doesn't let scripts make code from
 * text, which Zod would do to check data faster: it asks once, is refused and falls back, but the refusal is reported
 * as a violation on every visit. This is its `jitless` setting, set here without loading Zod on pages that don't use it.
 */
const g = globalThis as { __zod_globalConfig?: { jitless?: boolean } };
g.__zod_globalConfig = { ...g.__zod_globalConfig, jitless: true };
