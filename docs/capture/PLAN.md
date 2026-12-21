# Carmia Capture: plan

A Chrome extension captures screens of any web app as **editable HTML**. Authors edit the captures in Carmia, put them in courses as screenshots, and **recapture** them when the app changes, so a course's screenshots stay current.

**Scope (decided 2026-12-20):** Carmia Capture is for course screenshots kept up to date. It is **not** for building simulations or interactive demos: no simulation grouping, no Simulation block. Navattic is the reference for capture quality and editing, not for its demo features. Research: `docs/research/navattic-capture-research.md`.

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
- **One renderer** (ADR 0001): the capture viewer is shared by the editor and the course player.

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

### Phase 0: capture works end to end (done, 0.1.0–0.2.3)

- [x] `apps/capture-extension`: Manifest V3, TypeScript, built with esbuild. Its contents:
  - **Popup:** connect to a server (URL plus a personal token); choose or create a collection.
  - **Capture bar** (shadow-DOM isolated) over the page. Click to Capture on by default, plus a Capture button and Alt+Shift+C. A thumbnail strip, Finish.
  - Serializer (`src/serialize.ts`) and an asset collector in the service worker.
- [x] Studio: models, migration, API above, Captures library (`/captures`), a collection page with thumbnails, and the sandboxed viewer.
- [x] Tests:
  - serializer unit tests (jsdom plus Playwright on fixture pages: shadow DOM, same-origin iframe, canvas, form state, srcset, `@font-face`, hover rules);
  - an e2e spec that loads the unpacked extension in Chromium, captures a fixture app and checks the rendered capture matches pixel-close.

### Phase 1: Navattic parity

The research behind this phase is `docs/research/navattic-capture-deep-dive.md`. Navattic's own UI labels are kept where they are plain English, so people moving over feel at home.

#### 1A. Extension fidelity (0.3)

