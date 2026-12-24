import { Id, InlineText, Media, PlainText, RichText } from "@carmia/schema";
import { z } from "zod";

type Json = Record<string, unknown>;
const jsonOf = (t: z.ZodType) => z.toJSONSchema(t, { io: "input", unrepresentable: "any" }) as Json;
const describe = (t: z.ZodType) => jsonOf(t).description as string;

/** Long explanations a schema repeats on every such field: given once beside it, by name. */
const NAMED = { RichText: describe(RichText), InlineText: describe(InlineText) } as const;
/** Said by the field's name already. */
const OBVIOUS = new Set([describe(PlainText), describe(Id), describe(Media)]);
const BIG = Number.MAX_SAFE_INTEGER;
/** Shapes at least this long that come up again are defined once. */
const WORTH = 160;

const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * JSON Schemas for assistants, without what they'd read over and over: what rich text may hold is explained one time
 * under `formats`, a shape that comes up again is in `shapes`, and ids (made for them) aren't asked for.
 */
export function compactSchema<K extends string>(types: Record<K, z.ZodType>): Record<K, unknown> & { formats?: Json; shapes?: Json } {
  const formats: Json = {};
  const tidy = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(tidy);
    if (!isObj(v)) return v;
    const out: Json = {};
    const format = v["x-cf-rich"] ? "RichText" : v["x-cf-inline"] ? "InlineText" : undefined;
    for (const [k, x] of Object.entries(v)) {
      if (k === "$schema" || k.startsWith("x-") || k === "enumLabels" || (k === "maximum" && x === BIG) || (k === "minimum" && x === -BIG)) continue;
      if (k === "description" && (OBVIOUS.has(x as string) || x === NAMED.RichText || x === NAMED.InlineText)) continue;
      if (k === "required" && Array.isArray(x)) {
        const asked = x.filter((r) => r !== "id");
        if (asked.length) out.required = asked;
      } else out[k] = tidy(x);
    }
    if (format) ((formats[format] = NAMED[format]), (out.format = format));
    return out;
  };
  const schemas = Object.fromEntries((Object.entries(types) as [K, z.ZodType][]).map(([k, t]) => [k, tidy(jsonOf(t))])) as Record<K, unknown>;

  // A shape is the same wherever it's used, whatever that use says about it.
  const own = ({ description: _d, default: _v, title: _t, ...rest }: Json) => JSON.stringify(rest);
  const seen = new Map<string, number>();
  const each = (v: unknown, fn: (o: Json) => void): void => {
    if (Array.isArray(v)) v.forEach((x) => each(x, fn));
    else if (isObj(v)) (fn(v), Object.values(v).forEach((x) => each(x, fn)));
  };
  each(schemas, (o) => (o.type || o.anyOf) && seen.set(own(o), (seen.get(own(o)) ?? 0) + 1));
  const shapes: Json = {};
  const names = new Map<string, string>();
  const share = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(share);
    if (!isObj(v)) return v;
    const key = v.type || v.anyOf ? own(v) : "";
    const inside = () => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, share(x)]));
    if (key.length < WORTH || (seen.get(key) ?? 0) < 2) return inside();
    let name = names.get(key);
    if (!name) {
      const props = isObj(v.properties) ? v.properties : {};
      name = "focal" in props ? "Picture" : "transcript" in props && "position" in props ? "Narration" : `Shape${names.size + 1}`;
      names.set(key, name);
      const { description: _d, default: _v, title: _t, ...rest } = inside();
      shapes[name] = rest;
    }
    return { $ref: `#/shapes/${name}`, ...(v.description !== undefined && { description: v.description }), ...(v.default !== undefined && { default: v.default }) };
  };
  const shared = share(schemas) as Record<K, unknown>;
  return { ...shared, ...(Object.keys(shapes).length && { shapes }), ...(Object.keys(formats).length && { formats }) };
}

/**
 * A tool's input schema without what says nothing: the dialect, limits no number reaches, and that an open object is
 * open. Every app loads every tool's schema before the first question, so this is worth a tenth of the whole list.
 */
export function plainSchema(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(plainSchema);
  if (!isObj(v)) return v;
  return Object.fromEntries(
    Object.entries(v).flatMap(([k, x]) => {
      if (k === "$schema" && typeof x === "string") return [];
      if ((k === "maximum" && x === BIG) || (k === "minimum" && x === -BIG)) return [];
      if (k === "propertyNames" && isObj(x) && JSON.stringify(x) === '{"type":"string"}') return [];
      if (k === "additionalProperties" && isObj(x) && !Object.keys(x).length) return [];
      return [[k, plainSchema(x)]];
    }),
  );
}
