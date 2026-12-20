# Navattic capture extension and editor: deep dive (2026-12-20)

This follows `navattic-capture-research.md`, which covers the basics. Here: how the extension works inside, what is in its UI, the editor's exact layout and operations, and a gap list against Carmia Capture 0.2.3. The parity plan is in `docs/capture/PLAN.md`.

## Sources

- **The installed extension (Navattic 2.157.1).** Manifest, file layout, readable UI strings, setting names and message names, read from the unpacked files on this machine. This is analysis of behavior only: nothing was copied, and none of it goes into Carmia.
- **docs.navattic.com:**
  - build/captures/web, build/captures/media and build/captures/troubleshooting;
  - help/faqs and workspace/security;
  - copilot/ask-copilot/capture-edits;
  - the changelog.
- **The Navattic connector's editing tool schemas.** They spell out the editor's operation set precisely.
- **The JumpCloud workspace, viewed read-only.** I opened "Setting up JumpCloud Password Vault", selected an element and opened menus and panels. No edit was made or saved.

## 1. How the extension works

### Architecture

Navattic runs as a Manifest V3 extension with these pieces:

| Piece | Role |
|---|---|
| Service worker | Manages sessions, keeps a per-tab "resource manager", uploads, sets header rules, runs the recorder |
| Isolated content script | Serializes the page and runs the in-page UI host |
| **Main-world scripts at `document_start`** | Patch browser APIs *before the app's own code runs*, so state that is normally invisible can be captured (see below) |
| Floating UI | The capture bar, a React app in an iframe that is a web-accessible resource |
| Offscreen document | Tab video recording (`tabCapture`) and a fallback fetcher |
| Site-access page | Asks for host permission per site (`<all_urls>` is an *optional* permission) |
| Importers | Bring in demos from competing products |

Permissions:
- tabs, activeTab, storage, scripting, webRequest, webNavigation;
- declarativeNetRequest (with host access and feedback), tabCapture, windows, offscreen, cookies;
- optional: pageCapture (MHTML).

It also supports **enterprise policy** through a managed-storage schema (allowed workspace ids, a support contact URL, a policy version). Incognito runs in split mode.

### Fidelity techniques, and what each one buys

1. **API patches installed before the app runs.** Each patch can be switched off on its own through a "disable patch" message. They cover:

   | Patch | What it captures |
   |---|---|
   | `attachShadow` | Shadow roots stay reachable, including closed ones |
   | `HTMLCanvasElement.getContext` | WebGL canvases keep their pixels (preserve the drawing buffer) |
   | CSSOM writes (`insertRule`, `replaceSync`) | CSS-in-JS rules that never appear as text in `<style>` (dynamic CSS) |
   | `FontFace` constructor | Fonts loaded from script |
   | `Image` constructor, object URLs | Images whose `blob:` URLs are revoked right after load |
   | `HTMLDialogElement.showModal` | Modal dialogs, top-layer state |
   | `Element.animate` | Web Animations state |
   | Custom elements | Registered components |
   | `document.open` / `write` | Pages that write themselves |
   | Video | Video frames |
   | Meta, iframe and attribute "traps" | Changes made through property setters |
   | `window.onmessage` | Message-handler compatibility |

2. **Service workers are blocked while capturing** (with an "Allow Service Workers" opt-out). Every request then hits the network, where the extension can see it.
3. **A per-tab resource manager.** `webRequest` records every resource the page loads, and the worker re-fetches them with the page's cookies. If that fails, an offscreen-document fetch is the fallback. Resources are uploaded once each ("Got 0 header items, fetching offscreen", "SW fetch failed, falling back to offscreen").
4. **Header rules for the session.** Declarative Net Request session rules relax CSP and X-Frame-Options and add CORS headers during a capture, so resources and frames can be read. "Improve CORS Redirect Compatibility" relaxes SameSite on redirects.
5. **Cross-origin iframes.** Scripts run in *every frame* (`allFrames`, per-frame ids). Each frame is serialized on its own and stitched into its parent by frame id ("Cross-Origin capture timed out" when a frame never answers). The click anchor can sit inside a frame.
6. **Stable node ids (`nv_id`) at capture time.** Anchors, edits and recapture matching all key on them. Carmia's equivalent is `data-cf`.
7. **Hover rewrite.** At capture time, stylesheets are rewritten so every `:hover` rule also matches a marker attribute (`[nv_hover]`). The editor's "Force hover state" can then switch real hover styles on for an element and its ancestors. Captures taken without this pass can't be force-hovered.
8. **Popup windows.** `webNavigation.onCreatedNavigationTarget` follows new tabs and windows the app opens ("Popup Window Compatibility").
9. **Sign-out-proof storage.** A patch keeps the extension's own keys through `localStorage.clear()`, so an app that clears storage can't end the session.
10. **MHTML fallback and debug bundle.** `pageCapture` saves an MHTML copy for debugging. "Verbose Logging" downloads a debug zip after the next capture (and resets after one capture). "Report issue" in the editor sends it to Navattic.

