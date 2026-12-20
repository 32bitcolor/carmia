# Carmia Capture: plan

A Chrome extension captures screens of any web app as **editable HTML**. Authors edit the captures in Carmia and turn them into **interactive simulations**: a course block where learners click through the app with guidance. Research: `docs/research/navattic-capture-research.md`.

It replaces the headless screenshot feature (`FEATURE_SCREEN_CAPTURE`, off) once it covers it.

## Principles

- **Capture in the author's own browser.** Carmia never stores app passwords or signs in anywhere, so the extension captures whatever the author can see.
- **A capture is data, not a picture.** It is a sanitized DOM plus CSS and assets, every element with a stable id (`data-cf`).
  - Anchors and edits refer to those ids, so edits are small, reviewable and versioned.
  - Text stays real text: searchable, translatable and readable by screen readers.
- **Nothing executes.** Scripts, event handlers, `javascript:` URLs, `<base>`, meta refresh, forms' actions and outbound navigation are all stripped.
  - Captures render in an iframe sandboxed without `allow-scripts`, under a CSP that blocks network access except Carmia's own assets.
  - Password fields are always emptied.
- **Removing is the only redaction.** As Navattic warns, blur and hide leave data in the capture. The editor offers a **Redact** that rewrites the text, and says so.
- **One renderer:** simulations play in the course player (ADR 0001). The capture viewer is shared by the editor and the player.

## Capture format (`cf-capture/1`)

```jsonc
{
  "format": "cf-capture/1",
  "url": "https://console.example.com/#/users", "title": "Users",
  "viewport": { "width": 1440, "height": 900, "dpr": 2 },
  "html": "<!doctype html><html data-cf=\"1\">…",   // sanitized, every element data-cf="<n>"
  "css": ["…"],                                     // collected CSSOM text, in cascade order
  "assets": [{ "url": "https://…/logo.svg", "sha256": "…", "mime": "image/svg+xml" }],
  "scroll": [{ "cf": "12", "x": 0, "y": 340 }],     // the window ("1") and scrolled elements
  "click": { "cf": "2784", "x": 211, "y": 418 },    // click-to-capture: what was clicked next
  "capturedAt": "…", "extension": "0.1.0"
}
```

What the serializer does:

- **Form state:** values, checked and selected states are baked into attributes.
- **Shadow DOM:** open shadow roots become declarative shadow DOM (`<template shadowrootmode="open">`).
- **Frames:** same-origin iframes are captured recursively into `srcdoc`.
- **Canvas** becomes a PNG `<img>`. **Video** becomes its poster or current frame.
- **CSS:** `adoptedStyleSheets` and `<style>` rules are read from the CSSOM, since that's what's in effect. Cross-origin sheets are fetched by the extension's service worker.
- **Assets:** `url()`s, `<img>`, `srcset` and `@font-face` sources are content-hashed and uploaded once, deduplicated.
- **Leave-outs:** scripts, `<noscript>`, `<template>`s other than shadow roots, and hidden `<iframe>`s.

## Data (studio)

- `CaptureCollection`: id, orgId, name, appUrl, viewport (width and height), the creator, and timestamps.
- `Capture`: id, collectionId, order, name, url, title, viewport, `click` (the anchor `cf` and point), the current version, and a thumbnail asset.
- `CaptureVersion`: id, captureId, n, `html` (materialized, after edits), `css`, `ops` (the edit operations that produced it from the previous version), the author, and createdAt.
  - Recapture also creates a version.
- `CaptureAsset`: sha256 key, mime and bytes, stored under `ASSET_DIR/capture/<sha>`, shared within the org.

All of these are org-scoped like the rest (ORG_SCOPE, triggers).

## API

All endpoints accept a session cookie or a personal API token (`Authorization: Bearer cf_…`).

