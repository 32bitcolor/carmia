/** The editor's side of rich text formatting (packages/schema/src/text-style.ts says what's allowed and how it's stored). */
import { mathSource, letterCss, letterStyle, MAX_INDENT, paragraphCss, paragraphStyle, type LetterStyle, type ParagraphStyle } from "@carmia/schema/text-style";
import { Extension, InputRule, Mark, Node, type Editor } from "@tiptap/react";

/** Color, highlight, size, font and spacing of the selected letters: one span, one style. */
export const Letters = Mark.create({
  name: "letters",
  addAttributes: () => ({ look: { default: null, parseHTML: (el: HTMLElement) => letterCss(letterStyle(el.getAttribute("style"))) || null, renderHTML: () => ({}) } }),
  // A span can also carry a language: that mark reads the same element.
  parseHTML: () => [{ tag: "span[style]", consuming: false, getAttrs: (el) => (letterCss(letterStyle(el.getAttribute("style"))) ? null : false) }],
  renderHTML: ({ mark }) => {
    const l = letterStyle(mark.attrs.look as string);
    // The theme colors these on the canvas as it does for learners. (`stored` takes them out again.)
    return ["span", { style: letterCss(l), ...(l.color && { "data-ink": l.color }), ...(l.highlight && { "data-accent": l.highlight }) }, 0];
  },
});
/** The editor's HTML as it's stored: styles in their one form (the browser rewrites them), and no editor-only attributes. */
export const stored = (html: string) =>
  html.replace(/<(span|p|h[2-5]|li)\b([^>]*)>/g, (all, tag: string, attrs: string) => {
    const style = / style="([^"]*)"/.exec(attrs);
    if (!style) return all;
    const css = tag === "span" ? letterCss(letterStyle(style[1]!.replace(/&quot;/g, '"'))) : paragraphCss(paragraphStyle(style[1]));
    return `<${tag}${attrs.replace(/ (?:data-(?:ink|accent)|style)="[^"]*"/g, "")}${css && ` style="${css}"`}>`;
  });

/** A formula in the line: one piece, drawn as learners see it. Typing $$x^2$$ makes one. */
export const InlineMath = Node.create({
  name: "math",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ latex: { default: "", parseHTML: (el: HTMLElement) => mathSource(el.getAttribute("data-math")), renderHTML: (a) => ({ "data-math": mathSource(a.latex as string) }) } }),
  parseHTML: () => [{ tag: "span[data-math]", priority: 100 }],
  renderHTML: ({ HTMLAttributes }) => ["span", HTMLAttributes],
  renderText: ({ node }) => String(node.attrs.latex),
  addNodeView: () => ({ node }) => {
    const dom = document.createElement("span");
    let shown = "";
    const draw = (latex: string) => {
      shown = latex;
      dom.className = "cf-inlinemath ed-math";
      dom.setAttribute("aria-label", `Formula: ${latex}`);
      dom.setAttribute("role", "img");
      dom.textContent = latex || "?";
      void import("@carmia/blocks/math").then((m) => shown === latex && latex && (dom.innerHTML = m.mathHtml(latex)), () => {});
    };
    dom.contentEditable = "false";
    draw(String(node.attrs.latex));
    return { dom, update: (n) => n.type === node.type && (n.attrs.latex !== shown && draw(String(n.attrs.latex)), true), ignoreMutation: () => true };
  },
  addInputRules() {
    return [new InputRule({ find: /\$\$([^$]+)\$\$$/, handler: ({ state, range, match }) => void state.tr.replaceWith(range.from, range.to, this.type.create({ latex: mathSource(match[1]) })) })];
  },
});
/** The selected formula's LaTeX; null when none is selected. */
export const mathOf = (e: Editor): string | null => {
  const n = (e.state.selection as { node?: { type: { name: string }; attrs: { latex?: string } } }).node;
  return n?.type.name === "math" ? (n.attrs.latex ?? "") : null;
};

const BLOCKS = ["paragraph", "heading"];
/** Alignment, line height and indent of a paragraph (in a list, too) or heading. */
export const Paragraphs = Extension.create({
  name: "paragraphs",
  addGlobalAttributes: () => [
    {
      types: BLOCKS,
      attributes: {
        look: { default: null, parseHTML: (el: HTMLElement) => paragraphCss(paragraphStyle(el.getAttribute("style"))) || null, renderHTML: (a) => (a.look ? { style: a.look as string } : {}) },
      },
    },
  ],
});

