# Navattic capture: research (2026-12-20)

Sources:
- The JumpCloud Navattic workspace, viewed read-only. Its builder and a 23-step flow ("Setting up JumpCloud Password Vault") were read through the page and through the Navattic connector's read-only tools.
- docs.navattic.com: build/captures/web, build/responsive, build/flows, the FAQs and the August 2026 changelog.

Nothing was changed in the workspace.

## What a Navattic capture is

A **web capture** is a static, interactive HTML copy of one screen: the page's DOM and CSS, frozen. Scrolling, hover states and other CSS-driven behavior still work. No application script runs, and the live app is never contacted, so a capture keeps working after the app changes or goes away.

From the connector's edit outline:

- Every element and text node gets a **stable numeric id** at capture time (`#2784 <a>` "Password Vault").
- **Step anchors**, beacons and every **edit** refer to those ids.
- Edits are **operations on ids**: TEXT, STYLE, OVERLAY, delete, insert embed and so on. They are stored against a versioned copy of the capture (`capture_version_id`).
- A `<canvas>` stays a canvas element, which suggests it is frozen to an image.
- Open menus and dropdowns are captured as they were on screen. Icons are pruned from the outline.

A demo has flows; a flow has steps; each step points at one capture. One capture can serve several steps: in the sample, steps 12 to 16 all use the same Settings capture.

## Capture: the Chrome extension

- **Start:** "Create demo" asks for the App URL, then opens the app in a new tab with the extension's capture bar.
- **Click to Capture** (recommended): each click on the page saves the screen as it was *before* the click. That clicked element becomes the step's anchor, so a flow can be generated straight from the session.
- **Manual Capture:** a Capture button on the bar, plus Ctrl/Cmd+C for menus that close when clicked.
- **Session controls:** New flow, Finish, then Complete session, which leads to a review screen. "Generate flow" turns the captures into steps in capture order.
- **Viewport:** the collection keeps a viewport size, and the extension offers "Resize to match collection?". 1440×900 or smaller is recommended.
- **Recapture:** retakes a screen at its original URL, as a new version. Anchors are re-matched, and anchors whose elements are gone are removed.
- **Extension settings:** "Disable HTML Patch" for apps that break under capture, and "Popup window".

## The capture editor

Select an element on the capture. A floating toolbar appears with:

- **Select parent** and **Select child** arrows.
- **Edit text** (inline, with size, bold, italic, underline, text color and background), or **Replace image** for images.
- **Edit HTML:** an HTML tab with `{{variable | fallback}}` personalization, and a Style tab to add, search and edit CSS properties.
- **Edit with Copilot:** "Describe an edit…", then Keep or Undo.
- **More options:** Hide/Show, Blur (up to 30 px), Duplicate, Background (upload, position, size, repeat), Scroll settings (lock and start offset, per axis), Delete element.
- **Advanced edit:**
  - Animate text (typing);
  - Find & Replace across the capture (text, images, colors);
  - Up-to-date dates (kept relative to the viewer's day);
  - Table AI;
  - **Force hover** (keeps a dropdown or tooltip shown);
  - **Tether** (pins a floating element to another);
  - **Scroll sync**;
  - **Overlay drilling** (select and edit behind a modal; "This element is likely an overlay");
  - Dynamic embed (an iframe).

Other editor behavior:

- **Saving:** edits autosave to a draft. "View changes" reviews them; "Discard changes" drops them.
- **Apply edits across collection:** by "Match elements" or "Match intent", with a side-by-side review.
- **Versions** and Device frames (mobile, tablet, desktop, optional landscape and background).
- **Security note (theirs):** blur and hide leave the content in the capture. Deleting or rewriting is the only way to remove data.

## Responsive strategies

Scale width, Responsive (the app's own CSS at the viewer's width, the default), Scale width and height, Fixed, and Contain. Set per demo, overridable per flow or per capture.

## Steps

**Step types:**

- **Modal:** centered, a corner, or a custom position.
- **Tooltip:** anchored to an element; clicking the anchor advances. Above, below, left or right, with best-fit, main-axis or don't-flip placement, an optional backdrop, custom size, and an option to show only on hover.
- **Capture only:** no dialog; relies on beacons or triggers.
- **Form**, **Embed** and **Video**.

**Elements on a step:**

- beacons (a pulsing dot, or highlighting the anchor);
- triggers (on an input, a timer or an element click);
- voiceover (read from the step text, custom text, or uploaded audio);
- avatar;
- zoom (auto or manual, with low, medium or high levels);
- hover tooltips.

**Click actions:** continue, back, jump to a step, start a flow, complete, open a URL, mark as converted.

**Flow settings:** Next/Back on every step, step progress, an escape button, sound controls, keyboard arrows, and last-step behavior. Bulk editing and copy/move of steps between flows.

## What Carmia already has

Screen capture (headless-browser *screenshots* with recipes, highlights and blurring) is behind `FEATURE_SCREEN_CAPTURE` and turned off. Its output is images, and it signs in to apps with stored credentials. The new work replaces it with what Navattic does: the author captures in their own browser, the result is editable HTML, and learners click through it. The old code stays in place until the new feature covers it.

See `docs/capture/PLAN.md`.
