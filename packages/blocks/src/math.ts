import katex from "katex";

/**
 * A formula inside a sentence, as MathML: browsers draw it and screen readers read it, with no math fonts to ship.
 * It takes the color of the words around it, which is solved for contrast; colors of its own (\color, or KaTeX's for a
 * command it refuses) wouldn't be, so they're dropped.
 */
export const mathHtml = (latex: string) => katex.renderToString(latex, { output: "mathml", displayMode: false, throwOnError: false, trust: false }).replace(/ (?:mathcolor|mathbackground)="[^"]*"/g, "").replace(/(<span class="katex-error"[^>]*?) style="[^"]*"/g, "$1");

/** What's wrong with it, in KaTeX's words; null when it's fine. */
export function mathError(latex: string): string | null {
  try {
    katex.renderToString(latex, { output: "mathml", throwOnError: true, trust: false });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message.replace(/^KaTeX parse error: /, "") : "This isn't valid LaTeX.";
  }
}