export const lettersOf = (e: Editor): LetterStyle => letterStyle(e.getAttributes("letters").look as string | undefined);
/** Change some of the selection's letters, keeping what else each stretch of it has. */
export function setLetters(e: Editor, patch: { [K in keyof LetterStyle]?: LetterStyle[K] | undefined }) {
  e.chain()
    .focus()
    .command(({ tr, state }) => {
      const type = state.schema.marks.letters!;
      const { from, to } = state.selection;
      state.doc.nodesBetween(from, to, (node, pos) => {
        if (!node.isText) return;
        const [a, b] = [Math.max(from, pos), Math.min(to, pos + node.nodeSize)];
        const look = letterCss({ ...letterStyle(node.marks.find((m) => m.type === type)?.attrs.look as string | undefined), ...patch });
        tr.removeMark(a, b, type);
        if (look) tr.addMark(a, b, type.create({ look }));
      });
      return true;
    })
    .run();
}

const eachBlock = (e: Editor, fn: (p: ParagraphStyle) => ParagraphStyle) =>
  e
    .chain()
    .focus()
    .command(({ tr, state }) => {
      const { from, to } = state.selection;
      state.doc.nodesBetween(from, to, (node, pos, parent) => {
        // In a list, the paragraph inside carries it: the item's own marker stays put.
        if ((node.type.name !== "paragraph" && node.type.name !== "heading") || !parent) return;
        tr.setNodeAttribute(pos, "look", paragraphCss(fn(paragraphStyle(node.attrs.look as string | null))) || null);
      });
      return true;
    })
    .run();
export const paragraphOf = (e: Editor): ParagraphStyle => {
  const { $from } = e.state.selection;
  return paragraphStyle($from.parent.attrs.look as string | null);
};
export const setAlign = (e: Editor, align: ParagraphStyle["align"]) => eachBlock(e, (p) => ({ ...p, align }));
export const setLineHeight = (e: Editor, lineHeight: number | undefined) => eachBlock(e, (p) => ({ ...p, lineHeight }));
/** One step in or out: a list item goes a level deeper, a paragraph moves in from the edge. */
export function indent(e: Editor, by: 1 | -1) {
  if (e.isActive("listItem")) return void (by > 0 ? e.chain().focus().sinkListItem("listItem").run() : e.chain().focus().liftListItem("listItem").run());
  eachBlock(e, (p) => ({ ...p, indent: Math.max(0, Math.min(MAX_INDENT, (p.indent ?? 0) + by)) || undefined }));
}
export const canIndent = (e: Editor, by: 1 | -1) =>
  e.isActive("listItem") ? (by > 0 ? e.can().sinkListItem("listItem") : e.can().liftListItem("listItem")) : by > 0 ? (paragraphOf(e).indent ?? 0) < MAX_INDENT : (paragraphOf(e).indent ?? 0) > 0;

/** Back to plain text of the block's own style. Links, terms and languages mean something: they stay. */
export function clearFormatting(e: Editor) {
  let c = e.chain().focus();
  for (const m of ["bold", "italic", "underline", "strike", "highlight", "subscript", "superscript", "code", "letters"]) if (e.schema.marks[m]) c = c.unsetMark(m);
  if (e.isActive("heading")) c = c.setNode("paragraph");
  c.run();
  eachBlock(e, () => ({}));
}

const simple = (name: string, tag: "sub" | "sup", other: string) =>
  Mark.create({
    name,
    excludes: other,
    parseHTML: () => [{ tag }],
    renderHTML: () => [tag, 0],
  });
export const Subscript = simple("subscript", "sub", "superscript");
export const Superscript = simple("superscript", "sup", "subscript");

/** Word and web pages bring their own look; only text copied from an editor here keeps its formatting. */
export const withoutPastedLook = (html: string) => (/data-pm-slice/.test(html) ? html : html.replace(/(<[a-z][^>]*?)\s(?:style|class|color|bgcolor|face|align)=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "$1").replace(/(<[a-z][^>]*?)\s(?:style|class|color|bgcolor|face|align)=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "$1"));

/** Where a web link opens (`data-open`): a new tab unless it says otherwise. */
export const LinkOpensIn = Extension.create({
  name: "linkOpensIn",
  addGlobalAttributes: () => [
    {
      types: ["link"],
      attributes: {
        opens: {
          default: null,
          parseHTML: (el: HTMLElement) => (/^(window|same)$/.test(el.getAttribute("data-open") ?? "") ? el.getAttribute("data-open") : null),
          renderHTML: (a: Record<string, unknown>) => (a.opens ? { "data-open": a.opens } : {}),
        },
      },
    },
  ],
});
