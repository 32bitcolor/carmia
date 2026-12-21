# Capture editor: contract between engine and UI

The op types are defined in `packages/capture/src/ops.ts`. This file covers the rest: how drafts and versions work, the engine's functions and the HTTP API. The engine owner implements all of this. The UI owner codes against it, stubbing anything that isn't merged yet.

## Drafts and versions

- Every edit **autosaves to a draft**: one draft per capture, holding `baseVersion` and `ops[]`. No version is created per keystroke.
- **Publish changes** turns the draft into a new `WebCaptureVersion` (`source: "edit"`, `ops` = the draft's ops, html = base with the ops applied) and clears the draft. A capture's current version (`WebCapture.version`) is what viewers, courses and MCP read.
- **Discard changes** deletes the draft.
- **Restore version n** creates a new version that copies version n's HTML (`source: "restore"`, `ops: []`). History is never rewritten.
- **Undo and redo** belong to the editor. Undo pops the last op and saves the shorter list. Redo pushes it back.
- If the capture's version moves while a draft exists (a recapture, or a restore elsewhere), the draft PUT returns **409**, with the current version.

## Engine (`packages/capture`)

Two entry points: `@carmia/capture` (browser and server: needs a DOM, or `DOMParser` for strings) and `@carmia/capture/server` (Node: registers linkedom as the parser, and adds the string-in, string-out functions). Importing the server entry once also makes the main entry's string functions work in Node.

| Function | What it does |
|---|---|
| `applyOpsToDocument(doc: Document, ops: CaptureOp[], opts?): { skipped: number[] }` | Works on a real DOM. The UI runs it in the editor's same-origin iframe for live preview (shadow roots and srcdoc frames included). On a rendered document (renderCapture's CSP meta carries `data-cf-render`) asset references are written as `/api/captures/assets/<sha>` automatically; pass `opts.assetUrl` to use another form. IMAGE/BACKGROUND write, and image FIND_REPLACE matches by sha in both the `cf-asset:` and the asset-route form; `opts.onSkip(index, reason)` says why an op was skipped |
| `applyOps(html, ops, opts?): ApplyResult` (`/server`) | Server-side. Same result as above, serialized faithfully (data-cf, srcdoc, `<template shadowrootmode>`) |
| `parseOps(input)` / `isCaptureOp(op)` | Validate ops from outside: `{ ops, errors }` |
| `outline(source: string \| Document, opts?)` → `{ nodes, total, truncated }` | The compact outline: `{ id, parent, depth, tag, role?, name?, text?, value?, placeholder?, flags?, children }` per element. Default: meaningful elements; `all: true` for the full element tree ("Show elements"); `root` for a subtree. Flags: hidden, blurred Npx, redacted, passthrough, hover, overlay? (likely overlay), scroll, tether→id, scroll-sync→id, typing, date, embed, frame, shadow, checked, selected, disabled, expanded, current. `outlineText(o)` formats it for assistants |
| `findMatches(source, kind, find, opts?)` → `{ matches: { id, where, before, match, after }[], total }` | Find & replace preview with exactly the reach of the FIND_REPLACE op (`where`: text, value, alt, title, aria-label, placeholder, href, src, srcset, style, stylesheet, fill…) |
| `resolveAnchor(outline, intent, limit?)` | Ranked `{ id, score, tag, role, label, why }` candidates for a description |
| `attachCapturePlayer(iframe, opts?)` → `{ refresh(), destroy() }` | The player (runs in the parent page): scroll offsets, tether, scroll sync, typing, up-to-date dates, video embeds laid over their placeholders. Each feature can be switched off (the editor will want `typing: false`) |
| `forSnapshot(html, now?)` (`/server`) | Dates freshened and SCROLL offsets as scroll positions, for still images (MCP's view_capture) |

Behavior every op follows:
- **Fresh ids are deterministic:** new elements get `${target}-<letter><k>` with the smallest free k (`-h` HTML, `-i` INSERT, `-v` EMBED, `-t` UP_TO_DATE spans; a DUPLICATE copy's descendants get `${newId}-<k>`). Replaying the same ops on the same base gives the same ids, so the editor's preview and the server agree. HTML keeps data-cf ids already in the markup when they are free, so anchors survive Edit HTML.
- **Idempotent where possible** (applying the same op twice = once): everything except INSERT and EMBED. DUPLICATE is a no-op once `newId` exists.
- **Sanitizing:** HTML and INSERT go through `sanitize()` and then a DOM pass (no script, frames, objects, handlers, `javascript:`/`data:text/html` URLs, unsafe inline CSS). INSERT also refuses forms and form fields. STYLE values are checked (no `;{}`, `url()` only for `cf-asset:`, `data:image/` or `#`).
- **REDACT** rewrites letters to x/X, digits to 0 and symbols to •, keeping spaces and punctuation, in text, input values, `alt`, `title`, `aria-label`, `aria-description`, `aria-valuetext`, `placeholder`, `label`, `content`, tooltip data attributes and mailto/tel links, below the target (frames and shadow roots included), never in CSS. The target gets `data-cf-redacted`.
- **FORCE_HOVER** works on any capture: the first time it's switched on, the engine rewrites the capture's `:hover` selectors to also match `[data-cf-hover]`. The target gets `data-cf-hover="self"`, its ancestors (across shadow roots and frames) `"in"`.
- **UP_TO_DATE** requires `dateText` to parse with `format` (English Day.js tokens). A range start becomes its own span `{ format, of: endSpanId, minus: ms }`.
- **EMBED** stores a placeholder (`data-cf-embed` = the provider's embed URL; YouTube via youtube-nocookie). The capture frame can't run a video player, so the player overlays the real one.
- **SCROLL** without `offset` or `lock` keeps the other; offset 0 and lock false remove the attribute. The player climbs to the nearest scrollable ancestor.

The renderer adds `OP_CSS` to the main document, every srcdoc frame and every shadow root: hidden, blur (1–30 px), passthrough (on html/body it restores clicks instead), scroll lock and the embed placeholder.

## HTTP API (studio; session cookie or personal token, organization-scoped)

| Method and path | Body → response |
|---|---|
| `GET /api/captures/:id/edit` | → `{ capture: { id, name, title, url, viewport, version, collectionId, scroll }, draft: CaptureDraft \| null, versions: [{ n, source, createdAt, edits, createdBy: { name, email } }] }` (versions newest first) |
| `PUT /api/captures/:id/draft` | `{ baseVersion, ops }` → `{ draft }`. 409 `{ error, current, version, draft }` if the base is stale (`current` = `version` = the capture's current version; every 409 from these routes has this body); 400 `{ error, errors }` for malformed ops (up to 5000 ops, 8 MB) |
| `DELETE /api/captures/:id/draft` | → 204 |
| `POST /api/captures/:id/publish` | → `{ version, skipped, published }` (applies the draft, creates the version, clears the draft; `published: false` when there was nothing to publish). 409 if the draft's base is stale |
| `POST /api/captures/:id/versions/:n/restore` | → `{ version }` |
| `GET /api/captures/:id/render?v=n` | Exists today. The editor loads the **base** version this way and applies the draft's ops client-side |
| `GET /api/captures/:id/render?draft=1` | The render with the draft applied (for previews) |
| `POST /api/captures/assets/upload` | multipart `file` → 201 `{ sha256, mime }` (for Replace image and Background). PNG, JPEG, GIF, WebP, AVIF or SVG, sniffed from the bytes; 20 MB at most |

Restore and an assistant's apply keep an open draft: it moves onto the new version (its ops still apply by id), and the editor's next autosave gets a 409 and reloads. Publish, restore and discard are audited (`webcapture.edited`, `webcapture.restored`, `webcapture.draft-discarded`).

## MCP (engine owner)

The editor is fully usable through MCP (`apps/studio/src/lib/mcp/tools/capture-editing.ts`); the ops are a zod union with a description per op.

- `get_capture_outline({ capture_id, draft?, root?, all?, max_nodes? })` → the outline text, plus `version` and `draft_edits` (structured).
- `resolve_capture_anchor({ capture_id, intent, draft?, limit? })` → ranked candidate ids, matched on the outline's text and roles.
- `apply_capture_edits({ capture_id, ops, expected_version? })` → saves the ops *and publishes them* (one call, one version). Returns `{ version, applied, skipped: [{ index, op, reason }], draft_kept? }`.
- `save_capture_draft({ capture_id, ops, expected_version? })` → appends to the draft without publishing, for a person to review in the editor. Returns `{ base_version, draft_edits, skipped, editor_url }`.
- `get_capture_draft`, `publish_capture_draft`, `discard_capture_draft`.
- `list_capture_versions({ capture_id, include_ops? })`, `restore_capture_version({ capture_id, version })`.
- `preview_find_replace({ capture_id, kind, find, match_case?, whole_word?, draft? })` → `findMatches`, nothing changes.
- `view_capture({ capture_id, draft?: true })` → the screenshot and visible outline of the draft (or a version), with dates and scroll offsets applied, so an assistant sees its edits.
- `upload_capture_image({ url })` → `{ sha256, mime }` (public https only, SSRF-guarded, 20 MB, sniffed image types).

## UI (studio)

- The full-screen editor lives at `/captures/:collectionId/:captureId/edit`, opened from the capture viewer's **Edit capture** button.
- Layout and behavior follow `docs/research/navattic-capture-deep-dive.md` §2.
