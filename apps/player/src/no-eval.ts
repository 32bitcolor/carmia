/**
 * Imported first. Zod (loaded for ?src= and the studio's preview) would try to make code from text to check data
 * faster, which the page's policy refuses and reports on every visit. This is its `jitless` setting (as in
 * apps/studio/src/instrumentation-client.ts), which it reads as each schema is made.
 */
((globalThis as { __zod_globalConfig?: { jitless?: boolean } }).__zod_globalConfig ??= {}).jitless = true;

export {};
