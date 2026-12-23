import katex from "katex";

/** A formula inside a sentence, as MathML: browsers draw it and screen readers read it, with no math fonts to ship. */
export const mathHtml = (latex: string) => katex.renderToString(latex, { output: "mathml", displayMode: false, throwOnError: false, errorColor: "currentColor", trust: false });

/** What's wrong with it, in KaTeX's words; null when it's fine. */
export function mathError(latex: string): string | null {
  try {
    katex.renderToString(latex, { output: "mathml", throwOnError: true, trust: false });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message.replace(/^KaTeX parse error: /, "") : "This isn't valid LaTeX.";
  }
}
