import type { Condition, Operand, VarValue } from "../schema.ts";

/**
 * How a value shows in a %Variable% reference: numbers round to 2 decimals
 * with trailing zeros dropped (spec §5, S). Booleans: SPEC-U (spelling of
 * True/False in references is unverified).
 */
export function formatValue(v: VarValue | undefined): string {
  if (v === undefined) return "";
  if (typeof v === "number") return String(Math.round(v * 100) / 100);
  if (typeof v === "boolean") return v ? "True" : "False";
  return v;
}

/** Replace %Name% / %Project.SlideNumber% references. Unknown names are left as typed. */
export function interpolate(text: string, get: (name: string) => VarValue | undefined): string {
  if (!text.includes("%")) return text;
  return text.replace(/%([A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)?)%/g, (m, name: string) => {
    const v = get(name);
    return v === undefined ? m : formatValue(v);
  });
}

export function operandValue(o: Operand, get: (name: string) => VarValue | undefined): VarValue | undefined {
  return "variable" in o ? get(o.variable) : o.value;
}

const num = (v: VarValue | undefined) => (typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : Number(v ?? 0));
const str = (v: VarValue | undefined) => (typeof v === "string" ? v : formatValue(v));

/** One variable comparison. Number ops compare numerically, text ops as strings. */
export function compare(op: Extract<Condition, { kind: "variable" }>["op"], a: VarValue | undefined, b: VarValue | undefined, b2?: VarValue): boolean {
  switch (op) {
    case "eq":
      return typeof a === "number" || typeof b === "number" ? num(a) === num(b) : typeof a === "boolean" || typeof b === "boolean" ? Boolean(a) === toBool(b) : str(a) === str(b);
    case "neq":
      return !compare("eq", a, b);
    case "eqIgnoreCase":
      return str(a).toLowerCase() === str(b).toLowerCase();
    case "neqIgnoreCase":
      return str(a).toLowerCase() !== str(b).toLowerCase();
    case "lt":
      return num(a) < num(b);
    case "gt":
      return num(a) > num(b);
    case "lte":
      return num(a) <= num(b);
    case "gte":
      return num(a) >= num(b);
    // Between is inclusive at both ends (spec §5, V).
    case "between":
      return num(a) >= Math.min(num(b), num(b2)) && num(a) <= Math.max(num(b), num(b2));
    case "notBetween":
      return !compare("between", a, b, b2);
    case "contains":
      return str(a).toLowerCase().includes(str(b).toLowerCase());
    case "notContains":
      return !str(a).toLowerCase().includes(str(b).toLowerCase());
  }
}

function toBool(v: VarValue | undefined) {
  return typeof v === "string" ? v.toLowerCase() === "true" : Boolean(v);
}

/**
 * Join conditions left to right: ((c1 op c2) op c3)… Storyline's precedence for
 * mixed AND/OR is unverified (SPEC-U §16 #3).
 */
export function joinConditions(conds: readonly Condition[], test: (c: Condition) => boolean): boolean {
  let acc = true;
  conds.forEach((c, i) => {
    const r = test(c);
    acc = i === 0 ? r : c.join === "or" ? acc || r : acc && r;
  });
  return acc;
}

/** Normalise a key combo so "shift+ctrl+k" matches "Ctrl+Shift+K". */
export function normalizeKey(k: string): string {
  const parts = k.split("+").map((p) => p.trim()).filter(Boolean);
  const mods = new Set<string>();
  let key = "";
  for (const p of parts) {
    const l = p.toLowerCase();
    if (l === "ctrl" || l === "control") mods.add("Ctrl");
    else if (l === "alt" || l === "option") mods.add("Alt");
    else if (l === "shift") mods.add("Shift");
    else if (l === "meta" || l === "cmd") mods.add("Meta");
    else key = p.length === 1 ? p.toUpperCase() : p[0]!.toUpperCase() + p.slice(1);
  }
  return [...["Ctrl", "Alt", "Shift", "Meta"].filter((m) => mods.has(m)), key].join("+");
}
