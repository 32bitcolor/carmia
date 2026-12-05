# Storyline 360: Animations, Transitions and Interactive Objects (parity inventory, as of Nov 2026)

Research notes for a 1:1 web-based open-source clone. Sources are mainly the official Storyline 360 User Guide pages on articulatesupport.com (rendered via WebFetch; many pages there render only a JS shell to plain fetchers, so some articles could not be read), the official Version History, the Storyline 360 "All Features" page, and the Accessibility Maturity Plan (last updated Nov 13, 2026). community.articulate.com was not fetched (403) — a few facts below come only from search-result snippets of community pages and are flagged.

**Important caveat:** the official support pages are deliberately thin. They name option *categories* ("some effects have directions; others have shape, number of spins or spokes") but do **not** enumerate per-effect options or the transition gallery. Per-effect option lists below that are not cited are marked **UNVERIFIED (recollection)** and must be checked against the app before being treated as spec.

---

## 1. Entrance / exit animations (incl. text build, duration, Animation Painter)

### Takeaway
Storyline 360 has 15 entrance and 15 exit effects (mirror pairs), one entrance + one exit per object, default 0.75 s, editable Duration, Effect Options (direction / shape / spins / spokes, "Enter"/"Exit" combined with Fly In/Out, text "as one object" vs "by paragraph"), and an Animation Painter (single-click or double-click to stay sticky; Esc cancels). No easing control exists for entrance/exit effects in the official docs (easing is documented only for motion paths and some emphasis effects).

