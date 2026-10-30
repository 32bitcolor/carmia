import { BLOCK_SCHEMAS, Block, starterBlock, type BlockType } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { freshItem, type ItemSchema } from "./form-items";

/** Every array field (path + item schema) in a JSON Schema. */
function arrays(s: ItemSchema, path: (string | number)[] = []): { path: (string | number)[]; item: ItemSchema }[] {
  if (s.type === "array" && s.items) return [{ path, item: s.items }];
  if (s.type === "object") return Object.entries(s.properties ?? {}).flatMap(([k, v]) => arrays(v, [...path, k]));
  return [];
}

const get = (o: unknown, path: (string | number)[]) => path.reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k as string], o);
function set(o: Record<string, unknown>, path: (string | number)[], value: unknown) {
  let cur = o;
  for (const k of path.slice(0, -1)) cur = (cur[k as string] ??= {}) as Record<string, unknown>;
  cur[path.at(-1) as string] = value;
}

// The inspector's "Add item" must produce a valid block for every list field of
// every block type, whether the list is empty (no template) or not. A caption
// list starting empty used to fail ("content.captions.0.src: expected string").
describe("adding list items in the inspector", () => {
  for (const type of Object.keys(BLOCK_SCHEMAS) as BlockType[]) {
    const schema = z.toJSONSchema(BLOCK_SCHEMAS[type].shape.content, { io: "input", unrepresentable: "any" }) as ItemSchema;
    for (const { path, item } of arrays(schema)) {
      it(`${type}: content.${path.join(".")} (from empty and from existing)`, () => {
        const base = Block.parse({ ...starterBlock(type), id: "b" });
        const existing = (get(base.content, path) as unknown[] | undefined) ?? [];
        for (const start of [[] as unknown[], existing]) {
          const content = structuredClone(base.content) as Record<string, unknown>;
          const list = [...start, freshItem(start.at(-1), item)];
          set(content, path, list);
          const r = Block.safeParse({ ...base, content });
          // Lists with a minimum (e.g. tabs ≥ 2) can't start from empty; that's expected.
          if (!r.success && start.length === 0 && r.error.issues.every((i) => i.code === "too_small" && i.path.join(".") === `content.${path.join(".")}`)) continue;
          expect(r.success ? "ok" : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")).toBe("ok");
        }
      });
    }
  }
});
