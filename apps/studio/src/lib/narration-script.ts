/** Everything a learner reads in a block, as plain text (the default script for an AI voice). */
export function blockScript(v: unknown, key = ""): string {
  if (typeof v === "string") {
    if (/^(id|src|href|url|variant|type|lang|kind|style|correct|next|target|icon|color|colors|characterId|emotion|layout|alt|credit|aspect)$/i.test(key)) return "";
    if (/^(https?:|data:|media:|#|\/)/.test(v)) return "";
    return v
      .replace(/<\/(p|li|h\d)>/g, "\n")
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
  }
  if (Array.isArray(v)) return v.map((x) => blockScript(x, key)).filter(Boolean).join("\n");
  if (v && typeof v === "object") return Object.entries(v).map(([k, x]) => blockScript(x, k)).filter(Boolean).join("\n");
  return "";
}
