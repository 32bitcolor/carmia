/**
 * What an assistant sent that the course format has no place for. Zod drops unknown fields without a word, so a
 * misspelled one ("titel") would look saved: the tools say which were left out instead.
 */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Paths in `given` that aren't in `kept`, the same value as the schema read it. */
export function unknownPaths(given: unknown, kept: unknown, path = ""): string[] {
  if (Array.isArray(given) && Array.isArray(kept)) return given.length === kept.length ? given.flatMap((g, i) => unknownPaths(g, kept[i], `${path}.${i}`)) : [];
  if (!isObj(given) || !isObj(kept)) return [];
  return Object.entries(given).flatMap(([k, v]) => {
    const at = path ? `${path}.${k}` : k;
    if (v === undefined || v === null) return [];
    return k in kept ? unknownPaths(v, kept[k], at) : [at];
  });
}

/** `given` without the fields at these paths. */
export function without<T>(given: T, paths: string[], path = ""): T {
  if (!paths.length) return given;
  if (Array.isArray(given)) return given.map((g, i) => without(g, paths, `${path}.${i}`)) as T;
  if (!isObj(given)) return given;
  return Object.fromEntries(Object.entries(given).flatMap(([k, v]) => {
    const at = path ? `${path}.${k}` : k;
    return paths.includes(at) ? [] : [[k, without(v, paths, at)]];
  })) as T;
}

/** `value` with a patch over it, as the course document merges one: objects merge, lists and values replace, null removes. */
export function patched(value: unknown, patch: Record<string, unknown>): Record<string, unknown> {
  const out = { ...(isObj(value) ? value : {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === null) delete out[k];
    else out[k] = isObj(v) ? patched(out[k], v) : v;
  }
  return out;
}

/**
 * A patch ready to write: the fields the schema doesn't know taken out, and their paths. A patch that doesn't fit is
 * returned whole (`ignored` empty): writing it gives the error that says why.
 */
export function fitPatch<P extends Record<string, unknown>>(schema: { safeParse: (v: unknown) => { success: boolean; data?: unknown } }, value: unknown, patch: P): { patch: P; ignored: string[] } {
  const r = schema.safeParse(patched(value, patch));
  const ignored = r.success ? unknownPaths(patch, r.data) : [];
  return { patch: without(patch, ignored), ignored };
}

/** For a tool's answer: nothing when everything was used. */
export const saidIgnored = (ignored: string[]) => (ignored.length ? { ignored_fields: ignored.slice(0, 40) } : {});
export const IGNORED_NOTE = "ignored_fields aren't part of the course format, so they weren't saved: check their names with get_block_schema or get_question_schema.";