- **Main-world patches at `document_start`** (a content script with `world: "MAIN"`), registered only for tabs with an active session. They record what serializing afterwards can't see:
  - CSSOM writes (`insertRule`, `replaceSync`, `replace`);
  - script-loaded `FontFace`s;
  - `blob:` URLs (bytes kept before they're revoked);
  - closed shadow roots;
  - WebGL `preserveDrawingBuffer`;
  - `showModal`, popover and top-layer state;
  - Web Animations.

  Each patch can be turned off on its own; "Disable page patches" turns them all off.
- **Cross-origin iframes:** inject into every frame, serialize each one, and stitch them into the parent by frame id, with a timeout. The click anchor may sit inside a frame.
- **Hover rewrite:** at capture time, every `:hover` selector also matches `[data-cf-hover]` (including in nested and `@media` rules). This makes the editor's Force hover possible.
- **Network resources** for the session tab, recorded with `webRequest`, so files referenced only from script are kept too. Bytes are re-fetched in the worker, with an offscreen-document fallback.
- **Session-only header rules** (Declarative Net Request) that allow reading frames and CORS resources. They are removed when the session ends.
- **Service workers blocked while a session runs,** with an opt-out.
- **Following popup windows** the app opens.
- **Advanced settings:** Allow service workers, Disable page patches, CORS redirect compatibility, Popup window compatibility, Verbose logging (a debug zip after the next capture). "Report a problem" attaches that zip.

#### 1B. Extension session (0.4)

- **Modes:** Manual (button, Shift+click, Alt+Shift+C), Click to capture (with **Pause** and **Resume**), Screenshot and Click to screenshot (stored as image captures). Video recording comes later.
- **"Cancel session?"** dialog: captures so far are kept; Continue or Cancel.
- **Capture list in the bar.** Open a capture or delete it while capturing. (Step text and step types were removed 2026-12-21: Carmia Capture is for course screenshots, not demo tours.)
- **Finish** ends the session and opens the collection. (Simulation grouping was built, then removed in 0.4.2: out of scope.)
- **Loaded screens only (0.4.1):** a click on a page that's still loading is held until it settles (up to 5 s), captured, then handed on.
- **Viewport panel:** width × height (320–3840 × 240–2160), the aspect ratio, a "Collection" preset, and **Resize to match collection?**.
- **Site access:** request each host when it's first needed, instead of asking for `<all_urls>` at install. Organization settings for a domain allowlist and blocklist.

#### 1C. The capture editor

The editor is full-screen, modeled on Navattic's.

**Top bar:**
- Back.
- Center: "Ctrl+F to search", or **Selected: `<tag>`**.
- A **⋯** menu with Versions, Responsiveness and Device frame.
- **AI edit.**
- **Swap capture ▾** (Reselect, Recapture).
- **View changes**, which opens the Versions panel.

**Canvas and toolbar:**
- On the canvas, hovering outlines an element and clicking selects it.
- A **floating toolbar** under the selection:
  - Edit text, or Replace image on an image;
  - AI edit;
  - Advanced (wand);
  - Edit HTML;
  - More;
  - parent and child arrows.
- The arrow keys move through the tree.

**Bottom bar:**
- Find and replace (Ctrl+F) when nothing is selected.
- Once something is: a breadcrumb of every ancestor, plus **Show elements** (a split, collapsible element tree).

**Edits:**
- **Edit text:** inline, with size, bold, italic, underline, text color and background.
- **Edit HTML:** an HTML tab, re-sanitized on save, and a Style tab (+ Add property, search, remove).
- **More:** Hide/Show, Blur (up to 30 px, with a warning), **Redact** (rewrites the stored text, so nothing is left), Duplicate, Background, Scroll settings (lock and offset per axis), Delete element.
- **Advanced:** Find & replace (text, images, colors), Up-to-date dates, Force hover, Overlay drilling ("likely an overlay" → edit behind it, or restore clicks), Tether, Scroll sync, Animate text, Embed video, Table AI.

**Saving:**
- **Ops on `data-cf` ids,** stored in `WebCaptureVersion.ops`. The HTML for a version is the base capture with its ops applied (in `packages/capture`, shared by the studio, the renderer and MCP).
- **Autosaved draft,** with undo (Ctrl+Z) and redo (Ctrl+Y or Ctrl+Shift+Z).
- **Versions panel** with restore.

**MCP:**
- `get_capture_outline` (ids, text, input values, overlay markers);
- `apply_capture_edits` (the same typed ops, with an expected version and skipped ids);
- `resolve_capture_anchor`.

**Tests:**
- unit tests for every op (apply and idempotence);
- an editor e2e that selects, edits, undoes, reloads and restores a version.

### Phase 2: keep screenshots current (Recapture built 2026-12-20, extension 0.5.0)

- **Recapture** one capture: the extension opens the capture's URL in a tab with the bar; Capture replaces it as a new version.
  - The capture's edits (text, hide, blur, redact, images…) are re-applied to the new version; edits whose elements are gone are listed, not silently dropped.
  - A **Compare** view (old and new side by side) before keeping it; Undo restores the previous version.
- **Recapture all** in a collection: walk its screens in order, one recapture each, with Skip.
- Built: start page `?recapture=<id|all>`, bar progress/Skip/Go to its page, `POST /api/captures/:id/recapture` (pending on `WebCapture.recapture`), `reanchorOps` (packages/capture/src/reanchor.ts), compare page (side by side, slider), Review recaptures with Keep all, editor Swap capture → Recapture, MCP get/keep/discard_recapture and view_capture `recapture: true`.
- Next: captures placed in courses, so a recapture updates every course that shows it.

### Phase 3: collection-wide and AI (not scheduled)

- **Apply edits across collection:** **Match elements** (a structural fingerprint of the element and its ancestors) or **Match intent** (AI), with a side-by-side review and "Apply to N captures".
- **Bulk AI edit** through the AI gateway: **Anonymize** (real names, emails, numbers and companies become consistent fake values) and free-form edits. Planned, reviewed, applied, and revertible.
- **Copy section from another capture** (the same sidebar everywhere).
- **Responsiveness** (Scale width, Responsive, Scale width and height, Fixed, Contain, Inherit) and **device frames** (with "Apply across collection").
- **Personalization variables** (learner name, organization) from the LMS or share link.
- **Video mode** (tab capture with trim), plus image capture tools: crop, blur boxes, draw.
- **Move** the image recipes of the old screen capture onto captures, then delete the old feature.

## Risks

- **Fidelity on heavy SPAs:** CSS-in-JS, canvas apps and web components. Mitigations: CSSOM collection, declarative shadow DOM, a fixture suite of real-world patterns, and the user's JumpCloud console as the acid test (captured by them, viewed locally only).
- **Size:** large DOMs (5–10 MB of HTML). Mitigations: gzip on upload, dedup of assets, and stripping unused CSS per capture later.
- **Chrome Web Store:** we'll ship unpacked and self-hosted first. Publishing to the store needs the user's developer account.
