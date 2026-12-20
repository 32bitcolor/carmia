/**
 * Interaction states in captured CSS.
 *
 * A capture never has a pointer over it, focus in it or a dialog shown with showModal(), so selectors
 * like `.btn:hover` or `dialog:modal` can't match there. Each selector that uses one of these states
 * also gets a variant where the state is an attribute instead:
 *
 *   :hover → [data-cf-hover]      (set at capture time on what was hovered, and by the editor's Force hover)
 *   :focus, :focus-visible, :focus-within → [data-cf-focus], [data-cf-focus-visible], [data-cf-focus-within]
 *   :modal → [data-cf-modal]      :popover-open → [data-cf-popover-open]
 *
 * Pure text work over whole stylesheets: nested rules, @media/@supports/@layer/@container blocks,
 * :is()/:where()/:not()/:has() and selector lists are all handled. At-rule preludes
 * (`@media (hover: hover)`) are never touched.
 */

const STATE = /(?<!:):(hover|focus-visible|focus-within|focus|modal|popover-open)(?![\w-])/g;
const ANY_STATE = /(?<!:):(?:hover|focus-visible|focus-within|focus|modal|popover-open)(?![\w-])/;
/** Pseudo-elements (an attribute selector can't follow one in the same compound). */
const PSEUDO_EL = /::|:(?:before|after|first-line|first-letter)(?![\w-])/;

/** The attribute a state becomes. */
export const STATE_ATTR = {
  hover: "data-cf-hover",
  focus: "data-cf-focus",
  "focus-visible": "data-cf-focus-visible",
  "focus-within": "data-cf-focus-within",
  modal: "data-cf-modal",
  "popover-open": "data-cf-popover-open",
} as const;

/** Split a selector list on its top-level commas. */
export function splitSelectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0, start = 0, quote = "";
  for (let i = 0; i < list.length; i++) {
    const c = list[i]!;
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "\\") i++;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && depth === 0) {
      out.push(list.slice(start, i));
      start = i + 1;
    }
  }
  out.push(list.slice(start));
  return out;
}

/** The variant of one selector, or null when it has no state or the variant wouldn't be valid. */
function variant(sel: string): string | null {
  if (!ANY_STATE.test(sel)) return null;
  // `::part(x):hover`, `::-webkit-scrollbar-thumb:hover`: a state after a pseudo-element in the same
  // compound can't become an attribute selector.
  for (const m of sel.matchAll(STATE)) {
    const before = sel.slice(0, m.index);
    const compound = before.slice(Math.max(before.lastIndexOf(" "), before.lastIndexOf(">"), before.lastIndexOf("+"), before.lastIndexOf("~")) + 1);
    if (PSEUDO_EL.test(compound)) return null;
  }
  const v = sel.replace(STATE, (_m, s: keyof typeof STATE_ATTR) => `[${STATE_ATTR[s]}]`).trim();
  // :is() is forgiving: should a variant ever be invalid, only it is dropped, never the page's own rule.
  // It can't hold pseudo-elements, :host or relative selectors, which are written as they are.
  if (PSEUDO_EL.test(v) || /:host\b/.test(v) || /^[>+~]/.test(v)) return v;
  return `:is(${v})`;
}

/** A style rule's selector list with state variants added (unchanged when it has none). */
export function rewriteSelectorList(list: string): string {
  if (!ANY_STATE.test(list)) return list;
  const extra = splitSelectors(list).map(variant).filter((v): v is string => !!v);
  return extra.length ? `${list.trimEnd()}, ${extra.join(", ")}` : list;
}

/** Add state variants to every style rule in a stylesheet's text. */
export function rewriteStates(css: string): string {
  if (!ANY_STATE.test(css)) return css;
  let out = "";
  let last = 0; // copied up to here
  let start = 0; // where the current prelude starts
  let paren = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i]!;
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 1;
      continue;
    }
    if (c === '"' || c === "'") {
      for (i++; i < css.length && css[i] !== c; i++) if (css[i] === "\\") i++;
      continue;
    }
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === "(") paren++;
    else if (c === ")") paren = Math.max(0, paren - 1);
    else if (paren) continue;
    else if (c === ";" || c === "}") start = i + 1;
    else if (c === "{") {
      const prelude = css.slice(start, i).replace(/\/\*[\s\S]*?\*\//g, " ");
      if (!prelude.trimStart().startsWith("@") && ANY_STATE.test(prelude)) {
        const lead = /^\s*/.exec(prelude)![0], trail = /\s*$/.exec(prelude)![0];
        out += css.slice(last, start) + lead + rewriteSelectorList(prelude.trim()) + trail;
        last = i;
      }
      start = i + 1;
    }
  }
  return out + css.slice(last);
}