### Capture modes (chosen when a session starts)

| Group | Mode | What it does |
|---|---|---|
| Web capture (recommended) | **Manual capture** | Capture button; **Shift+click** or **Ctrl+C** captures without clicking through |
| Web capture | **Click to capture** | Every click saves the screen *before* the click, anchored to the clicked element |
| Media capture | **Screenshot** | A static image of the visible area |
| Media capture | **Click to screenshot** | An image on each click |
| Media capture | **Video** | Tab recording through `tabCapture`; click the toolbar icon to stop. Quality Low/Medium/High/Actual. Then trim and crop in a video editor |

Two options go with the mode: **Generate Sandbox from captures** (clicks become navigation links) and **Narrate captures** (record the microphone while capturing).

### The capture bar during a session

- **Main button:** Capture, Screenshot or Record, plus the mode switch.
- **Pause and Resume** for click to capture ("Click to capture paused. Click ▶ to resume capturing").
- **Finish.** With several flows, Finish opens a review screen where you rename flows, then Create.
- **Cancel:** "Cancel session?" says the captures taken so far are saved. "Continue capturing" goes back; "Cancel capturing" ends.
- **Capture list (pinned panel), grouped by flow.** Opening a capture shows it, and lets you:
  - set the **step type** (Modal, Tooltip, Capture only);
  - set the **anchor type** (None, Beacon, Trigger) and the **beacon look** (Pulse, Highlight, Both);
  - write the **step text**;
  - finish with **"Save and continue"** (or "Save and review"), or **Delete capture**.

  So the walkthrough is authored *while capturing*.
- **New flow:** groups the captures that follow. A badge shows the active flow.
- **Nudges:**
  - "Many captures in this flow" suggests that 8–15 steps is best, with a New flow button;
  - "Screen size larger than recommended";
  - "Resize to match collection?" (current → collection size; Resize, shown once per session);
  - a capture hint chip ("shift + click or ctrl + C to trigger capture");
  - "Unable to capture page" on error.
- **Viewport panel:**
  - Width from 320 to 3840 and height from 240 to 2160;
  - the aspect ratio;
  - a "Collection" preset;
  - Resize (the extension resizes the window).

### Settings (popup → Settings)

- **General:** Hide hotkey hints, Hide info hints, Disable video recording edits, Video recording quality.
- **Sandbox:** Show sandbox overlays, Multi-flow sandbox mode.
- **Advanced** (each says "try this if your app isn't loading or the captures don't look right"):
  - Allow Service Workers (or Enable Download Restrictions, depending on a flag);
  - Disable HTML Patch;
  - Improve CORS Redirect Compatibility;
  - Popup Window Compatibility;
  - Autofix Broken CSS;
  - Cache Style Parsing;
  - Verbose Logging.

  Some of these reload the tab when switched on.

### Permissions, administration and limits

- **Site access:** a "Grant site access" page asks for each new domain.
- **Workspace capture domain allowlist** ("Could not load your capture allowlist"), plus blacklisted domains.
- **Sign-in can be locked by an administrator** ("Sign-in is locked by your administrator").
- **Limits:** a collection has a 300-screen limit somewhere in the worker. Starter plans allow one HTML demo.

## 2. The capture editor (as seen, read-only)

Edit capture opens a **full-screen editor** over the builder. Next to Edit capture, a ▾ menu offers **Reselect capture**, **Recapture** and **Manage all captures**.

### Top bar

- **← Back to builder.**
- **Center:** "Ctrl F to search" when nothing is selected; once something is, **Selected: `<tag>`**.
- **⋯ menu.** Under *Capture*: **Versions**, **Responsiveness**, **Device frame**. Under *Help*: **Report issue**, **Revert to old editor**.
- **AI edit** button.
- **Swap capture ▾.**
- **View changes:** opens a **Versions** side panel. Each version is a card showing "Version 1", a label such as "Initial capture", the date and the author's email, with a radio to choose it.

### Canvas

