import type { BlockInput } from "@carmia/schema";

const newId = () => Math.random().toString(36).slice(2, 10);

/** Fresh ids for every block and nested item, with references (scene `next`, `start`, `categoryId`; canvas trigger `element`, `target`, `variableId`, the `focusOrder` list) remapped to match. */
export function instantiate(blocks: unknown[]): BlockInput[] {
  const map = new Map<string, string>();
  const collect = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v)) {
        if (k === "id" && typeof x === "string" && !map.has(x)) map.set(x, newId());
        collect(x);
      }
  };
  collect(blocks);
  const REFS = new Set(["id", "next", "start", "categoryId", "element", "target", "variableId"]);
  const remap = (v: unknown, key?: string): unknown => {
    // Lists of ids (a canvas's reading order) follow their elements.
    if (Array.isArray(v)) return v.map((x) => remap(x, key === "focusOrder" ? "id" : undefined));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, remap(x, k)]));
    return typeof v === "string" && key && REFS.has(key) && map.has(v) ? map.get(v) : v;
  };
  return remap(blocks) as BlockInput[];
}

