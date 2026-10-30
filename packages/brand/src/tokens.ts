import { normalizeColor } from "./colors.ts";
import { emptyDraft, type Draft } from "./draft.ts";
import { fallbackOf, primaryFamily } from "./fonts.ts";

interface Token {
  path: string[];
  type?: string;
  value: unknown;
}

const META = new Set(["$themes", "$metadata", "$extensions", "$description", "$schema"]);

/** Every token in a DTCG / Tokens Studio / Style Dictionary / Figma-variables tree. */
function collect(node: unknown, path: string[], inherited: string | undefined, out: Token[]) {
  if (Array.isArray(node)) {
    // Figma-style exports: [{ name: "primary/500", type: "COLOR", value | valuesByMode }]
    for (const item of node) {
      if (item && typeof item === "object" && typeof (item as { name?: unknown }).name === "string") {
        const it = item as { name: string; type?: string; resolvedType?: string; value?: unknown; valuesByMode?: Record<string, unknown> };
        const value = it.value ?? (it.valuesByMode ? Object.values(it.valuesByMode)[0] : undefined);
        if (value !== undefined && typeof value !== "object") out.push({ path: [...path, ...it.name.split("/")], type: (it.type ?? it.resolvedType)?.toLowerCase(), value });
        else if (value && typeof value === "object" && "r" in value) out.push({ path: [...path, ...it.name.split("/")], type: "color", value });
        else collect(item, [...path, it.name], inherited, out);
      } else collect(item, path, inherited, out);
    }
    return;
  }
  if (!node || typeof node !== "object") return;
  const o = node as Record<string, unknown>;
  const type = (o.$type ?? (typeof o.type === "string" ? o.type : undefined) ?? inherited) as string | undefined;
  if ("$value" in o || ("value" in o && (typeof o.value !== "object" || o.value === null || "fontFamily" in (o.value as object) || "hex" in (o.value as object) || "components" in (o.value as object)))) {
    out.push({ path, type: type?.toLowerCase(), value: o.$value ?? o.value });
    return;
  }
  for (const [k, v] of Object.entries(o)) if (!META.has(k) && !(k.startsWith("$") && k !== "$value")) collect(v, [...path, k], type, out);
}

/** DTCG 2025.10 colour objects, Figma {r,g,b,a} (0..1), or plain strings. */
function colorValue(v: unknown): string | null {
  if (typeof v === "string") return normalizeColor(v);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.hex === "string") return normalizeColor(o.hex);
    if (Array.isArray(o.components) && typeof o.colorSpace === "string") {
      const [a, b, c] = o.components as number[];
      const cs = o.colorSpace;
      if (cs === "srgb") return normalizeColor(`rgb(${a! * 255} ${b! * 255} ${c! * 255})`);
      if (cs === "oklch" || cs === "oklab" || cs === "hsl" || cs === "lab" || cs === "lch") return normalizeColor(`${cs}(${a} ${b}${cs === "hsl" ? "%" : ""} ${c}${cs === "hsl" ? "%" : ""})`);
      if (cs === "display-p3") return normalizeColor(`color(display-p3 ${a} ${b} ${c})`);
    }
    if (typeof o.r === "number" && typeof o.g === "number" && typeof o.b === "number") return normalizeColor(`rgb(${o.r * 255} ${o.g * 255} ${(o.b as number) * 255})`);
  }
  return null;
}

const px = (v: unknown): number | null => {
  if (typeof v === "number") return v;
  if (v && typeof v === "object" && "value" in v) {
    const d = v as { value: number; unit?: string };
    return d.unit === "rem" ? d.value * 16 : d.value;
  }
  if (typeof v !== "string") return null;
  const m = v.trim().match(/^([\d.]+)(px|rem|em)?$/);
  return m ? Number(m[1]) * (m[2] === "rem" || m[2] === "em" ? 16 : 1) : null;
};

export const fontRole = (name: string): "heading" | "body" | undefined =>
  /head|display|title|h[1-3]\b|hero|brand/i.test(name) ? "heading" : /body|text|base|copy|paragraph|sans|default|primary|ui/i.test(name) ? "body" : undefined;

/** Parse a design-token JSON file into importer evidence. */
export function parseTokens(json: string | unknown, origin = "tokens.json"): Draft {
  const d = emptyDraft("tokens", origin);
  let data: unknown = json;
  if (typeof json === "string") {
    try {
      data = JSON.parse(json);
    } catch {
      d.notes.push(`${origin} isn't valid JSON.`);
      return d;
    }
  }
  const tokens: Token[] = [];
  collect(data, [], undefined, tokens);
  const byPath = new Map(tokens.map((t) => [t.path.join("."), t]));

  // Resolve {group.token} aliases (DTCG and Tokens Studio share this syntax).
  const resolve = (v: unknown, depth = 0): unknown => {
    if (typeof v === "string" && depth < 10) {
      const m = v.match(/^\{([^}]+)\}$/);
      if (m) return resolve(byPath.get(m[1]!)?.value, depth + 1);
    }
    return v;
  };

  const radii: { name: string; v: number }[] = [];
  for (const t of tokens) {
    const name = t.path.join(".");
    const value = resolve(t.value);
    const type = t.type ?? "";
    const looksColor = type === "color" || (!type && typeof value === "string" && /^#|^rgb|^hsl|^oklch/.test(value));
    if (looksColor) {
      const hex = colorValue(value);
      if (hex) d.colors.push({ value: hex, name, weight: 1 });
      continue;
    }
    if (type === "fontfamily" || type === "fontfamilies" || /font.?family/i.test(name)) {
      const list = Array.isArray(value) ? value.join(", ") : String(value ?? "");
      const fam = primaryFamily(list);
      if (fam) d.fonts.push({ family: fam, role: fontRole(name), fallback: fallbackOf(list), score: 3 });
      continue;
    }
    if (type === "typography" && value && typeof value === "object") {
      const v = value as { fontFamily?: unknown; fontWeight?: unknown };
      const list = Array.isArray(v.fontFamily) ? v.fontFamily.join(", ") : String(resolve(v.fontFamily) ?? "");
      const fam = primaryFamily(list);
      const weight = Number(resolve(v.fontWeight));
      if (fam) d.fonts.push({ family: fam, role: fontRole(name), fallback: fallbackOf(list), ...(weight >= 100 && { weight }), score: 2 });
      continue;
    }
    if (/radius|rounded|corner/i.test(name) || type === "borderradius") {
      const r = px(value);
      if (r !== null && r < 200) radii.push({ name, v: r });
    }
  }
  const preferred = radii.find((r) => /\b(md|base|default|medium|button)\b/i.test(r.name.replace(/[.-]/g, " "))) ?? radii.sort((a, b) => a.v - b.v)[Math.floor(radii.length / 2)];
  if (preferred) d.radius = preferred.v;
  if (!d.colors.length && !d.fonts.length) d.notes.push(`No colour or font tokens were found in ${origin}.`);
  return d;
}
