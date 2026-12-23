# ADR 0003: Rich text is a restricted HTML subset

**Status:** accepted (Phase 0)

**Decision.** Rich text is stored as HTML limited to p, br, strong, em, u, s, a[href], code, mark, sub, sup, ul, ol, li and span[lang] (a phrase in another language, added December 2026). Humans (via Tiptap), LLMs (via MCP) and importers (Rise) can all read and write it without a bespoke JSON format. The player sanitizes with an allow-list before rendering.

**Formatting (December 2026).** Rich text may also use h2 to h5, and a short list of styles: text-align, line-height and margin-left on a paragraph or heading; color, background-color, font-size, font-family (heading or body) and letter-spacing on a span. `packages/schema/src/text-style.ts` is the only code that reads or writes them, strictly and in one form, so no other CSS reaches a learner. The author's text colors are solved for contrast per surface by the theme (`data-ink`), and a highlight brings its own text color. Headings, names and captions (`InlineText`) are plain words until some are formatted.

**Revisit if** collaborative editing (Yjs + Tiptap) needs ProseMirror JSON as the storage form. It can be converted losslessly for this subset.
