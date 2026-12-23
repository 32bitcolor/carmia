# ADR 0003: Rich text is a restricted HTML subset

**Status:** accepted (Phase 0)

**Decision.** Rich text is stored as HTML limited to p, br, strong, em, u, s, a[href], code, mark, sub, sup, ul, ol, li and span[lang] (a phrase in another language, added December 2026). Humans (via Tiptap), LLMs (via MCP) and importers (Rise) can all read and write it without a bespoke JSON format. The player sanitizes with an allow-list before rendering.

**Revisit if** collaborative editing (Yjs + Tiptap) needs ProseMirror JSON as the storage form. It can be converted losslessly for this subset.