- The capture, live (scrolling works).
- Hovering outlines an element, with the hint "Click to edit an element". Clicking selects it, with a blue outline.
- A **floating toolbar** appears under the selection. From left to right:
  - **Edit text (T)**, which becomes Replace image on an image;
  - **AI edit** ("Describe an edit…" → "N edits", then Keep or Undo);
  - **Advanced edit (wand)**;
  - **Edit HTML (</>)**;
  - **Personalization (person)**;
  - **More (⋯)**;
  - then **Select parent ⌃** and **Select child ⌄**.
- The arrow keys move through the tree. A toast suggests them after repeated clicks on the arrow buttons.

### Bottom bar

- **Nothing selected:** "Find and replace (Ctrl F)" on the left, **Show elements** on the right.
- **Something selected:** a **breadcrumb** of every ancestor, each clickable and marked by icon (box for elements, T for text), plus ⌃ ⌄ and **Show elements**.
- **Show elements** splits the screen. The bottom half holds a collapsible **element tree** that shows each text node's text and highlights the selection. The button becomes "Hide elements".

### Panels

- **Edit text:** inline editing on the canvas, with font size, Bold, Italic, Underline, text color, background color and a shortcut to Edit HTML, then Done.
- **Edit HTML:** a floating panel that can be minimized.
  - The **HTML** tab ("HTML block" with an info tip) is a code area with an expand button and "Type {{ to add variables". On inputs it adds Placeholder and Read-only.
  - The **Style** tab starts with "No styles set on this element." and **+ Add property**, and lets you search, edit and remove properties.
  - Discard and **Save** sit at the bottom. The docs say typing applies live and Discard doesn't revert it.
- **More (⋯):** Hide (Show once hidden), Blur (a slider up to 30 px, with a warning that blur keeps the text), Duplicate, Background (upload, position, size, repeat), Scroll settings (vertical and horizontal: a Lock toggle plus an Offset with Apply) and **Delete element** (in red).
- **Advanced edit (wand):**
  - Animate text;
  - Find and replace;
  - Up-to-date;
  - Table AI;
  - Force hover state;
  - Tether position;
  - Sync element scroll;
  - Overlay drilling ("This element is likely an overlay" → Open overlay editor; can also *restore clicks* to a page a framework left click-dead);
  - Dynamic embed (YouTube, Vimeo, Loom, Wistia, Vidyard, Highspot).
- **Personalization:** text variables `{{var | fallback}}`, style variables (a color property bound to a Color custom property), and company logo.

### Saving, versions and propagation

- **Autosave and undo:** edits autosave to a **draft** ("Draft saved"). Ctrl+Z undoes and Ctrl+Y (or Cmd+Shift+Z) redoes. Publishing the demo makes the edits live.
- **Versions:** recapture, frame changes and AI edits each create a version, and an older one can be restored.
- **Reach:** an edit affects every step that uses the capture. To keep it to one step, duplicate the capture first.
- **Apply edits across collection** (from View changes): a side-by-side review of each capture, picked by **Match elements** (the same element) or **Match intent** (AI); then "Apply to N captures".
- **Recapture:** the extension opens at the original URL. A **Compare captures** slider follows, then Retake capture, or Replace capture → Confirm recapture. Anchors are re-matched, and those whose element is gone are removed.
- **Responsiveness:** Scale width, Responsive, Scale width and height, Fixed, Contain, and Inherit at capture level, which falls back to the flow, then the demo.
- **Device frame:**
  - about 17 devices (MacBook Pro, iMac, XPS 13, iPads, iPhones, Pixels, Galaxy), plus plain shadow frames;
  - landscape for mobile and tablet;
  - background color and image;
  - "Apply across collection" (frame and color only).

### The operation set (from the connector's typed edit schema)

Every edit is a typed operation on a node id, applied to a stored draft and published as a new capture version:

| Op | Effect |
|---|---|
| TEXT | Rewrites copy. On an input or textarea it sets the value, or the placeholder while there is no value |
| STYLE | Sets CSS property/value pairs (including CSS variables, which recolors SVGs) |
| HIDE / BLUR | Appearance only; the text stays in the capture |
| DELETE | Removes the node for good; the only real way to strip data |
| IMAGE | Regenerates with AI, or swaps for a URL, an uploaded file or a domain's logo; SVG can be rewritten as markup |
| FIND_REPLACE | Kinds text, image and personalization. One sweep covers the whole capture, including attributes such as tooltips, alt text and mailto links |
| UP_TO_DATE | Splits a date out of the text and recomputes it at view time from the viewer's day, with an offset (hour, day, week, month or year, past or future). Ranges keep their width |
| FORCE_HOVER | Needs the hover rewrite done at capture time |
| SCROLL | A region's starting position (start or end, per axis). It climbs to the nearest ancestor recorded as scrolled |
| ANIMATE_TEXT | Typing effect with a delay of up to 60 s, on allowed elements only |
| OVERLAY | Lets clicks pass through a blocking layer. On a page root it restores clicks |
| INSERT | One sanitized element (no scripts, forms, frames or links), or a video embed, placed before, after, at the start or at the end |
| COPY_CONTENT | Copies a section from another capture by its ids, e.g. the same sidebar everywhere |
| PERSONALIZATION | Binds content or a CSS property to a variable, with a fallback |

