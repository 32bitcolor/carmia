/**
 * Slide text is a restricted HTML subset (CourseForge ADR 0003, plus the
 * <font color> and <h1>–<h4>/<blockquote> Storyline text can hold). Anything
 * else is unwrapped; attributes other than a[href] and font[color] are dropped.
 */
const ALLOWED = new Set(["P", "BR", "STRONG", "B", "EM", "I", "U", "S", "A", "CODE", "MARK", "SUB", "SUP", "UL", "OL", "LI", "SPAN", "FONT", "H1", "H2", "H3", "H4", "BLOCKQUOTE"]);
const SAFE_URL = /^(https?:|mailto:|#)/i;

export function sanitize(html: string): string {
  if (!/[<&]/.test(html)) return escapeText(html);
  if (typeof DOMParser === "undefined") return escapeText(html.replace(/<[^>]*>/g, ""));
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  clean(doc.body);
  return doc.body.innerHTML;
}

function clean(el: Element) {
  for (const child of [...el.children]) {
    clean(child);
    if (!ALLOWED.has(child.tagName)) {
      child.replaceWith(...child.childNodes);
      continue;
    }
    for (const a of [...child.attributes]) {
      const keep = (child.tagName === "A" && a.name === "href" && SAFE_URL.test(a.value)) || (child.tagName === "FONT" && a.name === "color" && /^#[0-9a-f]{3,8}$/i.test(a.value));
      if (!keep) child.removeAttribute(a.name);
    }
    if (child.tagName === "A") {
      child.setAttribute("target", "_blank");
      child.setAttribute("rel", "noopener noreferrer");
    }
  }
}

function escapeText(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
}