### Cited Findings
- Effect gallery counts: "15 effects, including zoom, bounce, and swivel" for entrance and exit — [Storyline 360 All Features](https://www.articulate.com/360/storyline/all/)
- Entrance list (15): Fade, Grow, Fly In, Float In, Split, Wipe, Shape, Wheel, Random Bars, Spin, Spin & Grow, Grow & Spin, Zoom, Swivel, Bounce — [White Hat Experience Storyline handout (third party)](https://www.whitehatexperience.com/storyline)
- Exit list (15): Fade, Shrink, Fly Out, Float Out, Split, Wipe, Shape, Wheel, Random Bars, Spin, Spin & Shrink, Shrink & Turn, Zoom, Swivel, Bounce — [White Hat Experience (third party)](https://www.whitehatexperience.com/storyline). Note the third-party list's counts match Articulate's official count of 15.
- How to add: select object > Animations tab > star icon for the animation type (entrance, exit, emphasis, motion path) > pick from gallery. Animations can be added on slides, layers, slide masters, feedback masters, and states — [Storyline 360: Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations)
- Limits per object: one entrance, one exit, multiple emphasis, multiple motion paths — [Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations)
- Default duration 0.75 s for entrance, exit and emphasis; 2 s for motion paths; change via the Duration field — [Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations)
- Effect Options: some effects have selectable directions; others let you choose a shape, number of spins, or number of spokes; some entrance/exit effects can be combined with Fly In / Fly Out via the **Enter** sub-menu; text can be animated all at once or by paragraphs — [Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations)
- Grouped objects and answer-choice blocks: expand in the timeline and animate each child separately — [Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations)
- Animation Painter: select source > Animations tab > Animation Painter > click target. Double-click to keep it active for multiple targets; click again or press Esc to stop — [Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations); also "Create perfect animation effects for one object, then quickly apply those effects to other objects" — [All Features](https://www.articulate.com/360/storyline/all/)
- Timing sync: drag object bar left/right on the timeline to change when it appears; drag its right edge to change when it disappears (exit plays at end of object's timeline span) — [Syncing Entrance and Exit Animations (search snippet)](https://www.articulatesupport.com/article/Storyline-360-Syncing-Entrance-and-Exit-Animations)
- Animation durations visible/editable directly on the timeline — added July 19, 2022 (Build 3.66.28270.0) — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Copy/paste control: keep or discard source duration, start time, animations and triggers when pasting — April 20, 2022 (Build 3.63.27628.0) — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- AI JavaScript entrance animations (AI Assistant writes an Execute JavaScript trigger) — Dec 2, 2025 (Build 3.106.35838.0); extended to objects on slide layers Jan 21, 2026 (Build 3.109.36125.0); AI can modify JS animation triggers June 9, 2026 (Build 3.119.37125.0); AI can sync objects/animations to audio Feb 17, 2026 (Build 3.111.36309.0); AI can create motion paths and animate text boxes by paragraph Feb 3, 2026 (Build 3.110.36211.0) — [Version History (Dec 2025)](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html); [Version History 2026 entries](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- The AI JS-animation guide states Fade, Fly In, Float In and Swivel can be replicated in JS, while Split, Wipe and Shape (Storyline's built-in *masking* animations) are not likely to work — confirms Split/Wipe/Shape are mask/clip-based reveals — [search snippet of AI Assistant JavaScript Entrance Animations](https://www.articulatesupport.com/article/AI-Assistant-Using-AI-Prompts-to-Create-JavaScript-Entrance-Animations)
- JavaScript API to precisely edit object properties and build advanced animations (e.g. parallax) — March 18, 2025 (Build 3.98.34222.0) — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Built-in Spin always does full 360° rotations; authors can't set custom start/end angles or degrees (community reports) — [search snippet, community thread](https://community.articulate.com/discussions/articulate-storyline/spinning-pointer-random-stop-can-it-be-done-in-storyline)
- PowerPoint import: entrance/exit/emphasis/motion path animations are matched to the closest Storyline equivalent; no-match animations are dropped; PowerPoint emphasis animations import as of the March 3, 2026 update; "on click of shape" animations become shape-click triggers; "next click" animations are placed at timeline start without triggers — [Understanding How PowerPoint Animations and Transitions Are Imported](https://www.articulatesupport.com/article/Storyline-360-Understanding-How-PowerPoint-Animations-and-Transitions-Are-Imported). A search snippet of an older version of that article said unlisted entrance/exit animations import as Fade, and listed Ascend, Bounce, Box, Circle, Descend, Diamond, Fade, Float In, Fly In, Grow and Turn, Plus, Random Bars, Shape, Spinner, Split, Swivel, Wheel, Wipe, Zoom as supported PowerPoint source effects — [search snippet](https://community.articulate.com/articles/articulate-storyline-360-user-guide-how-powerpoint-animations-transitions-are-imported) (the current page no longer lists names).
- Accessibility guidance: provide a learner toggle to turn animations off (e.g. T/F variable switching animated vs non-animated layers), avoid parallax foreground/background speeds, keep durations under 5 s, don't rely on animation/color alone — [Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations)

### Inferences
- Effect-option matrix — **UNVERIFIED (recollection), check in app**:
  - Fly In / Fly Out, Float In/Out, Wipe: direction (Fly: From Bottom, Left, Right, Top, and diagonals Bottom-Left/Bottom-Right/Top-Left/Top-Right; Float: Up/Down; Wipe: From Bottom/Left/Right/Top).
  - Split: Vertical In / Vertical Out / Horizontal In / Horizontal Out.
  - Shape: Circle / Box / Diamond / Plus, plus In / Out.
  - Wheel: spokes 1, 2, 3, 4, 8.
  - Random Bars: Horizontal / Vertical.
  - Spin, Spin & Grow, Grow & Spin: number of spins / direction (clockwise vs counter).
  - Zoom: possibly from object center vs slide center.
  - Fade, Grow, Swivel, Bounce: likely "Enter" sub-menu only (combine with Fly In from a direction).
  - Sequence (text objects): "As One Object" vs "By Paragraph" (official doc only confirms "all at once or by paragraphs").
- Because Split/Wipe/Shape/Wheel/Random Bars are masking effects, a web clone should implement them with CSS `clip-path`/SVG masks rather than transforms.
- Entrance animation plays at the object's timeline start; exit plays so that it *ends* at the object's timeline end (inferred from sync article; verify whether exit starts at end-minus-duration).
- No user-facing easing selector for entrance/exit was found; clone can use a fixed ease-out (Storyline's exact curves are undocumented).

### Gaps
- Official per-effect option lists for all 30 entrance/exit effects could not be found; the support page doesn't enumerate them and the in-app gallery is the only authoritative source.
- Whether "By Paragraph" has sub-options (e.g. by first-level bullet, by word/letter) — no source; Storyline is not known to support by-word/by-letter (unverified).
- Exact easing curves and whether entrance/exit effects honour prefers-reduced-motion — not documented (Emphasis article explicitly doesn't mention OS reduced-motion).

---

## 2. Emphasis animations (2024 / 2025)

### Takeaway
12 emphasis effects (5 in Jan 2024 + 7 in May 2025), multiple per object, default 0.75 s, each with an intensity/amount option, some with Direction and Easing; adding one auto-creates an editable "user clicks object" trigger.

### Cited Findings
- Introduced Jan 23, 2024 (Build 3.84.31647.0): "Choose from a library of emphasis animations… pulsing, shaking, and teetering" — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html); seven more added May 27, 2025 (Build 3.100.34725.0): "tilt, bounce, rotate, float, and more" — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Full effect/option table — [Storyline 360: Emphasis Animations](https://www.articulatesupport.com/article/Storyline-360-Emphasis-Animations):
  - Pulse — motion level low/medium/high
  - Grow — amount medium/large/larger or restore Original Size; Easing
  - Shrink — amount medium/small/smaller or Original Size; Easing
  - Shake — motion level low/medium/high
  - Teeter — motion level low/medium/high; Direction
  - Tilt — tilt amount low/medium/high; Direction
  - Tilt and Grow — grow amount medium/large/larger; Easing; Direction
  - Float — float height low/medium/high
  - Elastic — stretch amount low/medium/high, then returns to original size
  - Bounce — bounce height low/medium/high
  - Flash — blinks twice; no options
  - Rotate — Easing; Direction
- Adding an emphasis animation creates an editable trigger "when user clicks the object"; deleting the animation deletes its trigger, but deleting the trigger keeps the animation — [Emphasis Animations](https://www.articulatesupport.com/article/Storyline-360-Emphasis-Animations)
- Chaining example: Grow on click, then Shrink (Original Size) triggered "when Grow animation completes" or when timeline ends — implies an "animation completes" trigger event exists — [Emphasis Animations](https://www.articulatesupport.com/article/Storyline-360-Emphasis-Animations)
- Supported object types: shapes, images, buttons, characters, markers, text boxes, videos only — [Emphasis Animations](https://www.articulatesupport.com/article/Storyline-360-Emphasis-Animations)
- Grow/Shrink persist the size change (hence "restore original size" option) — inferred from options in [Emphasis Animations](https://www.articulatesupport.com/article/Storyline-360-Emphasis-Animations)
- Files with emphasis animations won't open in older Storyline versions — [Emphasis Animations](https://www.articulatesupport.com/article/Storyline-360-Emphasis-Animations)
- Accessibility guidance: choose low motion level, keep under 5 s — [Emphasis Animations](https://www.articulatesupport.com/article/Storyline-360-Emphasis-Animations)

### Inferences
- Emphasis animations are trigger-driven (action "Emphasize object"/"Play emphasis animation" — exact trigger action label unverified; a Jan 2026 fix note mentions an "emphasize trigger" per a search snippet of the Version History).
- Grow/Shrink/Tilt states are persistent end-states (transform retained), while Pulse/Shake/Teeter/Float/Elastic/Bounce/Flash return to rest.

### Gaps
- Direction values for Teeter/Tilt/Rotate (likely clockwise/counter-clockwise or left/right) and easing values (likely In/Out/In-Out + speed) not stated.
- Whether an emphasis animation can loop or be played on timeline start without a trigger — not documented.

---

## 3. Motion paths

### Takeaway
10 motion paths (Lines, Arcs, Turns; Circle, Square, Equal Triangle, Trapezoid; Freeform, Scribble, Curve), multiple per object, default 2 s, each auto-creates a "Move along path" trigger; Path Options = direction, Locked/Unlocked, Easing (Direction + Speed), Reverse Path Direction, Relative Start Point, Orient Shape to Path; pixel-precise start/end editing and snapping; "object intersects / intersection ends" trigger events.

### Cited Findings
- "10 motion paths, triggered by the timeline or learner actions"; named for trigger use; "Make objects move… from their initial or current position" — [All Features](https://www.articulate.com/360/storyline/all/)
- Gallery: Basic — Lines, Arcs, Turns; Shapes — Circle, Square, Equal Triangle, Trapezoid; Custom — Freeform, Scribble, Curve — [White Hat Experience (third party)](https://www.whitehatexperience.com/storyline) (count 3+4+3=10 matches the official count)
- Path Options: some paths have selectable directions; paths are **unlocked** by default (move with object) vs **locked** (path stays put when object moves); **Easing** on by default at both start and end — the **Direction** sub-menu toggles easing on each end, the **Speed** sub-menu sets how subtle; **Reverse Path Direction**; **Relative Start Point** (new path starts from object's current location); **Orient Shape to Path** (faces direction of travel on non-linear paths) — [Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations)
- Orient Shape to Path is in Path Options on the Animations tab and applies to any non-straight path — [How to Orient Objects to Motion Paths](https://access.articulate.com/support/article/How-to-Orient-Objects-to-Motion-Paths-in-Articulate-Storyline-360)
- Rename a path via the Name field on the ribbon — [Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations)
- Fine-tuning (Nov 14, 2017, Build 3.10.13923.0): "Edit paths and start and end points individually or simultaneously using exact pixel positions and dimensions… snap start and end points to one another or to other objects" — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Triggering: adding a path auto-creates a **Move** trigger, default "when the timeline of the object starts"; can change When to User clicks, state visited, variable changes, or Timeline reaches (Time Type: Time in seconds, or Cue point). Moving a synced cue point moves the path; deleting the cue point leaves the path at that time — [Syncing Motion Path Animations](https://www.articulatesupport.com/article/Storyline-360-Syncing-Motion-Path-Animations)
- Intersection trigger events: "object intersects" (e.g. character on a path meets a doorway → show layer) and "object intersection ends / no longer intersect" — [How to Trigger Actions When Objects Intersect](https://access.articulate.com/support/article/How-to-Trigger-Actions-When-Objects-Intersect-in-Articulate-Storyline-360); […No Longer Intersect](https://access.articulate.com/support/article/How-to-Trigger-Actions-When-Objects-No-Longer-Intersect-in-Articulate-Storyline-360)
- Community-reported behaviours (search snippets, not verified): Relative Start Point continues from wherever the last path ended; a shape already moving on a path won't start a second path until the first finishes; intersect against grouped objects once failed but was later fixed — [community thread snippets](https://community.articulate.com/discussions/articulate-storyline/storyline-360-intersect-with-motion-path-doesn-t-behave-as-expected)

### Inferences
- Easing Direction values likely: None / In / Out / In & Out; Speed: Slow / Medium / Fast (UNVERIFIED — official text only says "Direction sub-menu turns easing on or off for each end; Speed adjusts how subtle").
- Path direction options likely: Lines — Down/Left/Right/Up and diagonals; Arcs — Down/Left/Right/Up; Turns — Down/Down Right/Left/Right/Up/Up Right etc. (UNVERIFIED).
- Clone needs: per-object ordered list of named paths; each path = SVG path + duration + easing in/out flags + speed + locked flag + relative flag + orient flag + reverse; trigger action "Move [object] along [path]"; hit-testing each frame for intersects/intersection-ends events (bounding-box based — exact geometry unverified).

### Gaps
- Whether intersection uses bounding boxes or shape geometry — undocumented.
- "Object enters/leaves" style events — no evidence they exist; only intersects / intersection ends confirmed.
- Freeform/Scribble/Curve drawing interactions (double-click to finish etc.) not documented in fetched sources.

---

## 4. Slide and layer transitions (incl. Morph)

### Takeaway
17 classic transitions (plus None) available for slides and layers — except Push and Uncover, which are slide-only — each with Effect Options (direction) and Duration, Apply to All; plus a Morph transition (March 2025).

### Cited Findings
- "17 transitions for slides and layers… fade, push, circle, box, cover, dissolve, clock, and zoom" — [All Features](https://www.articulate.com/360/storyline/all/)
- Gallery (third party; "Plush" is evidently a typo for Push): Subtle (12) — Fade, Push, Split, Random Bars, Circle, Diamond, Plus, In, Out, Uncover, Cover, Newsflash; Exciting (5) — Dissolve, Checkerboard, Blinds, Clock, Zoom — [White Hat Experience](https://www.whitehatexperience.com/storyline). A second third-party source shows the ribbon as Fade, Push, Split, Random Bars, Circle, Diamond, Plus, In, Out, Uncover, Cover — [search snippet, bonlinelearning.com](https://bonlinelearning.com/animations-and-transitions-in-articulate-storyline/). 12+5=17 matches the official count.
- Push and Uncover aren't available for layers — [Adding Transitions to Slides and Layers](https://www.articulatesupport.com/article/Storyline-360-Adding-Transitions-to-Slides-and-Layers)
- Most transitions have direction via Effect Options; speed via Duration (seconds); Apply to All on a base layer applies to all slides' base layers incl. slide masters; on a layer applies to all layers of the current slide; transitions also apply to slide masters and feedback masters — [Adding Transitions](https://www.articulatesupport.com/article/Storyline-360-Adding-Transitions-to-Slides-and-Layers)
- Morph: "fluid transitions that seamlessly animate objects, shapes, and other content between slides" — March 18, 2025 (Build 3.98.34222.0) — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Morph details: works when two slides share at least one object (duplicate slide, change object, apply Morph to the *second* slide); matching by object ID shown in parentheses in right-click menu; supports shapes, basic text, slide backgrounds, buttons, icons, images; other slide animations start after the morph completes; only Duration is configurable; files won't open in older versions; PowerPoint morph imports but some elements (images) may misbehave — [Storyline 360: Morph Transition](https://www.articulatesupport.com/article/Storyline-360-Morph-Transition)
- PowerPoint transitions with no close equivalent don't import — [PowerPoint import article](https://www.articulatesupport.com/article/Storyline-360-Understanding-How-PowerPoint-Animations-and-Transitions-Are-Imported)

### Inferences
- "In" and "Out" are the Zoom-like box/shape transitions ("box" in Articulate's marketing list); "Circle/Diamond/Plus/In/Out" mirror the Shape entrance effect shapes.
- Likely directions (UNVERIFIED): Push/Cover/Uncover — From Bottom/Left/Right/Top; Split — Horizontal/Vertical In/Out; Random Bars/Blinds/Checkerboard — Horizontal/Vertical; Clock — Clockwise/Counter-clockwise/Wedge; Zoom — In/Out; Fade — Smoothly/Through Black.
- Morph on layers: not addressed; treat as slide-only until verified.

### Gaps
- Official named list and per-transition option list not found on support pages; "Newsflash" and "Checkerboard" are confirmed by only one third-party source.
- Default transition duration not documented.

---

## 5. Buttons, button sets, check boxes, radio buttons

### Takeaway
Buttons have style gallery + icons, five built-in states (Normal, Hover, Down, Visited, Disabled) plus custom states; button sets enforce single selection. Check boxes and radio buttons are separate Insert items; their official articles could not be fetched.

### Cited Findings
- Insert > Button > choose style > draw on slide/layer; Format tab for style/colors/effects (theme colors) and icons; Set as Default Button; Format Shape > Text Box for alignment/margins/autofit; built-in states Normal, Hover, Down, Visited, Disabled (editable, custom states allowed); button sets allow only one selected at a time, multiple sets per slide; accessibility: Tab/Enter/Space operation, alt text for icon-only buttons, ≥24×24 px, 4.5:1/3:1 contrast — [Storyline 360: Working with Buttons](https://www.articulatesupport.com/article/Storyline-360-Working-with-Buttons)
- Icon library additions: chevron icons (Jul 19, 2022), info (i) and exit (x) icons (Dec 13, 2022), X social logo (Apr 29, 2025) — for buttons and markers — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Quick toggle between current state and hidden/disabled (Jul 19, 2022); rename/reorder states (May 24, 2022) — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Keyboard: Tab/Shift+Tab between interactive elements, arrows within radio groups, Space toggles checkboxes (search-result summary of Articulate accessibility pages) — [Storyline 360: How to Design an Accessible Course](https://access.articulate.com/support/article/Storyline-360-How-to-Design-an-Accessible-Course)
- Open gaps: radio buttons can't be selected with VoiceOver on iPadOS; click-to-load web object overlays not exposed as buttons — [Accessibility Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan). Resolved: March 2026 check boxes + alt text announced as one element; Sept 2026 keyboard deselect in Freeform Pick One/Pick Many — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)

### Inferences
- Check boxes/radio buttons likely have a Selected state (and Selected Hover etc.) and radios are auto-grouped into a button set (UNVERIFIED — official articles unreadable).
- "Show Hand Cursor on Hover" exists on hotspots (cited below); likely also on buttons (unverified).

### Gaps
- Button icon position/size options; full check box / radio button state list — articles "Working with Check Boxes/Radio Buttons/Button Sets" returned JS shells.

---

## 6. Sliders and dials

### Takeaway
Both bind to an auto-created number variable, update while dragging (default) or on release, with Start/End/Initial/Step (−9999..9999, 2 decimals). Sliders are horizontal and made vertical by rotation; dials add Rotation (arc degrees, 0.01–9999°, >360 = multi-turn), Show Arc (editor only), ready-made gallery or Convert to Dial for custom art with movable rotation point.

### Cited Findings
- Slider: Insert > Slider > type; horizontal by default, rotate 90° for vertical; handles: corner = whole slider, left/right = track length, left yellow = track thickness, top yellow = thumb size; Design tab: Variable (auto number var, re-bindable), Update (while dragging default / after release), Start default 0, End default 10, Initial default 0 (must be within range), Step default 1 — ranges −9999..9999, up to 2 decimals; Format tab styles/colors/effects (theme colors); triggers when slider moves or variable changes; display value via variable reference in text; a11y: Tab/Shift+Tab to thumb, arrow keys move it; screen reader Focus mode (Space/Enter to enter), Esc to Browse mode — [Working with Sliders](https://www.articulatesupport.com/article/Storyline-360-Working-with-Sliders)
- Dial: ready-made via Insert > Dial gallery, or custom via selecting pictures/shapes/captions/characters/text boxes > Insert > Dial > Convert to Dial; Design tab: Variable, Update, Rotation default 180° (0.01°–9999°, >360 = more than one turn), Show Arc (editor only, always hidden in output), Start Value (green flag) default 0, End Value (red flag) default 12, Initial Value (yellow diamond) default 6, Step default 1 (min 0.01, max = End Value; smaller steps = more tick marks); custom dials: drag black crosshairs to move rotation point (off-center = object travels circular path); ready-made: rotating face rotates arc too; custom: face and arc rotate independently — [Working with Dials](https://www.articulatesupport.com/article/Storyline-360-Working-with-Dials)
- New built-in dial style added Dec 12, 2016 (Build 3.2.9598.0) — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Slider open a11y gap: values lack meaningful labels; new sliders may be mis-numbered ("Slider 2") — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)
- Dials "move in an arc or circular path, unlike sliders which move along a straight path" — [search snippet, community Using Dials](https://community.articulate.com/kb/storyline-360-essentials/using-dials-in-storyline/1210861)

### Inferences
- Variable value = Start + n·Step, clamped; thumb snaps to steps. Keyboard arrow increment for sliders presumably = one Step (unverified). Dial keyboard support not documented.
- Slider track/thumb/fill are formatted as a single object via Format styles (no separate per-part settings documented).

### Gaps
- Dial keyboard/screen-reader behaviour; number and look of ready-made slider/dial gallery types; whether sliders have states (thumb hover/down) — not documented in fetched sources.

---

## 7. Hotspots and markers

### Takeaway
Hotspots are invisible clickable shapes (semi-transparent in editor) with hand cursor on hover toggle; markers are icon buttons with an expanding label (title, description, one image/video, audio) opening on hover (title only) / click (full), with pulse animation by default.

### Cited Findings
- Hotspots: Insert tab > choose a hotspot shape; resize/rotate/position; stacking matters (covered hotspots don't fire); semi-transparent while editing, completely invisible in preview/publish; hand cursor on hover by default, toggle "Show Hand Cursor on Hover"; need triggers (multiple allowed, e.g. hover → show layer, click → jump) — [Working with Hotspots](https://www.articulatesupport.com/article/Storyline-360-Working-with-Hotspots). (Rectangle/oval/freeform shape names not stated on the page.)
- Hotspots and drop-down lists became keyboard-accessible Jan 21, 2020 (Build 3.36.21213.0) — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Hotspot a11y gaps: hotspot selector animation can't be paused; focus order skips objects whose only triggers are right-click/click-outside/hover — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)
- Markers: icon library (Format > Change Icon), icon color default Text/Background Light 1, marker color default Custom 1; resizable (min 44×44 recommended; size control added May 28, 2024); label with title/description/media, Apply to All label formatting; label position drags in a circle around marker; audio: from file, record mic, text-to-speech, AI audio (TTS/SFX added Oct 22, 2024); Audio Only checkbox hides label in output; media: one picture or video (file, website e.g. YouTube/Vimeo, record webcam); pulse animation by default, change/remove via Animate drop-down; hover shows title only, click shows full label (closes on re-click or click elsewhere); Show All on Hover option; Set as Default Marker; keyboard-accessible by default — [Working with Markers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Markers); dates — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Markers fully keyboard-accessible since June 23, 2020 (Build 3.41.22450.0) — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)

### Inferences
- Marker Animate drop-down probably offers more than Pulse/None (unverified).

### Gaps
- Full marker animation option list; hotspot shape list (rectangle/oval/freeform is widely assumed but not confirmed in fetched text).

---

## 8. Scrolling panels, data-entry fields, web objects

### Takeaway
Vertical-only scrolling container; text/numeric entry fields auto-bind to variables; web objects embed a URL or local folder in-slide or new window.

### Cited Findings
- Scrolling panel: Insert > Scrolling Panel, draw; on slides, layers, slide masters; can contain text boxes, shapes, pictures, characters, videos, web objects; no nested scrolling panels, no master-placeholder objects; vertical scrolling only (wider content is clipped, no horizontal scrollbar); transparent by default, formattable fill/outline/effects — [Working with Scrolling Panels](https://www.articulatesupport.com/article/Storyline-360-Working-with-Scrolling-Panels)
- Data entry: Text Entry (alphanumeric) and Numeric Entry (numbers, decimals, hyphen for negatives); auto-creates a variable + trigger setting variable to input (deleting field deletes both); customizable instruction (placeholder) text; separate formatting for instruction text and learner input text (font, size, color, bold, italic, horizontal alignment); convertible to freeform text-entry question (one evaluated field per slide); variable references display input — [Working with Data-Entry Fields](https://www.articulatesupport.com/article/Storyline-360-Working-with-Data-Entry-Fields)
- Character limits on text-entry fields added Apr 29, 2025 (Build 3.99.34516.0); wrap-text checkbox replaced autofit Nov 7, 2023 — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html); entry fields show scrollbar on overflow (Dec 2025); follow custom focus order (May 2026); gaps: no input-purpose/autocomplete declaration (WCAG 1.3.5) — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)
- Web objects: Address (URL) or Browse to local folder containing index.htm/index.html (all files imported); Test Link; Load automatically (unchecked = click to load, with replaceable placeholder picture); Display in Slide (Scale with slide — unchecking keeps text crisp, added Jul 18, 2023) or New browser window (Window Size presets or Custom px; Browser Controls Default/None); no preview in Storyline — must publish; use https — [Adding Web Objects](https://www.articulatesupport.com/article/Storyline-360-Adding-Web-Objects); [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Web objects: keyboard focus can move inside; alt text read (Dec 2025); custom focus order respected (Mar 2024) — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)

### Inferences
- Entry-field variable is set via an auto "when control loses focus" trigger (the article links to "Object Loses Focus" trigger article; not explicitly confirmed).

### Gaps
- Scrolling panel scrollbar appearance, mouse-wheel/keyboard scrolling; numeric field min/max validation — not documented.

---

## 9. 360° images

### Takeaway
Dedicated 360° image editor (launched beta July 2021, GA Oct 2021) with markers and hotspots (rectangle or custom polygon), Free navigation vs Guided tour, initial view (lat/long), progress indicator, tooltips (35 chars), hotspot hints (250 chars), buttons in labels (35 chars), light/dark theme, xAPI.

### Cited Findings
- Timeline: launched Jul 27, 2021 (3.54); hotspot hints Aug 24, 2021; alt text Sep 21, 2021; built-in accessibility + GA Oct 26, 2021; tooltips + custom xAPI statements Nov 30, 2021; buttons in labels + exclude from progress, "Media" tab renamed "Label" Jan 18, 2022; streaming video in 360° images Apr 4, 2023 — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Navigation: Free navigation vs Guided tour (one at a time in panel order, drag to reorder); initial view only in Free mode (Interaction > Edit, move camera, latitude/longitude, Set/Reset/Cancel); progress indicator optional in Free ("Show progress indicator"), always on in Guided ("1 of 5 visited"); Exclude from progress count (Free only, dashed border) — [Controlling Navigation in 360° Images](https://www.articulatesupport.com/article/Storyline-360-Controlling-Navigation-in-360-Images)
- 360 hotspots: rectangle (drag) or custom shape (click control points; drag/delete points); label title/description, light/dark theme, square/rounded corners, hide connector; audio (file, media library, mic, TTS, captions); picture (CL360, file, media library, screenshot) or video (CL360, file, media library, webcam); tooltip ≤35 chars (Free mode); hover-only hotspots count as viewed on hover, with label/trigger only on click; buttons in labels (≤35 chars, accent/font, Normal/Hover states not customizable); hints ≤250 chars in Guided tour (Reveal Hotspots off), lower-right, collapse after click; visual cues: Reveal Hotspots, Pulse Hotspots If Unvisited (transparent pulsing square, full shape on hover, hand cursor); click thickens border; clicking outside makes hotspots flash; unvisited = theme Control 1 color; visited = darker — [Adding Hotspots to 360° Images](https://www.articulatesupport.com/article/Storyline-360-Adding-Hotspots-to-360-Images)
- 360 markers: Marker button or right-click > Insert Marker; Switch Type (marker↔hotspot); icon presets / CL360 icons / Custom / No icon / sequential numbers; accent color default Accent 1, Invert Marker Theme; Interaction tab Theme (light/dark) for all; Corners; Markers setting toggles pulse for unvisited; non-customizable states Normal (pulse), Hover (dim/brighten + hand), Selected (outline), Visited (pulse stops) — [Adding Markers to 360° Images](https://www.articulatesupport.com/article/Storyline-360-Adding-Markers-to-360-Images)
- Open gap: authors can't change 360 marker fill/icon colors for contrast — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)

### Gaps
- Zoom/FOV limits, auto-rotate, keyboard camera controls, completion trigger/variable names — articles "Adding Interactivity/Accessibility to 360° Images" not readable.

---

## 10. Mouse cursor objects

### Takeaway
Cursor objects (mainly for screen-recording steps) with cursor gallery or custom .cur/.ani, click sound None/Single/Double, click effect toggle, straight vs curved path, Enter From, Reduce Speed Before Click; timing via timeline bar.

### Cited Findings
- Insert > Mouse; auto-added on step-by-step screen recordings; Format tab: Cursors gallery, Browse for Cursors (.cur/.ani); Click Sound None/Single/Double (plays at path end); Show Click Effects; Straight Pointer Path (off = curved); Enter From (disabled when previous slide's cursor determines it); Reduce Speed Before Click; movement start/end set by dragging timeline bar edges — [Working with Mouse Cursors](https://www.articulatesupport.com/article/Storyline-360-Working-with-Mouse-Cursors)

### Gaps
- Highlight/zoom-pan effects for recordings are a separate feature (All Features mentions "zoom-and-pan effects") — [All Features](https://www.articulate.com/360/storyline/all/); not researched further.

---

## 11. Freeform drag and drop

### Takeaway
Freeform question with Drag Item → Drop Target mapping (decoys allowed), Drag & Drop Options: return to start if dropped outside (any / correct target), reveal items one at a time (custom order), snap to target (modes incl. Snap to center, Tile, Stack random, Stack offset, Free), one item per target (second pushes first out), delay drop states until submit; states Drag Over, Drop Correct, Drop Incorrect. Not keyboard accessible (open gap as of Nov 2026).

### Cited Findings
- Options opened from Form View Question tab or Slide View Question Tools—Design > Drag & Drop Options; Drag Item/Drop Target columns; each item → one target, target can accept many; decoy item (target None), decoy target (item None); Delete Choice; Return item to start point if dropped outside [any drop target | a correct drop target]; Reveal drag items one at a time (… sets sequence); Snap dropped items to drop target (dropdown, "tiled or stacked"); Allow only one item in each drop target (second pushes first out); Delay item drop states until interaction is submitted; question settings: shuffle, feedback, branching, score, attempts, required/skippable; Insert > Remove Freeform — [Drag-and-Drop Questions](https://www.articulatesupport.com/article/Storyline-360-Drag-and-Drop-Questions)
- Snap modes named in community threads: Stack offset (on top, offset slightly right), Free (wherever released, on target), Tile and Stack random (for multiple items per target); Snap to center implied — [search snippets, community thread](https://community.articulate.com/discussions/articulate-storyline/snap-options-for-drag-n-drops-in-storyline) (UNVERIFIED in official docs)
- Drag Over / Drop Correct / Drop Incorrect states only work on freeform drag-and-drop slides — [search summary of Articulate community articles](https://community.articulate.com/kb/storyline-tips-tricks/5-ways-to-customize-drag-and-drop-interactions/1216742) (snippet only)
- Accessibility: drag and drop (matching, sequence, ranking, freeform) lacks full keyboard access — open, Planned, no date; workaround = community "Accessible Drag-and-Drop Chat Interaction" — [Maturity Plan (Nov 13, 2026)](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan). Table text and sequence D&D answers got accessible text June 2024 — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)
- Trigger events "object dropped on" and dragged-over exist (snippet mentions "When the object is dropped on" as an intersect substitute) — [search snippet, community](https://community.articulate.com/discussions/discuss/object-intersection-not-working/949697)

### Inferences
- A clone can exceed parity by adding keyboard D&D (pick-up/drop with Space/Enter + arrows), since Storyline itself fails WCAG 2.1.1 here.

### Gaps
- Exact snap-mode list and pixel offsets; whether "Snap to center" is the default — not in official text.

---

## 12. Video, web video, webcam

### Takeaway
Video in slide or new window, Play automatically / when clicked / when triggered, accessible controls (dark/light theme or none), volume presets, compression, poster frame, built-in editor, captions; Video from Website via embed code; webcam recording is available as a marker/360 label media source (and per recollection Insert > Video > Record Webcam). No "interactive video" chapters feature found.

### Cited Findings
- Play Video: Automatically (timeline reaches start; with controls "Show none" a pause-on-click checkbox appears) / When clicked / When triggered; Show Video in slide or new browser window; Video Controls: accessible controls in dark or light theme, or Show none (Classic player: Below video / None); Volume Low 50% / Medium 100% / High 150% / Mute; built-in editor (trim, crop, volume, brightness/contrast, logo/watermark); Compression Automatic / None (MP4/WebM); captions editor (AI-generated, import/export/delete); right-click: Group (to rotate), Preview, Edit, Change Embed Code (web videos), Replace, Export (MP4/WebM), Set Poster Frame, Export Frame as Picture, Rename; website videos don't support volume, editor, play options, controls — [Adjusting Video Properties](https://www.articulatesupport.com/article/Storyline-360-Adjusting-Video-Properties)
- Version notes: relative paths for web video (May 30, 2023); video for low-bandwidth learners (Feb 21, 2023); WebM support then MP4-only transcoding (Dec 2025); "Reduce distractions during video playback with a video setting" (Feb 3, 2026); per-language videos in localized courses (June 9, 2026); export captions from Video Tools—Options tab (Aug 18, 2026) — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html); [2026 entries](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Webcam as media source in markers ("Record Webcam") and 360° labels — [Working with Markers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Markers); [Adding Markers to 360° Images](https://www.articulatesupport.com/article/Storyline-360-Adding-Markers-to-360-Images)
- Video a11y gaps: overlay button doesn't convey play/pause state; no built-in transcript button in modern player (note: Sept 2025 transcript button listed as resolved — conflicting entries on same page); captions don't show in new-window videos; Video from Website sits at end of focus order — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)
- Cue points can trigger animations/motion paths (Timeline reaches cue point) — [Syncing Motion Path Animations](https://www.articulatesupport.com/article/Storyline-360-Syncing-Motion-Path-Animations)

### Gaps
- No evidence of an "interactive video" feature with chapters/markers inside the video player in Storyline 360 (interactivity is via timeline cue points + triggers + layers). Loop / "hide when complete" options not in the official article (unverified whether they exist).
- What the Feb 2026 "reduce distractions" video setting is exactly — only a fragment found.
- Standalone Insert > Video > Record Webcam article not read.

---

## 13. Cross-cutting accessibility summary (Nov 2026)

### Takeaway
Most objects are keyboard operable (buttons, check boxes, radios, sliders, markers, hotspots, entry fields, web objects); drag-and-drop is the main non-keyboard object; no documented automatic prefers-reduced-motion handling — authors must build an animation-off toggle.

### Cited Findings
- Slider keyboard: Tab to thumb, arrows move; screen reader Focus/Browse mode notes — [Working with Sliders](https://www.articulatesupport.com/article/Storyline-360-Working-with-Sliders)
- Markers keyboard-accessible by default — [Working with Markers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Markers)
- Drag-and-drop no full keyboard access (Planned); Maturity Plan "doesn't mention reduced-motion support" — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)
- New accessibility toggle in the timeline to control which objects are visible to screen readers (Apr 14, 2026, Build 3.115.36688.0); Likert question keyboard/screen-reader accessible (Feb 17, 2026) — [Version History 2026](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Focus Order window (renamed from Tab Order Sept 29, 2020) manages tab order of interactive objects and reading order of others — [Version History](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)

### Gaps
- Dial keyboard behaviour; scrolling panel keyboard scrolling; 360° image keyboard camera controls — no readable source.
- No 2026 release (Jan–Nov) added new animation types, transitions, or interactive object types; 2026 changes were AI-assisted authoring (JS animations, motion paths via chat, triggers via chat) — [Version History 2026](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History). Latest build seen: Nov 10, 2026 (3.130.39111.0).