- `GET  /api/captures/session`: who am I, and which org (the extension's connection check).
- `POST /api/captures/assets/check` `{ sha256[] }`, which returns the missing ones. Then `PUT /api/captures/assets/<sha256>` for each, with the raw body.
- `POST /api/captures/collections` `{ name, appUrl, viewport }`, and `GET` for the list.
- `POST /api/captures/collections/<id>/captures` `{ cf-capture/1 }`: adds a capture to the end.
- `GET  /captures/<id>/render?v=<n>`: the sandboxed document, with assets rewritten to `/api/captures/assets/<sha>`.

## Phases

### Phase 0: capture works end to end (now)

- [ ] `apps/capture-extension`: Manifest V3, TypeScript, built with esbuild. Its contents:
  - **Popup:** connect to a server (URL plus a personal token); choose or create a collection.
  - **Capture bar** (shadow-DOM isolated) over the page. Click to Capture on by default, plus a Capture button and Ctrl/Cmd+Shift+C. A thumbnail strip, Finish.
  - Serializer (`src/serialize.ts`) and an asset collector in the service worker.
- [ ] Studio: models, migration, API above, Captures library (`/captures`), a collection page with thumbnails, and the sandboxed viewer.
- [ ] Tests:
  - serializer unit tests (jsdom plus Playwright on fixture pages: shadow DOM, same-origin iframe, canvas, form state, srcset, `@font-face`, hover rules);
  - an e2e spec that loads the unpacked extension in Chromium, captures a fixture app and checks the rendered capture matches pixel-close.

### Phase 1: the capture editor

Select an element on the canvas. A toolbar offers:
- parent and child arrows;
- Edit text inline;
- Replace image;
- Hide, Blur, **Redact**, Delete and Duplicate;
- Style (common properties plus raw CSS);
- Edit HTML (sanitized again on save);
- Background and Scroll settings (lock and start offset).

Further capabilities:
- **Find & replace** across one capture or the whole collection, with a preview.
- **Force hover**, **Remove overlay / edit behind**, and **Up-to-date dates**.
- Undo and redo, autosaved drafts, Versions with restore.
- **MCP tools:** `list_captures`, `get_capture_outline` (a compact outline like the one above), and `edit_capture` (ops). This lets an AI assistant anonymize or rebrand captures.

### Phase 2: the Simulation block

- A `simulation` block: steps over captures.
  - **Step types:** tooltip anchored to a `cf` (click the anchor to advance), modal, or capture only.
  - **On a step:** beacons, hover tips, an input trigger ("type the group name"), and zoom.
- **Practice mode** (learners must click the right element; wrong clicks get a hint) and **Watch mode** (autoplay with an animated cursor). This is the learning angle Navattic lacks.
- **Building steps:** generated from a click-to-capture session (one capture, one step, anchored to the clicked element), then edited in the block's panel.
- **Responsive:** scale to width by default; Fixed and Contain as options.
- **Player:** lazy-loaded so the initial budget is untouched; accessible (keyboard path to the anchor, announced step text); exported in SCORM, xAPI and cmi5 with its assets.
- **Results:** completion and practice accuracy are reported like a knowledge check.

### Phase 3: polish and parity

Then:
- recapture with anchor re-matching;
- apply edits across a collection (match the same element);
- device frames;
- tether and scroll sync;
- personalization variables;
- import of Navattic exports (if their format allows);
- moving the image recipes of the old screen capture onto captures (a still from a capture is a screenshot), then deleting the old feature.

## Risks

- **Fidelity on heavy SPAs:** CSS-in-JS, canvas apps and web components. Mitigations: CSSOM collection, declarative shadow DOM, a fixture suite of real-world patterns, and the user's JumpCloud console as the acid test (captured by them, viewed locally only).
- **Size:** large DOMs (5–10 MB of HTML). Mitigations: gzip on upload, dedup of assets, and stripping unused CSS per capture later.
- **Chrome Web Store:** we'll ship unpacked and self-hosted first. Publishing to the store needs the user's developer account.
