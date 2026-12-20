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

| Function | What it does |
|---|---|
| `applyOpsToDocument(doc: Document, ops: CaptureOp[]): { skipped: number[] }` | Works on a real DOM. The UI runs it in the editor's same-origin iframe for live preview. The server runs it on a DOM built by its parser |
| `applyOps(html: string, ops: CaptureOp[]): ApplyResult` | Server-side. Same result as above |
| `outline(html: string, opts?)` | The compact outline (ids, tags, text, input values, overlay markers), used by MCP and by "Show elements" |
| `findMatches(html, kind, find, opts)` | Find & replace preview: the matches, with their ids and context |

The renderer also styles `OP_ATTRS`: hidden, blur, passthrough, scroll lock and forced hover. It also adds the small **player script**, which runs outside the capture frame, for tether, scroll sync, typing animation and up-to-date dates. The capture iframe stays script-free; the parent page drives these through same-origin DOM access.

## HTTP API (studio; session cookie or personal token, organization-scoped)

| Method and path | Body → response |
|---|---|
| `GET /api/captures/:id/edit` | → `{ capture: { id, title, url, viewport, version, collectionId }, draft: CaptureDraft \| null, versions: [{ n, source, createdAt, createdBy: { name, email } }] }` |
| `PUT /api/captures/:id/draft` | `{ baseVersion, ops }` → `{ draft }` (409 if the base is stale) |
| `DELETE /api/captures/:id/draft` | → 204 |
| `POST /api/captures/:id/publish` | → `{ version }` (applies the draft, creates the version, clears the draft) |
| `POST /api/captures/:id/versions/:n/restore` | → `{ version }` |
| `GET /api/captures/:id/render?v=n` | Exists today. The editor loads the **base** version this way and applies the draft's ops client-side |
| `GET /api/captures/:id/render?draft=1` | The render with the draft applied (for previews) |
| `POST /api/captures/assets/upload` | multipart `file` → `{ sha256, mime }` (for Replace image and Background) |

## MCP (engine owner)

- `get_capture_outline({ capture_id })` → the outline plus `version`.
- `apply_capture_edits({ capture_id, ops, expected_version? })` → saves the ops to the draft *and publishes them* (one call, one version). Returns `{ version, skipped }`.
- `resolve_capture_anchor({ capture_id, intent })` → ranked candidate ids, matched on the outline's text and roles.

## UI (studio)

- The full-screen editor lives at `/captures/:collectionId/:captureId/edit`, opened from the capture viewer's **Edit capture** button.
- Layout and behavior follow `docs/research/navattic-capture-deep-dive.md` §2.
