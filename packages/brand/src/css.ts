import { normalizeColor } from "./colors.ts";
import { emptyDraft, type Draft } from "./draft.ts";
import { fallbackOf, primaryFamily } from "./fonts.ts";
import { fontRole } from "./tokens.ts";

const DARK_SCOPE = /\.dark\b|\[data-(theme|mode|color-scheme)=["']?dark|prefers-color-scheme:\s*dark/i;

interface Decl {
  selector: string;
  prop: string;
  value: string;
}

/** A tolerant CSS walk: declarations with the selector chain they sit in. Dark-mode scopes are skipped. */
function declarations(css: string): Decl[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: Decl[] = [];
  const stack: string[] = [];
  let buf = "";
  for (const ch of src) {
    if (ch === "{") {
      stack.push(buf.trim());
      buf = "";
    } else if (ch === "}" || ch === ";") {
      const text = buf.trim();
      buf = "";
      const i = text.indexOf(":");
      if (i > 0 && stack.length && !stack.some((s) => DARK_SCOPE.test(s))) out.push({ selector: stack.join(" "), prop: text.slice(0, i).trim().toLowerCase(), value: text.slice(i + 1).trim() });
      if (ch === "}") stack.pop();
    } else buf += ch;
  }
  return out;
}

const lengthPx = (v: string): number | null => {
  const m = v.trim().match(/^([\d.]+)(px|rem|em)?$/);
  return m ? Number(m[1]) * (m[2] === "rem" || m[2] === "em" ? 16 : 1) : null;
};

/**
 * CSS variable sheets, Tailwind v4 `@theme` blocks and shadcn themes
 * (`--primary: 222 47% 11%`), plus plain rules for body/headings/buttons.
 */
export function parseCss(css: string, origin = "theme.css"): Draft {
  const d = emptyDraft("css", origin);
  const decls = declarations(css);
  const vars = new Map<string, string>();
  for (const x of decls) if (x.prop.startsWith("--") && !vars.has(x.prop)) vars.set(x.prop, x.value);
  const resolve = (v: string, depth = 0): string =>
    depth > 8 ? v : v.replace(/var\((--[\w-]+)(?:\s*,\s*([^)]+))?\)/g, (_, n: string, fb?: string) => resolve(vars.get(n) ?? fb ?? "", depth + 1));

  const radii: { name: string; v: number }[] = [];
  for (const [name, raw] of vars) {
    const value = resolve(raw);
    if (/^--(font|typeface|family)/.test(name) && !/size|weight|leading|tracking|feature|variation/.test(name)) {
      const fam = primaryFamily(value);
      if (fam) d.fonts.push({ family: fam, role: fontRole(name.replace(/^--font-?/, "")) ?? (/sans$/.test(name) ? "body" : undefined), fallback: fallbackOf(value), score: 3 });
      continue;
    }
    if (/radius/.test(name)) {
      const r = lengthPx(value);
      if (r !== null && r < 200) radii.push({ name, v: r });
      continue;
    }
    if (/shadow|size|width|height|spacing|space|duration|ease|z-index|opacity|breakpoint|leading|tracking|weight/.test(name)) continue;
    const hex = normalizeColor(value);
    if (hex) d.colors.push({ value: hex, name: name.replace(/^--(color-|colors-)?/, ""), weight: 1 });
  }

  // Plain rules: what body text, headings and buttons actually use.
  for (const x of decls) {
    if (x.prop.startsWith("--")) continue;
    const sel = x.selector.toLowerCase();
    const value = resolve(x.value);
    if (x.prop === "font-family") {
      const fam = primaryFamily(value);
      if (!fam) continue;
      const role = /\bh[1-3]\b|heading|title|display/.test(sel) ? "heading" : /\b(body|html|:root|p)\b/.test(sel) ? "body" : undefined;
      if (role) d.fonts.push({ family: fam, role, fallback: fallbackOf(value), score: 2 });
    } else if ((x.prop === "background-color" || x.prop === "background") && /\b(btn|button|cta)\b/.test(sel) && !/:hover|:focus|:active|disabled/.test(sel)) {
      const hex = normalizeColor(value.split(/\s(?![^(]*\))/)[0] ?? value);
      if (hex) d.colors.push({ value: hex, context: "button", weight: 2 });
    } else if (x.prop === "border-radius" && /\b(btn|button|card)\b/.test(sel)) {
      const r = lengthPx(value);
      if (r !== null) radii.push({ name: "button", v: r });
    }
  }
  const preferred = radii.find((r) => /^--radius$|md|base|default|button/.test(r.name)) ?? radii[Math.floor(radii.length / 2)];
  if (preferred) d.radius = preferred.v;
  if (!d.colors.length && !d.fonts.length) d.notes.push(`No colours or fonts were found in ${origin}.`);
  return d;
}

/**
 * Tailwind v3 `tailwind.config.{js,ts}`: read `colors`, `fontFamily` and
 * `borderRadius` with a tolerant scanner (the config is never executed).
 */
export function parseTailwindConfig(js: string, origin = "tailwind.config.js"): Draft {
  const d = emptyDraft("css", origin);
  const src = js.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const path: string[] = [];
  const re = /(['"]?)([\w-]+)\1\s*:\s*(\{|\[[^\]]*\]|'[^']*'|"[^"]*"|`[^`]*`)|\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[0] === "}") {
      path.pop();
      continue;
    }
    const key = m[2]!;
    const val = m[3]!;
    if (val === "{") {
      path.push(key);
      continue;
    }
    const section = path.find((p) => p === "colors" || p === "fontFamily" || p === "borderRadius");
    const name = [...path.slice(path.indexOf(section ?? "") + 1), key].join("-").replace(/-DEFAULT$/, "");
    const text = val.replace(/^[\['"`]|[\]'"`]$/g, "");
    if (section === "colors") {
      const hex = normalizeColor(text);
      if (hex) d.colors.push({ value: hex, name, weight: 1 });
    } else if (section === "fontFamily") {
      const list = val.startsWith("[") ? val.slice(1, -1).replace(/['"`]/g, "") : text;
      const fam = primaryFamily(list);
      if (fam) d.fonts.push({ family: fam, role: fontRole(key), fallback: fallbackOf(list), score: 3 });
    } else if (section === "borderRadius" && /^(DEFAULT|md|lg)$/.test(key)) {
      const r = lengthPx(text);
      if (r !== null) d.radius ??= r;
    }
  }
  if (!d.colors.length && !d.fonts.length) d.notes.push(`No colours or fonts were found in ${origin}.`);
  return d;
}
