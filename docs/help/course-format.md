---
title: Course format reference
summary: The JSON course document: course, lessons, and every block's fields. Generated from the schema.
section: Running Carmia
order: 4
---

A Carmia course is one JSON document, validated by the schema in `packages/schema` (MIT licensed). It's what **Export → Course file** downloads, what `create_course` and `get_course` exchange over MCP, and what every export embeds. This reference is generated from the schema, so it always matches your version.

- **Ids** are any short strings, unique within their list. The studio and MCP fill them in when they're missing.
- **Rich text** fields hold a small HTML subset: `p`, `br`, `strong`, `em`, `u`, `s`, `a[href]`, `code`, `mark`, `sub`, `sup`, `ul`, `ol`, `li`, and `span[lang]` around a phrase in another language (`<span lang="fr">déjà vu</span>`). Glossary terms are linked with `<a href="#term:ID">`, footnotes with `<a href="#fn:ID">`, and other lessons with `<a href="#lesson:ID">`.
- **Plain text** fields (titles, headings, labels) hold no HTML. Words in another language that appear in them go in the course's `phrases` list: `{ "id": "p1", "text": "déjà vu", "lang": "fr" }`. Whole words match, capitals included, wherever they appear in plain text.
- Translation (XLIFF and `get_translation_units`) extracts both kinds of text.
- **Media** fields are `{ src, alt, decorative?, focal?, width?, height?, credit? }`.
- The full JSON Schema can be generated with `pnpm schema:json`, and an MCP client can read any block's schema and an example with `get_block_schema`.

{{course-format}}