The ops are best-effort: ids that no longer resolve come back as skipped. Concurrency is checked with an expected version id.

### Collection-wide AI edits

- **TEXT mode** finds values and gives each one a single consistent replacement everywhere. With no instruction it **replaces real customer data** (names, emails, phone numbers, addresses, ids, company names, money, dates, metrics) with realistic fake values.
- **EDIT mode** plans an AI edit for each capture.
- Both are planned first, reviewed, then applied, and can be **reverted**. Edits planned on top of an earlier bulk edit must either replace it or keep it.

## 3. Gap list: Carmia Capture 0.2.3 against Navattic

Carmia already has:
- the popup (connect, pick or create a collection) and the capture bar;
- click to capture, a Capture button, Ctrl/Cmd+Shift+C and Alt+Shift+C;
- a thumbnail strip and Finish, and starting a session from the studio (the bridge);
- same-origin iframes (as srcdoc), canvas → image, a video's current frame, and open and closed shadow DOM;
- adopted stylesheets, form state and scroll positions;
- exclusion of the Claude in Chrome overlay;
- uploads deduplicated by content;
- the viewer, and MCP read, rename and delete;
- `WebCaptureVersion.ops`, already in the schema.

| Area | Missing in Carmia | Weight |
|---|---|---|
| Fidelity | Main-world patches at document start (dynamic CSS rules, script-loaded fonts, revoked `blob:` images, WebGL canvases, dialogs and popovers, animations) | **High** |
| Fidelity | Cross-origin iframes (we leave a placeholder) | **High** |
| Fidelity | Hover rewrite at capture time (needed for Force hover) | **High** |
| Fidelity | Resources observed on the network, with header relaxing during capture (we re-fetch only URLs found in the HTML or CSS) | Medium |
| Fidelity | Blocking service workers; following popup windows; storage that survives sign-out | Medium |
| Session | Pause and resume, Shift+click, cancel dialog, deleting a capture from the bar | High |
| Session | Grouping into flows (New flow, badge, many-captures nudge, review screen) → our *simulations* | High |
| Session | Authoring step text, type and anchor while capturing | Medium |
| Session | Viewport panel and resize-to-match | Medium |
| Session | Screenshot, click to screenshot, and video modes (video has a trim editor) | Medium |
| Session | Advanced settings and the debug bundle; per-site access requests; domain allowlist and blocklist; managed policy | Medium |
| Editor | **Everything.** Today a capture can only be viewed | **High** |
| Editor | Full-screen shell, selection, toolbar, breadcrumb, element tree, arrow keys | High |
| Editor | Edit text, Replace image, Edit HTML and Style, Hide, Blur, Duplicate, Background, Scroll settings, Delete | High |
| Editor | Autosaved draft, undo and redo, Versions panel and restore | High |
| Editor | Find and replace (Ctrl+F), Up-to-date, Force hover, Overlay drilling, Tether, Scroll sync, Animate text, Dynamic embed, Table AI | High → Medium |
| Editor | AI edit for one element, and AI bulk edit or anonymize across a collection with review and revert | High (our AI gateway makes this cheap) |
| Editor | Apply across collection (Match elements, Match intent) | High |
| Editor | Swap capture (reselect, recapture with a compare slider and anchor re-match) | Medium |
| Editor | Responsiveness (5 strategies plus Inherit) and device frames | Medium |
| Editor | Personalization variables (for us: learner name and organization, from the LMS or share link) | Low |
| MCP | Outline, typed op apply, anchor resolve, bulk plan/apply/revert | High (the MCP-first promise) |

Where Carmia can do better:
- **Redact.** It replaces the text with matching-width placeholder glyphs *in the stored HTML*, so nothing sensitive is left. Navattic only warns that blur keeps the text.
- **Practice and Watch modes** in the Simulation block, with SCORM, xAPI and cmi5 results.
- **Self-hosted,** with no per-plan screen limits.
- **Accessible** output.
