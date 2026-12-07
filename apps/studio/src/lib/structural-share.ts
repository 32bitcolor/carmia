/**
 * Structural sharing for immutable snapshots: `next` with every subtree that is deep-equal to the same
 * place in `prev` replaced by prev's object. The editor reads the whole course from the live document on
 * every change; sharing keeps unchanged lessons, blocks and the theme the same objects, so memoised
 * components and hooks skip them (one keystroke re-renders the edited block, not the whole editor).
 *
 * Plain JSON data only (objects, arrays, primitives). Returns prev itself when nothing changed.
 */
export function share<T>(prev: T, next: T): T {
  if (Object.is(prev, next)) return prev;
  if (typeof prev !== "object" || typeof next !== "object" || prev === null || next === null) return next;
  if (Array.isArray(prev) !== Array.isArray(next)) return next;
  if (Array.isArray(next)) {
    const p = prev as unknown[];
    let same = p.length === next.length;
    // Lessons, blocks and items carry ids: match by id, so inserting or moving one keeps the rest.
    const byId = keyedById(p);
    const out = next.map((v, i) => {
      const id = byId && v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string" ? (v as { id: string }).id : undefined;
      const before = id !== undefined ? byId!.get(id) : i < p.length ? p[i] : undefined;
      const s = before !== undefined ? share(before, v) : v;
      if (s !== p[i]) same = false;
      return s;
    });
    return (same ? prev : out) as T;
  }
  const p = prev as Record<string, unknown>;
  const n = next as Record<string, unknown>;
  const keys = Object.keys(n);
  let same = keys.length === Object.keys(p).length;
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const s = k in p ? share(p[k], n[k]) : n[k];
    if (s !== p[k] || !(k in p)) same = false;
    out[k] = s;
  }
  return (same ? prev : out) as T;
}

/** prev's items by id, when every item is an object with a unique string id; otherwise null (match by position). */
function keyedById(items: unknown[]): Map<string, unknown> | null {
  if (!items.length) return null;
  const m = new Map<string, unknown>();
  for (const v of items) {
    const id = v && typeof v === "object" ? (v as { id?: unknown }).id : undefined;
    if (typeof id !== "string" || m.has(id)) return null;
    m.set(id, v);
  }
  return m;
}
