# Rebuilding Storyline 360, one verified feature at a time

Storyline 360 as of November 2026 is a timeline-driven slide authoring tool. A 1:1 open-source clone has to reproduce eleven systems. The first five make up its runtime:

- a scene → slide → layer → object model with PowerPoint-style masters;
- a per-layer timeline with cue points;
- per-object state machines;
- an event → action trigger engine with conditions and an Else branch;
- project-global variables, with a JavaScript bridge that gained an object-level animation API in March 2025.

The other six sit around that runtime: 20 form-based and 6 freeform question types with result slides and banks; a media stack (waveform editor, two TTS systems, captions, screen recorder); an agentic AI Assistant that by October 2026 edits almost every part of a project; a Modern/Classic player; a Localization system that stores every language in one file; and SCORM 1.2/2004, AICC, xAPI and cmi5 publishing with Review 360 collaboration.

The newest dated build in these notes is 3.130.39111.0 (Nov 10, 2026). No 2026 release added a new animation, transition or interactive-object type. The 2026 releases went into AI, accessibility and localization ([Version History 2026](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)).

About two-thirds of what follows is confirmed against Articulate's own pages or a verbatim copy of its release notes. The rest is either third-party or recalled, and each such item is flagged. Several of the flagged items are load-bearing: the full trigger action/event catalog, the condition operators, the per-effect animation options, the transition gallery, and the cmi interaction mapping. These need a session with the real app or a published package before code is written.

Storyline also misses its own accessibility targets in ways a web-native clone can fix. Its September 2026 conformance report admits these gaps: drag-and-drop isn't keyboard operable, there's no language-of-parts support, there's no author-controlled player tab order, and there's no reduced-motion handling ([ACR/VPAT](https://www.articulate.com/about/accessibility/storyline-360-accessibility-conformance-report-vpat/)). The clone can be both faithful and better.

## How to use this spec: status codes, sources and coverage

Every feature row below has a status:

| Code | Meaning |
|---|---|
| **V** | Verified against an official Articulate page or the official Version History |
| **V-rn** | Verified from a word-for-word copy of the Version History ([storyline-on-mac#27](https://github.com/elearningplugins/storyline-on-mac/issues/27), builds 3.57–3.127) |
| **S** | From a third-party or secondary source (handout, blog, community snippet). Plausible, but check it |
| **U** | Unverified. Recalled or inferred, and must be confirmed in the Storyline app before it becomes spec |

The **Added** column gives the build or date where one is known. The source base has three structural limits:

- Most articulatesupport.com articles render only through JavaScript, and many guessed article addresses returned an empty shell.
- community.articulate.com returned HTTP 403 throughout, so the forum was available only as search snippets.
- The CDN copy of the Version History stops at Dec 8, 2025. 2026 items come from the support-site Version History, the AI Assistant Version History, the GitHub copy (to 3.127, Sep 29, 2026) and Articulate's quarterly blogs.

Release cadence matters for a clone's compatibility story. Nearly every feature added since 2022 comes with the note that "files won't open in older versions". Examples are emphasis animations, Morph, Set focus, Else and Toggle state. A clone's `.story` importer therefore has to handle element types that older Storyline builds can't read ([Emphasis Animations](https://www.articulatesupport.com/article/Storyline-360-Emphasis-Animations); [Morph Transition](https://www.articulatesupport.com/article/Storyline-360-Morph-Transition)).

## 1. The project model: scenes, slides, masters and the authoring shell

A project is an ordered list of **scenes**, each containing **slides**. One scene is the **starting scene**, shown with a red flag. Setting a new starting scene also moves it to index 1. Moving another scene to index 1 does not move the flag. Renumbering a scene updates the player menu order unless the menu has been customised. Reordering the menu never changes Story View order ([Using Story View](https://www.articulatesupport.com/article/Storyline-360-Using-Story-View)).

Each slide carries properties that the runtime must honour. **"When revisiting"** defaults to "Automatically decide", which behaves like this:

- Slides with only simple objects (text, images, audio, video) are **reset**.
- Slides with buttons or stateful objects are **resumed**.

Layers use the same heuristic ([Adjusting Slide Properties](https://www.articulatesupport.com/article/Storyline-360-Adjusting-Slide-Properties)).

Masters copy PowerPoint's model. A master is a collection of layouts. Layouts hold placeholders, plus Title and Hide Background Graphics toggles. A master or layout that is in use can't be deleted, and "Show Slides Using This Master/Layout" lists clickable links to each slide that uses it ([Using Slide Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Slide-Masters)). **Feedback masters** are a second, parallel tree that applies to feedback layers rather than slides. Each has five fixed layouts: Correct, Incorrect, Try Again, Review, Thank You ([Using Feedback Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Feedback-Masters)).

### Story View, scenes and slide properties

| Feature | Exact options / defaults / behaviour | Status | Added |
|---|---|---|---|
| Story View entry | Button lower-right by the zoom slider; View > Story View; Story View tab under the ribbon | V | — |
| New / duplicate / rename / delete scene | Home > New Scene. Ctrl+D duplicates with all slides. Default name "Untitled Scene". Delete removes the scene's slides too | V | — |
| Starting scene | Red flag. Home > Starting Scene or right-click. Setting it forces index 1 | V | — |
| Scene index renumber | Index drop-down. Updates the menu unless it has been customised | V | 3.67 |
| Collapse/expand scenes | Triangle on each scene. "Collapse All Scenes" / "Expand All Scenes" | V | — |
| Branch links | Chain icon offers "Link to Slide" / "Link to Scene". Lines and arrows show relationships | V | — |
| Slide ops | New Slide Ctrl+M, Duplicate, Record Screen, rename (Story View title only), drag reorder with a blue drop arrow, Shift/Ctrl multi-select across scenes, Apply Layout, Reset Slide, Format Background | V | — |
| Thumbnails below 30% zoom | Still rendered | V-rn | 3.106 |
| Slide tabs | Slides open as tabs. Ctrl+Tab cycles, Ctrl+W closes | V | — |
| Slide advances | Automatically / By user | V | — |
| When revisiting | **Automatically decide (default)** / Resume saved state / Reset to initial state | V | — |
| Result slide selector | Shown only on question slides | V | — |
| Navigation controls | Prev / Next / Submit check boxes. Content slides default to Prev+Next, question slides to Submit. Separate swipe next/previous check boxes | V | — |
| Player features per slide | Player defaults, or "Custom for the selected slides" + per-feature check boxes. "Reset" reverts | V (exact checkbox list U) | — |
| Quiz navigation on submitted questions | Player nav on/off for submitted questions | V-rn | 3.79 (Aug 22, 2023) |
| Slide Properties location | Story View lower-right panel (multi-slide edit). Slide View gear on the Slide Layers panel | V | — |
| Panels | Drag a title to undock. "Redock" per panel. View > "Redock All Windows" | V | — |
| Question banks | Home > Question Banks. Every project starts with "Question Bank 1" | V | — |

### Slide size

| Feature | Exact options / defaults / behaviour | Status | Added |
|---|---|---|---|
| Default size | **16:9 1920×1080** default, plus a 9:16 1080×1920 preset ([GH#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)). Earlier widescreen default 960×540 (from 3.53, Jun 2021). 4:3 default 720×540 ([Text Autofit](https://www.articulatesupport.com/article/Storyline-360-Text-Autofit-Improvements)) | V-rn | 3.122 (9:16 dated Jul 21, 2026 in [VH](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)) |
| Font scaling on resize | On by default | V-rn | 3.84 (Jan 2024) |
| Change Story Size dialog | Design tab, "Scale to fit" | S | — |
| Accessible starter template | In-app | V-rn | 3.100 (May 27, 2025) |
| Localization sample project | In-app | V-rn | 3.114 |

### Masters, layouts, feedback masters and themes

| Feature | Exact options / defaults / behaviour | Status | Added |
|---|---|---|---|
| Slide Master view | F4, click the theme name lower-left, or View > Slide Master. Master thumbnail larger than its layouts | V | — |
| Master/layout commands | Insert Slide Master, Insert Layout (title placeholder by default), Rename, **Preserve Master**, Duplicate, Delete (blocked when in use), Show Slides Using…, Close Master View | V | — |
| Placeholders | Content, text, picture, character, video, web object. Image placeholders accept the media library (3.89) | V | — |
| Layout layers + audio on layouts | Layouts can have layers, and audio can sit on a layout layer | V-rn | fixes 3.94/3.98 |
| Find master/layout usage | Includes feedback masters | V-rn | 3.118 (May 27, 2026) |
| Themes | Bundle colors + fonts + objects, per master. "Save Current Theme" → `%AppData%\Articulate\Storyline\Themes`. "Browse for Themes". "Set as Default Theme" | V | — |
| Theme colors | Hover previews, click applies to the current master, right-click "Apply to All Slide Masters". "Create New Theme Colors". Built-in sets can't be edited | V | — |
| Theme color slots | PowerPoint model (Dark1/Light1/Dark2/Light2, Accent1–6, Hyperlink, Followed Hyperlink) | U | — |
| Theme fonts | "Create New Theme Fonts". Heading + Body pair | V (pair U) | — |
| Background Styles | Apply to the master, or "Apply Only to This Slide". Format Background has Fill and Picture tabs | V | — |
| Color picker | Saved custom colors (3.70), gradients + HSL (3.71), eyedropper | V-rn | 3.70/3.71 |
| AI theme colors | From an image or a prompt | V-rn | 3.109 (Jan 21, 2026) |
| Feedback master view | F5 or View > Feedback Master. "Theme Preview". Inherits colors/fonts from the slide it's applied to | V | — |
| Feedback master defaults | Default layer properties (a11y, revisit) 3.69. Bulk-apply to question slides 3.74. New projects use accessible feedback layers 3.85 | V-rn | 3.69/3.74/3.85 |
| Title placeholders = Heading 1 | New projects, slide and feedback masters | V | Nov 10, 2026 |

### Templates, Content Library and characters

| Feature | Exact options / defaults / behaviour | Status | Added |
|---|---|---|---|
| Custom templates | Save a project as a template and insert its slides. Can include result slides | V-rn | — |
| Content Library 360 | Ctrl+Shift+M inserts a slide template. Ctrl+Shift+J opens the media browser | V | — |
| Characters | "Photographic and illustrated", **100,000+** combinations of character/expression/pose/perspective. Left filters, sort drop-down, zoom slider. "Download from 360" for items not installed. Once inserted they behave like images | V ([Characters](https://www.articulatesupport.com/article/Storyline-360-Adding-Content-Library-360-Characters)) | — |
| Character states | Expression, pose and perspective can change per state. Expression states need triggers | V | — |
| AI Avatars | Inserted from character/video placeholders (Nova credits) | V ([AI VH](https://www.articulatesupport.com/article/AI-Assistant-Version-History)) | Oct 15, 2026 |

### Editor shell: shortcuts, paste, import

The authoring shell is keyboard-dense. The documented shortcut map is part of the parity surface ([Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts)):

| Key | Action | Key | Action |
|---|---|---|---|
| F2 | Select text / rename | F3 | Slide View |
| F4 | Slide Master | F5 | Feedback Master |
| F7 | Spell check | F10 | Publish |
| F12 | Preview project (console during preview) | Shift+F12 | Preview scene |
| Ctrl+F12 | Preview slide | Ctrl+Shift+F12 | Preview selection |
| Alt+F12 | 360° preview | Shift+F9 | Gridlines |
| Ctrl+H | Timeline visualization | Ctrl+K | Hyperlink/trigger |
| Ctrl+M | New slide, same layout | Ctrl+Q | New question slide |
| Ctrl+P | Publish to Word | Ctrl+J | Insert picture |
| Ctrl+T | Text box | Ctrl+D | Duplicate |
| Ctrl+G / Ctrl+Shift+G | Group / ungroup | Ctrl+Alt+V | Paste Special |
| Ctrl+Shift+C / V | Copy / paste formatting | Ctrl+Shift+D | Paste in place |
| Ctrl+Enter | Format dialog | Ctrl+Shift+Enter | Size and Position |
| Ctrl+Arrow | Nudge by grid (snap off) or 1 px (snap on) | Ctrl+Shift+Arrow | Resize by the same amounts |
| Ctrl+= / Ctrl+Shift+= | Sub/superscript | Ctrl+Shift+> / < | Font size up/down |
| C | Cue point (during playback) | Space | Play/pause timeline |

The ribbon also supports Alt-key sequences (Alt, N, V inserts a video) and Quick Access Toolbar slots on Alt+number. Drag modifiers:

- Shift: constrain movement or keep aspect ratio.
- Alt: 1 px fine control.
- Ctrl: copy, or resize from the centre.
- Ctrl+Shift: duplicate along an axis.

The default grid is **8 px**.

Paste Special (3.63) keeps or discards four things from the source: duration, start time, animations and triggers ([GH#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)).

Imports:

- **PowerPoint** works without PowerPoint installed (3.112). It keeps line spacing (3.127), block arrows (3.122) and audio (3.121).
- **Other .story files**.
- **Engage interactions**, which can be exported, edited and replaced (3.86).
- **Excel question lists**.
- Opening a Storyline 1 file produces an upgraded copy (3.123).

Other dated shell features: Replace Fonts (3.127), a Missing Fonts Replace button (3.123) and "Remove all unused variables" (3.118).

## 2. The time engine: timeline, layers and states

The timeline is Storyline's core scheduling primitive. It has one row per object in z-order, with the top row frontmost. Each row has an eye (editor visibility), a padlock and, since 3.115 (Apr 14, 2026), an **accessibility toggle** that hides the object from screen readers and keyboard navigation. Each control also has a toggle-all version, which since 3.116 applies to every selected row ([Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline); [GH#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)).

A new slide's timeline is **5 seconds**, or as long as its audio. Right-clicking the background offers "Fit Timeline to Longest Object" and "Reset Timeline to Default" (3.63).

Scrubbing hides layers and doesn't fire triggers, though objects appear and disappear as the playhead passes (3.66). Timeline preview isn't interactive. Slide numbers, web video, web objects and Engage interactions don't render in it.

| Feature | Exact options / defaults / behaviour | Status | Added |
|---|---|---|---|
| Row timing | Drag a bar to set start, drag its right edge to set end. Yellow handles set animation duration, which syncs to the ribbon | V | 3.66 |
| Right-click timing | Align to Cue Point. Alignment › Align Object to Playhead / Align Playhead to Object Start / End. Show Until End. Show Always. Timing… (min:sec) | V | 3.68, 3.74 |
| Multi-row move | Shift/Ctrl select, rows move together | V-rn | 3.63 |
| Cue points | Right-click "Create Cue Point at Playhead", or **C** during playback. Delete one or Delete All. Drag to move. Used by "timeline reaches" and Jump to time | V | — |
| Visualization | Ctrl+H shows only objects under the playhead | V | — |
| Groups / answer choices | Collapse into one expandable row. Group rows align (3.116) | V | — |
| Audio / video rows | Edit Audio (double-click), Export Audio (MP3/WAV/both), Edit Video. "CC" labels on rows | V | 3.96–3.97 |
| "Show Always" exact semantics | Believed to keep the object visible regardless of timeline end | U | — |
| Play from playhead | Believed to be the play button's behaviour | U | — |

**Layers** are mini-slides on top of the base layer. Each has its own timeline and the property set below, all verified ([Working with Layers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Layers)):

| Layer property | Options / behaviour | Default | Status |
|---|---|---|---|
| Hide other slide layers | Hides all non-base layers while this one shows | On (implied) | V |
| Hide objects on base layer | Hides all base objects. Per-object eye under "Base Layer Objects". They return when the layer closes | Off | V |
| Prevent the user from clicking on the other layers | Blocks outside interaction. Forced on and greyed for Dialog layers | Off | V |
| Pause timeline of base layer | Pauses base animation/audio/video, which resume when the layer closes (video fixed 3.119) | Off | V |
| Hide slide layer when timeline finishes | Auto-hide at end of the layer's timeline | Off | V |
| Behavior | **Layer** / **Dialog** (modal: traps focus, dims the rest, 3.64). Label → `aria-labelledby`, Description → `aria-describedby`, each picking a slide text element or None | Layer (U) | V |
| Allow seeking | Yes / No / Automatically decide. Auto = seekbar drives the layer if hide-base, prevent-click or pause-base is on | Auto (U) | V |
| Revisiting | **Automatically decide** / Reset to initial state / Resume saved state | Automatically decide | V |
| Panel | Duplicate Selected Layer (groups preserved, 3.111). **Dim** check box (on). Drag reorder (stacking ≠ opening order). Base visibility locked | — | V |

This gives a layer data model of `{name, hideOtherLayers, hideBaseObjects, hiddenBaseObjectIds[], preventClickOtherLayers, pauseBaseTimeline, hideWhenTimelineFinishes, behavior, ariaLabelledBy, ariaDescribedBy, allowSeeking, revisit}`. Feedback layers live in a separate Feedback Layers panel on question slides.

**States** are per-object visual variants:

- **Normal** has a flag icon, can't be renamed, and is always first.
- **Built-in states** have a lightning-bolt icon and fire automatically, except character expressions.
- Renaming a built-in state removes its automatic behaviour, and renaming it back restores it.

Edit States mode has New State (built-in name or a custom one), Duplicate, Rename (unique names; trigger references update), Delete, Reset State, Done, "Dim background objects", "Editing states on" for switching objects, and "Insert Pictures as States" (file names become state names, so Hover.png maps to Hover). The States panel has an **Initial state** drop-down. A state can change text, shape, colour, effects, placement, size and animations ([Adding and Editing States](https://www.articulatesupport.com/article/Storyline-360-Adding-and-Editing-States)). Rename and reorder arrived in 3.64. Groups can have states, and animated GIFs replay on a state change (3.90–3.91).

The full built-in list in a 360-era `.story` reader is Normal, Hover, Down, Visited, Disabled, Selected, Hidden, Drag Over, Drop Correct, Drop Incorrect, Review, plus "combined variants" ([elabora-core](https://github.com/aureliendossantos/elabora-core/blob/HEAD/packages/core/src/import/storyline-source.ts)). That makes the list **S** grade, and the exact combined-state names (Hover Selected, Selected Disabled and so on) are **U**.

**Hidden** is a special state that doesn't appear in the States panel, and authors must not create a state with that name. A **Disabled** object ignores click triggers ([Toggle Hidden or Disabled](https://www.articulatesupport.com/article/Storyline-360-Toggle-Hidden-or-Disabled-State-Trigger)).

Priority rules between states need a resolver, and none of them is documented officially. Community evidence says Hover draws over Selected and Visited, and Disabled and Hidden override everything. Hyperlink text has its own normal/hover/active/visited style states ([Text Styles](https://www.articulatesupport.com/article/Storyline-360-Using-Text-Styles)).

## 3. Motion: entrance, emphasis, motion paths, transitions and Morph

Each object takes **one entrance, one exit, any number of emphasis effects and any number of motion paths**. Default durations are **0.75 s** for entrance, exit and emphasis, and **2 s** for motion paths. Animations can be added on slides, layers, masters, feedback masters and states ([Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations)).

Effect Options offer direction, shape, spin count or spoke count, depending on the effect. Some effects can be combined with Fly In/Out through an **Enter** sub-menu, and text can animate as one object or by paragraph.

The **Animation Painter** copies animations. Single-click applies once, double-click keeps it active, and Esc stops it.

No easing control is documented for entrance or exit effects. The AI guide's remark that Split, Wipe and Shape are "masking animations" that JS can't replicate confirms that a clone should build those with `clip-path`/SVG masks, not transforms ([AI JS animations snippet](https://www.articulatesupport.com/article/AI-Assistant-Using-AI-Prompts-to-Create-JavaScript-Entrance-Animations)). Built-in Spin always does full 360° turns.

### Entrance and exit effects

The official count of 15 entrance and 15 exit effects is verified ([All Features](https://www.articulate.com/360/storyline/all/)). The names come from a third-party handout whose count matches ([White Hat Experience](https://www.whitehatexperience.com/storyline)), so they are **S**. Every per-effect option below is **U**.

| Entrance | Exit | Likely Effect Options (U) |
|---|---|---|
| Fade | Fade | Enter sub-menu (combine with Fly) |
| Grow | Shrink | Enter sub-menu |
| Fly In | Fly Out | From Bottom/Left/Right/Top + 4 diagonals |
| Float In | Float Out | Up / Down |
| Split | Split | Vertical/Horizontal × In/Out (mask) |
| Wipe | Wipe | From Bottom/Left/Right/Top (mask) |
| Shape | Shape | Circle/Box/Diamond/Plus × In/Out (mask) |
| Wheel | Wheel | Spokes 1/2/3/4/8 (mask) |
| Random Bars | Random Bars | Horizontal / Vertical (mask) |
| Spin | Spin | Spins, direction |
| Spin & Grow | Spin & Shrink | Spins, direction |
| Grow & Spin | Shrink & Turn | Spins, direction |
| Zoom | Zoom | Object vs slide centre |
| Swivel | Swivel | Enter sub-menu |
| Bounce | Bounce | Enter sub-menu |

Other dated items:

- Animation durations became editable on the timeline in 3.66 (Jul 19, 2022) ([VH](https://cdn.articulate.com/assets/kb/sl360/en-Storyline-360-Version-History.html)).
- PowerPoint import maps animations to the nearest Storyline effect and drops those with no match. PowerPoint emphasis animations import from the Mar 3, 2026 update. "On click of shape" animations become click triggers ([PowerPoint import](https://www.articulatesupport.com/article/Storyline-360-Understanding-How-PowerPoint-Animations-and-Transitions-Are-Imported)).

### Emphasis effects (all V)

Emphasis effects arrived in two batches: Pulse, Shake and Teeter in 3.84 (Jan 23, 2024), and seven more in 3.100 (May 27, 2025). Adding one **auto-creates an editable "when user clicks the object" trigger**. Deleting the animation deletes the trigger, but deleting the trigger keeps the animation. Chaining uses the **Animation completes** event. Emphasis works only on shapes, images, buttons, characters, markers, text boxes and videos ([Emphasis Animations](https://www.articulatesupport.com/article/Storyline-360-Emphasis-Animations)).

| Effect | Options |
|---|---|
| Pulse | Motion level low/medium/high |
| Grow | Amount medium/large/larger or Original Size; Easing |
| Shrink | Amount medium/small/smaller or Original Size; Easing |
| Shake | Motion level low/medium/high |
| Teeter | Motion level; Direction |
| Tilt | Tilt amount low/medium/high; Direction |
| Tilt and Grow | Grow amount medium/large/larger; Easing; Direction |
| Float | Float height low/medium/high |
| Elastic | Stretch amount low/medium/high, then returns |
| Bounce | Bounce height low/medium/high |
| Flash | Blinks twice; no options |
| Rotate | Easing; Direction |

Grow, Shrink and Tilt leave a persistent transform, which is why "Original Size" exists. The others return to rest. The values for Direction and Easing are **U**.

### Motion paths

The 10 paths, triggered by the timeline or learner actions, are verified ([All Features](https://www.articulate.com/360/storyline/all/)). The gallery grouping is **S**:

- Basic: Lines, Arcs, Turns.
- Shapes: Circle, Square, Equal Triangle, Trapezoid.
- Custom: Freeform, Scribble, Curve.

Path Options are verified ([Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations)):

- Direction, where the path supports it.
- **Unlocked (default)**, so the path moves with the object, or **Locked**.
- **Easing**, on at both ends by default. A Direction sub-menu toggles each end, and a Speed sub-menu sets how subtle it is.
- **Reverse Path Direction**.
- **Relative Start Point**, so the path starts from the object's current position.
- **Orient Shape to Path**, for non-straight paths.
- A Name field.

Since 3.10 (Nov 2017) start and end points can be edited to exact pixel positions and snapped to each other or to other objects.

Each path auto-creates a **Move** trigger that defaults to "when the timeline of the object starts". Moving a synced cue point moves the path. Deleting the cue point leaves the path at that time ([Syncing Motion Paths](https://www.articulatesupport.com/article/Storyline-360-Syncing-Motion-Path-Animations)).

Paths feed the **Object intersects** and **Object intersection ends** events, which also fire on drag ([Intersect](https://access.articulate.com/support/article/How-to-Trigger-Actions-When-Objects-Intersect-in-Articulate-Storyline-360)). These open questions are **U**:

- whether intersection is tested on bounding boxes or on shape geometry;
- the easing Direction and Speed values (likely None/In/Out/In & Out and Slow/Medium/Fast);
- the drawing gestures for Freeform, Scribble and Curve.

### Transitions and Morph

There are **17 transitions for slides and layers** ([All Features](https://www.articulate.com/360/storyline/all/)), but **Push and Uncover are slide-only** ([Adding Transitions](https://www.articulatesupport.com/article/Storyline-360-Adding-Transitions-to-Slides-and-Layers)). Each has Effect Options (direction) and a Duration in seconds.

**Apply to All** behaves differently by context:

- On a base layer it applies to every slide's base layer, including masters.
- On a layer it applies to every layer of the current slide.

The gallery names are **S** (Subtle 12 / Exciting 5):

- Subtle: Fade, Push, Split, Random Bars, Circle, Diamond, Plus, In, Out, Uncover, Cover, Newsflash.
- Exciting: Dissolve, Checkerboard, Blinds, Clock, Zoom.

Newsflash and Checkerboard are confirmed by only one source. The default duration and the per-transition options are **U**.

**Morph** (3.98, Mar 18, 2025) is applied to the *second* of two slides that share at least one object. Objects are matched by **object ID**, shown in parentheses in the right-click menu. It supports shapes, basic text, slide backgrounds, buttons, icons and images. Other animations start after the morph completes, and only Duration is configurable ([Morph](https://www.articulatesupport.com/article/Storyline-360-Morph-Transition)). Treat Morph as slide-only until layers are tested.

**Zoom Regions** (Insert > Zoom Region) are rectangles at the slide's aspect ratio:

- The editor shows them as a dashed green outline, which isn't published.
- They are always the topmost timeline item.
- Consecutive regions pan from one to the next.
- "Zoom Transition Speed" defaults to **medium** and has an instantaneous option.
- They work on the **base layer only** ([Zoom Regions](https://www.articulatesupport.com/article/Storyline-360-Adding-Zoom-Regions)).

## 4. Objects: text, shapes and the interactive control set

Text uses the **Modern Text** engine, which has three mutually exclusive autofit modes:

| Mode | Behaviour | Suggested CSS |
|---|---|---|
| Expand width | No wrap, the box widens | `white-space: nowrap` |
| Expand height | Wraps at a fixed width, the box grows taller | wrap with auto height |
| Fixed size | Box dimensions are locked | `overflow` setting |

A Fixed size box can overflow or **"Add scroll bars"**. An autofit indicator at the bottom right cycles through the modes. Autofit was introduced in 3.52 (May 2021), and overflow and scroll bars were added in 3.55. Once enabled in a project it can't be turned off. It replaced the legacy modes Do not autofit / Shrink text on overflow / Resize shape to fit text. Text boxes that show variable text don't resize in output ([Text Autofit](https://www.articulatesupport.com/article/Storyline-360-Text-Autofit-Improvements)).

**Text styles** ([Text Styles](https://www.articulatesupport.com/article/Storyline-360-Using-Text-Styles)):

- Built-ins: Normal Text, Heading 1–4, and Hyperlink (with normal/hover/active/visited colour and decoration).
- Custom styles have a **"Publish as"** setting: `<p>`, `<h1>`–`<h4>` or `<blockquote>`. This maps directly to semantic HTML.
- Commands: Update style from selection, Modify, Reset.

The fonts are SVG-rendered by default, and learners can switch to accessible HTML text (see §10).

| Feature | Exact options / defaults / behaviour | Status | Added |
|---|---|---|---|
| Variable references on stage | Show default value; right-click to swap the variable | V-rn | 3.61 / 3.67 |
| Justified text; lists animate by paragraph | — | V-rn | 3.60 |
| RTL text, OTF and CJK fonts | Including hyperlinks and variable references | V-rn | — |
| SVG insert / Replace Picture | — | V-rn | 3.57 / 3.60 |
| Exact corner radius | Handle hides on small shapes (3.101) | V-rn | 3.100 |
| Merge Shapes | Union, Combine, Fragment, Intersect, Subtract | V-rn | 3.100 |
| Crop | Images, rotated images, illustrated characters | V-rn | 3.87 / 3.103 |
| Zoom Picture | Learner clicks to enlarge | V-rn | — |
| Icons | Library; info/exit/chevron/X logo added; exposed as one a11y object (3.98) | V-rn | 3.66–3.99 |
| Animated GIF | — | V-rn | 3.76 |
| LaTeX equations | Recolour, alt text | V-rn | 3.97 |
| Tables | Classic + Modern Text; accessible table text | V-rn | 3.89 / 3.91 |
| Alt text box | Character count, 150-char tip (warning fires at 151+ since Sep 29, 2026) | V-rn | 3.90 |
| Format Shape full field list, Align/Distribute menu, Size & Position fields, font embedding | Believed PowerPoint-equivalent | U | — |

**Interactive controls.** This is where the clone's widget library is defined.

| Object | Exact options / defaults / behaviour | Status | Source / added |
|---|---|---|---|
| Button | Style gallery + icons; Set as Default Button; built-in states Normal, Hover, Down, Visited, Disabled plus custom; Tab/Enter/Space; ≥24×24 px guidance | V | [Buttons](https://www.articulatesupport.com/article/Storyline-360-Working-with-Buttons) |
| Button set | Only one member selected at a time; many sets per slide | V | same |
| Check box / radio button | Separate Insert items; Selected state; radios grouped; arrows move within a radio group, Space toggles a check box | S/U | Articles unreadable |
| Slider | Horizontal (rotate 90° for vertical). Auto-created **number variable**. Update **while dragging (default)** / after release. **Start 0, End 10, Initial 0, Step 1**, range −9999..9999, 2 decimals. Tab to thumb, arrows move it | V | [Sliders](https://www.articulatesupport.com/article/Storyline-360-Working-with-Sliders) |
| Dial | Gallery or **Convert to Dial** (pictures/shapes/text). **Rotation 180°** (0.01–9999°, >360 = multi-turn). Show Arc (editor only). **Start 0 (green flag), End 12 (red), Initial 6 (yellow diamond), Step 1** (min 0.01). Movable rotation point. Keyboard behaviour undocumented | V | [Dials](https://www.articulatesupport.com/article/Storyline-360-Working-with-Dials) |
| Hotspot | Semi-transparent in the editor, invisible in output. "Show Hand Cursor on Hover" (on). Stacking blocks covered hotspots. Keyboard accessible since 3.36 (Jan 2020). Shape list U | V | [Hotspots](https://www.articulatesupport.com/article/Storyline-360-Working-with-Hotspots) |
| Marker | Icon (default colour Text/Background Light 1), marker colour Custom 1, resizable (≥44×44 recommended; size control May 28, 2024). Label: title, description, one picture or video (file/website/webcam), audio (file/mic/TTS/AI). "Audio Only". **Pulse by default**. Hover shows the title, click shows the full label. "Show All on Hover". Set as Default Marker. Keyboard accessible since 3.41 | V | [Markers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Markers) |
| Scrolling panel | **Vertical only** (wider content is clipped). Holds text, shapes, pictures, characters, videos, web objects. No nesting, no placeholders. Transparent by default | V | [Scrolling Panels](https://www.articulatesupport.com/article/Storyline-360-Working-with-Scrolling-Panels) |
| Text / Numeric Entry | Auto-created variable + trigger (deleted together). Instruction text. Separate formatting for instruction and input. Numeric allows decimals and a hyphen. Wrap checkbox (3.81). **Character limit** (3.99, Apr 29, 2025). Converts to freeform text entry | V | [Data-Entry](https://www.articulatesupport.com/article/Storyline-360-Working-with-Data-Entry-Fields) |
| Web object | URL, or a local folder with index.htm(l). Test Link. **Load automatically** (off = click-to-load placeholder). Display in slide (**Scale with slide**, uncheck for crisp text, Jul 2023) or New window (size presets/custom; Browser Controls Default/None). Not previewable | V | [Web Objects](https://www.articulatesupport.com/article/Storyline-360-Adding-Web-Objects) |
| 360° image | Free navigation vs **Guided tour**. Initial view (lat/long, Free only). Progress indicator (always on in Guided, "1 of 5 visited"). Hotspots (rectangle or polygon), markers, tooltips ≤35 chars, hints ≤250, label buttons ≤35. Light/dark theme. Reveal Hotspots / Pulse If Unvisited. Custom xAPI. Beta 3.54 (Jul 2021), GA Oct 26, 2021 | V | [360 Hotspots](https://www.articulatesupport.com/article/Storyline-360-Adding-Hotspots-to-360-Images); [360 Navigation](https://www.articulatesupport.com/article/Storyline-360-Controlling-Navigation-in-360-Images) |
| Mouse cursor | Cursor gallery + .cur/.ani. Click Sound None/Single/Double. Show Click Effects. Straight Pointer Path (off = curved). Enter From. Reduce Speed Before Click. Timing from the timeline bar | V | [Mouse Cursors](https://www.articulatesupport.com/article/Storyline-360-Working-with-Mouse-Cursors) |
| Video object | Volume Low 50 / **Medium 100 (default)** / High 150 / Mute. Show in slide or new window. Play Automatically / When clicked / When triggered. Accessible controls dark/light or none. Compression Automatic/None. Poster frame, export frame | V | [Video Properties](https://www.articulatesupport.com/article/Storyline-360-Adjusting-Video-Properties) |

## 5. Logic: triggers, events, conditions, variables and JavaScript

Every trigger has an **action**, a **when** (event plus the object it watches), optional **conditions**, and, since 3.70 (Nov 29, 2022), an optional **Else** action. Else is only available once at least one condition exists, and Storyline pre-fills it from the main action ([Working with Triggers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Triggers); [Conditional Trigger Enhancements](https://articulate.com/support/article/Storyline-360-Conditional-Trigger-Enhancements)).

Two documented ordering rules define the engine:

1. **Slide master triggers fire before slide and layer triggers.**
2. **Triggers on the same object and event fire top to bottom in panel order.**

Disabled triggers aren't published.

The Triggers panel groups triggers in a fixed section order: Slide (timeline) → Key-Press → Variable → Unassigned → Object → Player (Prev/Next/Submit, always last). Panel features:

- inline editing of underlined tokens;
- a wizard opened by double-clicking;
- a Disable toggle;
- copy/paste to selected objects, and Paste Conditions;
- duplicate or remove a condition on hover, and drag to reorder conditions;
- reorder triggers with Up/Down or drag;
- a "Group by event" checkbox, collapsible sections, and multi-select.

No trigger-comments feature was found. The new trigger workflow became the default in Oct 2020, and the classic workflow was retired in 3.48 (Jan 19, 2021) ([Latest Trigger Workflow](https://www.articulatesupport.com/article/storyline-360-new-trigger-workflow)).

### Actions

No official single list of actions exists. The category scaffold comes from a third-party wizard handout of unknown date (**S**) ([White Hat Experience](https://www.whitehatexperience.com/storyline)). The rows below combine it with the dated official additions.

| Category | Action (wizard wording where known) | Parameters | Status | Added |
|---|---|---|---|---|
| Common | Change state of | object (incl. player nav buttons) → state, or **Toggle** Hidden/Disabled | V | Toggle 3.66 (Jul 2022) |
| Common | Show layer / Hide layer | layer ("this layer" target U) | S | — |
| Common | Jump to slide / Jump to scene | slide (next/previous U) | S | — |
| Common | Jump to time / cue point | Time: timecode, cue point, ±N s, start or end of timeline. Layer: current (default) or any *visible* layer. Optional force Play/Pause | V ([Jump to Time](https://www.articulatesupport.com/article/Storyline-360-Jump-to-Time-Trigger)) | 3.38 (Mar 24, 2020) |
| Common | Lightbox slide / Close lightbox | slide | S | — |
| Common | Move | object along a named motion path | V | — |
| Media | Play / Pause / Stop media | media object | S | — |
| Media | Play / pause / stop background audio | playlist (exact wording U) | V | 3.81 (Nov 7, 2023) |
| Project | Restart course / Exit course | — (behaviour outside an LMS U) | S | — |
| Project | Complete course | status (options U) | V | 3.13 (Feb 2018) |
| More | Adjust variable | Number: **= Set**, Add, Subtract, Multiply, Divide (one op per trigger); Value can be **Random number** from min to max (inclusive, whole numbers, 0–2,147,483,647). T/F: Set True/False or **Toggle** | V (random) / S (ops) | range widened Jan 2018 |
| More | Pause timeline / Resume timeline | this slide/layer or named (U) | S | — |
| More | Open URL/file (formerly "Jump to URL/file") | window options U | S | — |
| More | Send email to | address | S | — |
| More | Execute JavaScript | ≤**32,767** chars, no `<script>` tags | V | — |
| More | Send xAPI statement | Verb (16 built-in), Object, Result, JSON editor | V | 3.58 (Nov 30, 2021) |
| More | Set focus | any element. Interactive elements show a focus ring, others get silent focus. Not web objects | V ([Set Focus](https://www.articulatesupport.com/article/Storyline-360-Set-Focus-Trigger)) | 3.98 (Mar 18, 2025) |
| More | Print slide | current slide (wording U) | V | 3.67 (Aug 23, 2022) |
| More | Emphasis animation action | auto-created, wording U | V (exists) | 3.84 |
| Quiz | Submit interaction / Submit results / Review results / Reset results / Print results | result slide; Reset has an incorrect-only mode (U) | S | — |

### Events

The event list is from the same **S** handout. "Animation completes", intersects and key-press are confirmed by official pages.

| Group | Events |
|---|---|
| Timeline | Timeline starts; Timeline ends; Timeline reaches (seconds, min:sec since 3.74, or cue point) |
| Mouse | User clicks; double clicks; right clicks; clicks outside; Mouse hovers over ("Restore on mouse leave" checkbox U) |
| Drag-drop | Object dragged over; Object dropped on |
| Control | Slider moves; Dial turns; Variable changes; Media completes; User presses a key (needs focus inside the slide, V); Object loses focus |
| Object | State changes; Animation completes (V); Object intersects (V); Object intersection ends (V); Object enters slide; Object leaves slide |

Three behaviours are known from secondary sources. "Variable changes" fires only for changes made on the current slide, not retroactively ([Articulate Trainer](https://www.thearticulatetrainer.com/how-do-i-use-when-variable-changes/)). Media completes ignores embedded web video. Triggers on 360° markers and hotspots fire only on click. Swipe events are **U**.

### Conditions

Conditions can test a **Variable**, an **Object** (its state), or the **Window**, joined with AND, OR or a mix ([Working with Triggers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Triggers)). A **Between** operator exists for numbers and is inclusive at both ends ([Between operator](https://www.articulatesupport.com/article/Storyline-Between-Operator-for-Trigger-Conditions-Includes-Your-Starting-and-Ending-Values)). Text conditions offer "= (ignore case)" (**S**).

The rest of the operator list is **U**. The best reconstruction is:

- Numbers: = ≠ < > ≤ ≥ Between, Not between.
- Text: equal / not equal / contains / does not contain, each with an ignore-case variant.
- True/False: equal to True or False.

The `.story` XML confirms only `eq|noteq|gt|gte|lt|lte` plus `andOr` ([elabora-core](https://github.com/aureliendossantos/elabora-core/blob/HEAD/packages/core/src/import/storyline-source.ts)).

Also unknown: how mixed AND/OR are prioritised (assume left-to-right in the order listed), what Window conditions can test, and whether a navigation action mid-list stops the triggers after it. Widely known practice says "put Jump last", which suggests it does.

### Variables

There are three variable types:

- **True/False**, default False since Jan 2019.
- **Number**, with a static value or a **Random** default re-drawn at each launch.
- **Text**, up to 32,767 characters.

A variable's type can't change after creation. Names are letters and numbers only. Renaming updates references.

The Variables window has Project and Built-In tabs, search, a **Use Count** column with hyperlinked usages, copy/paste, multi-select, and "Delete unused variables". That command also deletes variables used only in JavaScript, because Use Count doesn't track JavaScript.

References can sit in text boxes, captions, shapes, buttons and table cells. Text variable values accept `<b>`, `<i>`, `<br>` and `<font color>`. Displayed numbers round to 2 decimals with trailing zeros dropped (**S**) ([Working with Variables](https://www.articulatesupport.com/article/Storyline-360-Working-with-Variables)). All user variables appear to be project-global.

Auto-created variables:

| Source | Variables created |
|---|---|
| Result slide | 4 Number |
| Combined result slide | Those 4, plus T/F |
| Slider, dial, numeric entry | 1 Number |
| Text entry | 1 Text |

**Built-in variables** (page last updated Mar 4, 2026, all V) ([Built-In Variables](https://www.articulatesupport.com/article/Storyline-360-Built-In-Variables)):

| Group | Variables |
|---|---|
| Accessibility | `Player.AccessibleText`, `Player.DisplayCaptions`, `Player.ZoomToFit` (T/F, default False) |
| Quiz | `Question.Correct` (3.64; always false for survey questions); `<Result>.PassPercent`, `.PassPoints`, `.ScorePercent`, `.ScorePoints`; combined `<Result>.CombinedFailed`, `.CombinedPassed`, `.CombinedTotal`, `.Passed` |
| Menu order | `Menu.SlideNumber`, `.SlideTitle`, `.SlideReference`, `.SlidesViewed`, `.TotalSlides`, `.Progress`, `.SectionNumber`, `.SectionsViewed`, `.TotalSections`; `MenuSection.SlideNumber`, `.SlidesViewed`, `.TotalSlides`, `.Progress` |
| Project order | `Project.SlideNumber`, `.SlideTitle`, `.SlideReference`, `.SlidesViewed`, `.TotalSlides`, `.Progress`, `.SceneNumber`, `.ScenesViewed`, `.TotalScenes`; `Scene.SlideNumber`, `.SlidesViewed`, `.TotalSlides`, `.Progress` |
| xAPI | `Project.ActivityId` (IRI), `Slide.Id` (immutable) |
| Elapsed time | `Project.ElapsedTime`, `Scene.ElapsedTime`, `Slide.ElapsedTime`: ms, cumulative, keep counting in background tabs (3.58) ([Elapsed Time](https://www.articulatesupport.com/article/Storyline-360-Elapsed-Time-Variables)) |
| Audio | `Player.BackgroundAudioVolume` (%; Nov 28, 2023) |
| Localization | `Player.LanguageCode`, `Player.LanguageIsRightToLeft` |

Some variables a clone might expect don't exist. `Player.Volume`, `Player.PlaybackSpeed` and `Slide.Title` are not in the official list and should not be added as built-ins. Result variables take the name of the result slide, which can be named uniquely since 3.67.

### JavaScript

The classic bridge is `GetPlayer().GetVar(name)` / `.SetVar(name, value)` ([JS Best Practices](https://www.articulatesupport.com/article/Articulate-Storyline-360-JavaScript-Best-Practices-and-Examples)). Its documented rules:

- Functions are scoped to the trigger that defines them.
- Code can't include `<script>` tags.
- Each trigger holds at most 32,767 characters.
- jQuery was removed from the runtime in Jan 2020.
- Local get/set triggers preview in the Modern player (3.84), and a built-in console arrived in 3.85.

The **Advanced JavaScript API** (3.98, Mar 18, 2025) adds the following, all V ([Advanced JS API](https://www.articulatesupport.com/article/Storyline-360-Advanced-JavaScript-API)):

| Surface | Members |
|---|---|
| `object('ID')` properties | `x`, `y` (px), `scale`/`scaleX`/`scaleY` (%), `rotation` (deg), `opacity` (0–100), `depth`, `width`/`height` (read-only), `state` (by name), `style` (CSS) |
| Object methods | `.animate(keyframes, {duration, easing, fill})` (Web Animations; doesn't change the properties above); `pointerdown`, `click`, `pointerup` (= click), `pointerover`, `pointerout`; one handler per event per object, last assignment wins |
| Globals | `getVar`, `setVar`, `pointerX()`, `pointerY()`, `hidePointer()`, `showPointer()`, `slideWidth()`, `slideHeight()`, `update(cb)` (~60 fps), `addToTimeline(animation)` (makes it seekable with the slide), `keydown`, `keyup`, `getKeyDown()` |
| Limits | No audio |

Object IDs come from right-click "copy object ID" or the editor's Object reference drop-down. Built-in states are reported to need internal names such as `_default_Selected` (**S**).

Several lifecycle questions are **U**. They decide whether third-party Storyline JS will run on the clone, so they block the JS port:

- whether `update()` loops and pointer handlers are torn down on slide exit;
- the x/y origin;
- what `depth` is relative to;
- how SetVar coerces types;
- whether SetVar fires "variable changes";
- where trigger code lands in published output (`user.js` is assumed).

## 6. Assessment: 26 question types, result slides, banks and quiz tracking

Storyline has **11 graded and 9 survey form-based types, plus 6 freeform types** ([Question Types](https://articulate.com/support/article/Storyline-Question-Types), via search summary, so **S**):

| Family | Types |
|---|---|
| Graded (11) | True/False, Multiple Choice, Multiple Response, Fill-in-the-Blank, Word Bank, Matching Drag-and-Drop, Matching Drop-down, Sequence Drag-and-Drop, Sequence Drop-down, Numeric, Hotspot |
| Survey (9) | Likert Scale, Pick One, Pick Many, Which Word, Short Answer, Essay, Ranking Drag-and-Drop, Ranking Drop-down, How Many |
| Freeform (6) | Drag and Drop, Pick One, Pick Many, Text Entry, Hotspot, Shortcut Key |

The search summary names only seven graded types (True/False, Multiple Choice, Fill-in-the-Blank, Matching, Sequence, Numeric, Hotspot). The full 11 are confirmed by the 360-era `.story` tag list: `multiChoiceIntr`, `trueFalseIntr`, `multiResponseIntr`, `fillInIntr`, `wordBankIntr`, `matchDragDropIntr`, `matchDropDownIntr`, `seqDragDropIntr`, `seqDropDownIntr`, `numericEntryIntr`, `hotSpotIntr`, and the survey and freeform tags ([elabora-core](https://github.com/aureliendossantos/elabora-core/blob/HEAD/packages/core/src/import/storyline-source.ts)). The drop-down tag names never appeared in a 294-file corpus ([storyline_MCP](https://github.com/efee7946-cmd/storyline_MCP/blob/HEAD/storyline-mcp/storyline_mcp/model.py)).

Questions are added from New Slide > Graded Question / Survey Question and edited in **Form View** or **Slide View**, which share one underlying question. Freeform converts ordinary slide objects into a question.

Dated behaviours (all V-rn, [GH#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)):

| Build | Change |
|---|---|
| 3.111 (Feb 17, 2026) | Built-in **accessible Likert** with screen-reader and keyboard support. A form-based Likert already existed (3.99 fix), so whether the old one was replaced is U |
| 3.67 | Sequence and ranking items show order numbers |
| 3.120 | Drop-down choices scroll when the list doesn't fit |
| 3.75 | Numeric-entry default values can be adjusted by triggers |
| 3.113 | Published choices use SVG check and radio graphics |
| 3.77 | Custom submit buttons work on hotspot questions |
| 3.90 | Drag items honour the Disabled state |
| Sep 2026 | Keyboard deselect in freeform Pick One / Pick Many |

**Freeform Drag & Drop Options** are verified ([Drag-and-Drop Questions](https://www.articulatesupport.com/article/Storyline-360-Drag-and-Drop-Questions)):

- A Drag Item → Drop Target mapping table. Decoy items have target None, and decoy targets have item None.
- "Return item to start point if dropped outside [any drop target | a correct drop target]".
- "Reveal drag items one at a time" in a custom order.
- "Snap dropped items to drop target" (tiled or stacked).
- "Allow only one item in each drop target" (a second item pushes the first out).
- "Delay item drop states until interaction is submitted".
- Shuffle, feedback, branching, score, attempts.

The snap-mode names (Snap to center, Tile, Stack random, Stack offset, Free) are **S**. Drag Over / Drop Correct / Drop Incorrect states work only on freeform drag-and-drop slides.

**Per-question settings** are thinly sourced. Confirmed:

- Graded questions have **Correct** and **Incorrect** feedback layers, a **Try Again** layer when attempts are above 1, and a **Review** layer for post-quiz review feedback (3.103 fix).
- Each question carries a point value, reported to LMSs as weighting since 3.71 (Dec 13, 2022).
- Feedback can carry TTS, SFX or media-library audio (3.94).
- Feedback layers follow the slide's revisit setting (3.114).
- Submitting with no answer shows an "answer required" message, and the invalid-answer message is a dialog with a heading (3.68).

The Form View ribbon values are all **U**:

- Score By Question (correct 10 / incorrect 0) or By Choice, with "Limit points to".
- Feedback By Question / By Choice / None.
- Attempts 1–10 or Unlimited, default 1.
- Shuffle Answers / None, with locked choices.
- Per-choice branching.

There is believed to be no per-question timer.

**Result slides** come as Graded, Survey, Blank or Combined. Defaults and behaviour (**S**) ([B Online Learning](https://bonlinelearning.com/using-result-slides-in-articulate-storyline/)):

- Questions in the current scene are selected by default.
- The **passing score defaults to 80%**.
- The timer is optional.
- Passing means ScorePercent ≥ PassPercent.
- Success and Failure layers and their triggers are auto-created.

Dated items (all V-rn):

| Build | Change |
|---|---|
| 3.57 | Combined "must pass each quiz" scoring |
| 3.65 | New result designs; theme colours for correct/incorrect icons and review banners |
| 3.67 | Unique result-slide names; prebuilt must-pass combined template |
| 3.112 (Mar 3, 2026) | **Round scores to whole numbers** |

Retry-incorrect-only exists natively (3.80 fix). Banks support multiple banks, random draws and **locked questions** (3.57 fix), and a draw shows in the menu as one "Draw from Question Bank N" entry.

Release fixes imply these runtime contracts, all of which the clone must match:

- The quiz timer keeps running in background tabs (3.57).
- The timer survives resume (3.60).
- The timer ends the quiz when time runs out (3.101).
- Print Results prompts for the learner's name (3.79) and writes a `report.html` with every response (3.75).
- Review mode survives resume (3.94) and disables hover (3.86).
- Restart course resets question slides (3.94).

**Quiz tracking types** settle a conflict between the notes. One source described a "Quiz type: Final / Pre / Knowledge Check" drop-down as suspect. The official tracking article confirms it, in the Reporting and Tracking dialog rather than on the result slide ([More Quizzing and Tracking Options](https://www.articulatesupport.com/article/Storyline-360-More-Quizzing-and-Tracking-Options), updated Mar 3, 2026):

| Quiz type | Behaviour |
|---|---|
| **Final Assessment** (default) | Standard submit-results trigger |
| **Pre-Check** | Conditional trigger. Reported only if passed; question data is still sent |
| **Knowledge Check** | No trigger, not tracked |
| **Custom** | Multiple or conditional triggers |
| **Combined** | Child quizzes merged |

The quiz rows stay in **two-way sync** with their submit-results triggers. A lightning bolt enables or disables a quiz and a bin icon deletes it. The first quiz completed is the one sent. "Only score viewed questions" excludes unviewed questions, but visited-and-skipped questions still count against the score.

AI quiz generation works from selected slides (into new slides or a bank, with objectives and difficulty). It expanded its question types in 3.127 (Sep 29, 2026), which also grounds answers in the source and links a summary back to the source slides. Insert-at-position arrived Oct 28, 2026 ([AI VH](https://www.articulatesupport.com/article/AI-Assistant-Version-History)). No native pretest or skip-ahead feature exists.

## 7. Media: audio, TTS, video, captions and screen recording

### Audio

Audio imports AAC, AIF, AIFF, M4A, MP3, OGG, WAV and WMA. **Record Mic** offers a Narration Script button that shows the slide notes ([Adding Audio](https://www.articulatesupport.com/article/Storyline-360-Adding-Audio)).

The **audio editor** is destructive ([Editing Audio](https://www.articulatesupport.com/article/Storyline-360-Editing-Audio)):

- Record at the playhead or over a selection, and Import at the playhead or over a selection.
- Cut, Copy, Paste, Delete, Crop.
- **Silence**: insert N seconds, or replace the selection.
- Volume for the whole clip or a range.
- Zoom Selection and Show All.
- Undo/Redo, Save & Close.
- Export as MP3, WAV, or both.

The editor has no fade and no noise reduction.

Audio Tools > Options ([Audio Tools](https://www.articulatesupport.com/article/Storyline-360-Using-the-Audio-Tools)):

- Volume Low 50% / **Medium 100% (default)** / High 150% / Mute.
- Replace Audio from file, library, mic or TTS.
- Compression None or Automatic (only MP3 can stay uncompressed).
- Captions Add / Edit / Import / Export / Delete.

**Background audio** works like this:

- It is a playlist (Insert > Audio > Background Audio > Create Playlist).
- Triggers play, pause or stop it per slide.
- Learners can toggle it.
- `Player.BackgroundAudioVolume` sets its volume.
- **Ducking when slide audio plays is on by default.**
- A stopped playlist stays stopped on later slides unless a trigger restarts it.

### Two TTS systems

Classic TTS was updated Apr 24, 2026 ([Converting Text to Speech](https://www.articulatesupport.com/article/Storyline-360-Converting-Text-to-Speech)):

- About 59 standard and 62 neural voice entries.
- **10,000 characters** per conversion, or 3,000 text + 3,000 SSML. Longer scripts split into back-to-back clips.
- Copy from Slide Notes, Generate Closed Captions, and editable afterwards with Update.

AI TTS uses ElevenLabs ([Create Content with AI](https://www.articulatesupport.com/article/Storyline-360-Create-Content-with-AI-Assistant)):

- **5,000 characters** per script, Advanced settings, 90+ languages.
- Voice library with Voices and Community tabs, favourites stored per computer.
- A project voice inventory with usage counts and replace-all (Apr 28, 2026) ([Replacing Deprecated Voices](https://www.articulatesupport.com/article/AI-Assistant-Replacing-Deprecated-Voices)).

The AI TTS changelog:

| Date | Change |
|---|---|
| Dec 2, 2025 | v3 model |
| Feb 3, 2026 | Speed control |
| Mar 3, 2026 | v3 becomes the default |
| Oct 15, 2026 | **v4** becomes the default; voiceovers from chat |
| Nov 10, 2026 | Curated "Articulate Voices" |
| **Jan 1, 2027** | 19 legacy voices retire, each with a named replacement |

**AI sound effects** take a prompt of up to 450 characters, a duration of **0.5–22 s** or automatic, a Prompt influence slider, and return **four variants** per run.

### Video

Video plays MP4 and WebM natively. WebM keeps alpha transparency as of the Dec 2, 2025 update ([WebM](https://www.articulatesupport.com/article/Storyline-360-WebM-Support)). Fourteen other formats are converted to MP4 on import: 3G2, 3GP, ASF, AVI, DV, M1V, M2V, M4V, MOV, MPE, MPEG, MPG, QT and WMV ([Adding Videos](https://www.articulatesupport.com/article/Storyline-360-Adding-Videos)).

File video is controlled by the timeline. **Website video** is an embed-code iframe that runs outside the timeline and gets no captions.

The video editor offers ([Editing Videos](https://www.articulatesupport.com/article/Storyline-360-Editing-Videos)):

- Trim, with readouts.
- Free crop.
- Volume %.
- Brightness and Contrast %.
- Logo overlay with Transparency %.
- Reset Video.

Other dated items: playback speed is a course-level player setting, picture-in-picture arrived in 3.65, and a setting to stop accidental click-to-pause arrived Feb 3, 2026.

### Captions

Captions import from **SRT, VTT, SBV and SUB** (UTF-8). A caption file with the same name as its media is paired automatically. Bold, italic, underline and voice tags are kept. A double line break shows two caption boxes at once ([Import Closed Captions](https://www.articulatesupport.com/article/Storyline-360-Import-Closed-Captions-for-Narration-and-Videos)).

Copied audio shares its captions with the original. Export works per media item or project-wide (File > Export > Closed Captions, VTT/SRT, as a ZIP or one combined file).

**AI captions** (May 27, 2025) ([AI Captions](https://www.articulatesupport.com/article/AI-Assistant-in-Storyline-360-AI-generated-Captions)):

- Generated in the background with Review/Retry pop-ups.
- Can be set to generate automatically on import.
- Can be bulk-generated from the Accessibility Checker.
- Carry an **Approve** step. Unapproved captions are flagged at publish.

Since Sep 15, 2026, TTS captions regenerate when the narration is edited.

### Screen recorder

The recorder captures an area up to **2046×2046 px** for up to **2 hours**, with mic, system audio, configurable shortcuts and a screenshot key. Firefox is recommended for recording web apps, because the recorder reads accessibility information to name the controls clicked ([Recording Your Screen](https://www.articulatesupport.com/article/Storyline-360-Recording-Your-Screen)).

One stored recording can be inserted many times, into a New Scene (the default) or an existing scene ([Inserting Screen Recordings](https://www.articulatesupport.com/article/Storyline-360-Inserting-Screen-Recordings)):

| Mode | Options | Audio |
|---|---|---|
| Video on a single slide | Show mouse cursor | Kept |
| View | Caption language, Add text captions, Show mouse cursor, Indicate clicks with highlight | Dropped |
| Try (practice) | Show correct feedback, hand cursor on hotspots, hint captions Always / When hovered | Dropped |
| Test (graded) | Correct/incorrect feedback, auto result slide, **Limit attempts to** (default unlimited), try-again feedback | Dropped |

Step slides contain generated captions, hotspots, data-entry fields, mouse paths and feedback layers. **Action Fine Tuning** sets each step's start and end frame, with Previous/Next Frame stepping and Reset Original Timing ([Editing Screen Recordings](https://www.articulatesupport.com/article/Storyline-360-Editing-Screen-Recordings)).

The browser equivalent is `getDisplayMedia()` for the video plus a DOM action log keyed on accessible names. That is the same architecture as the user's navcap tool, which makes this mode cheaper to clone than it looks.

## 8. AI Assistant: from generators to a project-editing agent

AI Assistant launched in 3.92 (Sep 17, 2024) with text, quizzes, summaries, images, TTS and SFX ([GH#27](https://github.com/elearningplugins/storyline-on-mac/issues/27)). AI Chat launched Dec 2, 2025. By late 2026, Chat works as a tool-calling agent over the project model.

Chat capabilities in the order they shipped ([AI VH](https://www.articulatesupport.com/article/AI-Assistant-Version-History)):

| Date | Capability |
|---|---|
| Dec 2, 2025 | Audio, images, JS entrance animations |
| Dec 16, 2025 | Built-in entrance/emphasis/exit animations |
| Jan 21, 2026 | Layer-object JS animations; theme colours from an image or prompt |
| Feb 3, 2026 | Motion paths and by-paragraph text; one-click conversation reset |
| Feb 17, 2026 | JS interactions; **sync objects and animations to audio** |
| Apr 14, 2026 | Image generation in chat; apply question settings across slides |
| Apr 28, 2026 | Refine images |
| May 12, 2026 | Combine two images |
| Jun 9, 2026 | Variables and layers; guidance links when chat can't do a task; edit JS triggers |
| Jun 23, 2026 | Shapes |
| Jul 8, 2026 | "Use experimental features" toggle |
| Jul 21, 2026 | Navigate, add, rename, reorder and delete scenes and slides |
| Aug 18, 2026 | Triggers; slide properties; open slides in tabs |
| Oct 15, 2026 | Layouts and masters; voiceovers and SFX; AI Avatars from placeholders |
| Oct 28, 2026 | Transparent image background; insert questions at a position |
| Nov 10, 2026 | Apply feedback masters; answer questions about translations and open Translate Course |

The standalone generators:

- **Write/Edit Inline**: tone and audience prompts, a sparkle-icon toolbar, generation history.
- **Images**: Style drop-down, aspect 16:9 / 1:1 / 9:16, "Add all to media library", "Edit with AI".
- **Alt text**: Apr 29, 2025; bulk from the checker Dec 16, 2025; automatic on import Mar 17, 2026.
- **Captions**.
- **Summaries**.

Several AI outputs carry an approve/needs-review state (captions, alt text), so the clone should store **AI provenance and review status per asset**. No persistent custom-instructions or brand-voice setting exists, and no document-to-course generation exists in Storyline (Rise has it).

For CourseForge, which is MCP-first, the natural parity move is to expose the clone's project model as MCP tools. CourseForge's existing tool surface already follows that pattern. Storyline's agent then becomes one consumer among many, not a closed feature.

## 9. Player: Modern first, Classic as a legacy mode

New projects default to the **Modern** player, which scales to fill the browser. Classic is legacy. Several features exist only in Modern ([The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player)):

- separate play/pause;
- a conditional seekbar;
- speed 0.25×–2×;
- full-screen;
- a cover photo;
- a sidebar that starts collapsed;
- a background-audio toggle;
- a two-colour focus ring;
- independent caption font size.

Player Properties has these tabs: Features, Menu, Resources, Glossary, Colors & Effects, Text Labels, Other. "Current Player > Save" stores the setup as reusable XML.

| Area | Exact options / defaults / behaviour | Status |
|---|---|---|
| Menus & Controls | Master switch. Off = chromeless, leaving only the cover photo | V |
| Built-in tabs | Menu, Glossary, Notes, Resources. Show/hide, Sidebar or Topbar, reorder, rename via labels, can't be deleted. Search requires Menu | V |
| Custom tabs | Topbar only. Name + trigger action (e.g. lightbox, exit) | V |
| Sidebar | **Left (default)** / Right. "Starts collapsed" (Modern). Shown only if a sidebar tab or the logo is on | V |
| Title | Defaults to the file name, ≤80 chars | V |
| Logo | Modern max height 170 px, alt text, hidden on phones | V |
| Cover photo | Modern only. Alt text, "Fill player frame" | V |
| Controls | Volume (desktop), Search, Captions (CC shown only where captions exist), Seekbar ("Allow user to drag", "read-only", "Allow drag after completion"), Play/Pause, Speed, Accessibility controls (on for new projects since Feb 2021), Full-screen | V |
| Nav buttons | Prev/Next on content slides, Submit on questions. Modern shows text on desktop and icons on tablet and phone | V |
| Menu | Auto-built from titles. Rename without retitling. New heading, indent/outdent levels, Delete heading, Insert from project, Reset from story. Options: Wrap titles, Tooltip on hover, Auto-number, Auto-collapse. **Navigation Restrictions Free / Restricted / Locked**, plus Restrict or Lock Next/Previous. Triggers can override ([Customizing the Menu](https://www.articulatesupport.com/article/Storyline-360-Customizing-the-Menu)) | V |
| Resources | Files and/or URLs. Language-specific since 3.117 (May 12, 2026) | V |
| Glossary | Exists. Authoring fields not fetched | U |
| Colors | Modern **Light / Dark** themes (WCAG AA) or custom background + accent. Accent marks the current menu item, tab indicator, seekbar, volume and CC underline. Custom page background | V |
| Text Labels | Custom Text column, **84 languages** (9 added Sep 23, 2025), XML save/load, `sl360-text-labels.xlsx`. Keep `%count%`/`%total%` tokens. Label language sets `lang` in story.html ([Text Labels](https://www.articulatesupport.com/article/Storyline-360-Customizing-the-Text-Labels)) | V |
| Size | Modern: **Scale player to fill browser (default)** / Lock player size / Lock player size to fit browser (Apr 29, 2025) | V |
| Chrome dimensions | Frame +20 px w/h; title +23 h; topbar +24 h; bottom controls +51 h; sidebar +240 w; max +260 w / +118 h ([Browser Settings](https://www.articulatesupport.com/article/Storyline-360-Changing-the-Browser-Settings-and-Player-Size)) | V |
| Launch | New window (launcher.html), no browser controls, resizable, size = slide or full screen. Mobile always fills the screen | V |
| Resume | **Prompt to resume** / Always / Never. Always restarts in Review 360 and Rise embeds ([Resume](https://www.articulatesupport.com/article/Storyline-360-Changing-the-Resume-Behavior)) | V |
| Text direction | "Text is read from" LTR/RTL | S |
| Mobile | Responsive ☰ player, three-dot topbar overflow, ring seekbar on landscape phones, orientation lock per Tablets/Phones (ignored in Review 360 and Rise blocks). Breakpoints undocumented | V / U |
| Browsers | Latest Edge, Chrome, Firefox (Win); Safari, Chrome, Firefox (Mac); iOS Safari and Chrome; Android 6+ Chrome ([System Requirements](https://www.articulatesupport.com/article/System-Requirements-for-Articulate-Storyline-360), Oct 23, 2026) | V |

## 10. Accessibility: the parity floor and where it's cracked

The learner gear menu offers ([Adjustable Accessibility Settings](https://www.articulatesupport.com/article/Storyline-360-Adjustable-Accessibility-Settings)):

- **Zoom to fit**: Modern, desktop only, off by default.
- **Accessible text**: off by default. Switches SVG text to HTML text, and requires Modern Text.
- **Keyboard shortcuts**: on by default.
- **Background audio**: on by default.

Authors can default the first two on with the `Player.*` variables.

Eleven player shortcuts work wherever focus is, and Shift+? opens the list ([Accessible Player Controls](https://www.articulatesupport.com/article/Storyline-360-Accessible-Player-Controls)):

| Action | Shortcut |
|---|---|
| Zoom to fit | Ctrl+Alt+Z |
| Accessible text | Ctrl+Alt+T |
| Mute/unmute | Ctrl+Alt+M |
| Captions | Ctrl+Alt+C |
| Replay slide | Ctrl+Alt+R |
| Play/pause | Ctrl+Alt+P |
| Previous slide | Ctrl+Alt+, |
| Next slide | Ctrl+Alt+. |
| Submit | Ctrl+Alt+S |
| Full-screen | Ctrl+Alt+F |
| Background audio | Ctrl+Alt+A |

The authoring side has:

- a **Focus Order** window (renamed from Tab Order in Sep 2020);
- the timeline accessibility toggle (3.115);
- Dialog layers with ARIA label and description;
- **Set focus** triggers;
- the **Accessibility Checker** (3.100, May 27, 2025).

The checker scans automatically. It has Summary and All Issues views and three fix types: "Fix it for me", "Fix with AI" and Manual. It covers up to 15 WCAG criteria and 24 issues, and it warns at publish ([Accessibility Checker](https://www.articulatesupport.com/article/Storyline-360-Improving-Experiences-With-the-Accessibility-Checker)).

The **ACR** (Sep 24, 2026, build 3.126.38052.0, VPAT 2.5 INT) lists these as not fully supported ([ACR](https://www.articulate.com/about/accessibility/storyline-360-accessibility-conformance-report-vpat/)):

| WCAG criterion | Rating | Reason |
|---|---|---|
| 2.1.1 Keyboard | Partially Supports | Drag-and-drop |
| 1.4.13 Content on Hover or Focus | Partially Supports | Some hover states can't be dismissed |
| 2.5.7 Dragging Movements | Does Not Support | — |
| 1.3.5 Identify Input Purpose | Does Not Support | — |
| 3.1.2 Language of Parts | Does Not Support | — |
| 2.1.3 (AAA) | Partially Supports | — |

Learners also can't restyle captions. 1.4.10 Reflow is marked "Supports" even though the remarks say slides don't reflow.

The Maturity Plan (Nov 13, 2026) lists 30 planned gaps ([Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)), including:

- no author-controlled **player** tab order;
- no custom focus styles;
- closing a layer returns focus to the top of the base layer;
- no live announcement when a layer opens;
- hidden layers are read by screen readers;
- slider values have no meaningful labels;
- GIFs can't be paused;
- hyperlink states rely on colour alone;
- no transcript button (the same page also lists a Sep 2025 transcript button as resolved, which conflicts);
- 360° marker colours are fixed;
- objects whose only triggers are hover, right-click or click-outside are skipped in focus order.

Neither document mentions `prefers-reduced-motion`. Articulate's own guidance is to build a learner toggle with a T/F variable ([Adding Animations](https://www.articulatesupport.com/article/Storyline-360-Adding-Animations)).

## 11. Localization: one file, many languages

**Manual translation** works through File > Localization > XLIFF/Word Translation ([Manually Translating Courses](https://www.articulatesupport.com/article/Storyline-360-Translating-Courses), Oct 9, 2026):

- **XLIFF 1.2 or 2.0** (recommended for lists and paragraph spacing), or Word with optional thumbnails or a single table.
- Captions, trigger conditions, player labels and variable names are excluded.
- The workflow uses one copy of the project per language.

**Articulate Localization** (Apr 8, 2025) ([Localization FAQs](https://www.articulatesupport.com/article/Articulate-360-FAQs-Articulate-Localization), Nov 16, 2026):

- Translates into 80+ languages with DeepL, falling back to AWS or Google.
- Formality Formal / Informal / **Automatic (default)**.
- Up to 15 glossaries per subscription.
- Translates text, custom alt text, captions and TTS. It doesn't translate text inside media or attached resources.
- Stores **every language in one .story**, sharing everything except text.
- Costs **2 credits per source character per language**.
- Once a project is translated, XLIFF/Word round-trips are no longer possible.

Dated additions ([VH 2026](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)):

| Date | Change |
|---|---|
| Jul 22, 2025 | Per-language audio without triggers |
| Aug 19, 2025 | Multiple glossaries |
| Dec 2, 2025 | TTS translation (beta) |
| Mar 10, 2026 | Per-language object timings (beta) |
| May 12, 2026 | Per-language resources; one-click fixes for text overflow |
| Jun 9, 2026 | Per-language video |

Publishing a localized project offers ([Publish Multi-Language](https://www.articulatesupport.com/article/Articulate-Localization-Publish-Multi-Language-Storyline-Projects)):

- **one package with a language picker at launch**, or **one package per language**;
- the learner's language reported to the LMS as `cmi.learner_preference.language` (SCORM 2004/AICC), `cmi.student_preference.language` (SCORM 1.2), or `context.language` (xAPI/cmi5).

Trigger conditions can test the language.

The "no multiple languages in one course" gap in the Maturity Plan reads best as language-of-parts and simultaneous caption tracks, not language versions.

CourseForge already has translation units, XLIFF and RTL (Phase 5 step 6). The clone should reuse that string-table model keyed by object ID and add per-language media and timing overrides.

## 12. Publishing, LMS tracking and xAPI wire format

The Publish window has tabs for **Web, Review 360, Reach 360, LMS, Video and Word** (CD only in older builds). Settings shared across tabs:

- Title (defaults to the file name).
- Description.
- Folder.
- Player.
- **Quality**: video Adaptive/Static, audio bitrate, Optimize audio volume, JPG quality. "Reset to standard optimization" sets adaptive video, **56 kbps** audio and **100%** JPG.
- Publish scope: entire project, a scene, or a slide.

Output is **HTML5 only** ([Review 360 publish](https://www.articulatesupport.com/article/Storyline-360-Publishing-a-Course-to-Review-360); [Rustici guide](https://rusticisoftware.com/resources/how-to-create-a-scorm-package-with-articulate-storyline/)).

The success dialog offers View Project, Email, FTP, Zip and Open. LMS standards are SCORM 1.2, SCORM 2004 (2nd/3rd/4th edition), AICC, xAPI and cmi5. Video publishing sizes (Story Size / 1080p / 720p / **540p default**) are **S**.

**Reporting and Tracking** has two tabs.

The Reporting tab:

- LMS Course Information: Title and an **Identifier** (don't change it on republish, don't start it with a number).
- Lesson Title and Identifier.
- "Report status to LMS as" (SCORM/AICC only). Completed/Incomplete, Passed/Failed and Completed/Failed are seen in sources. Passed/Incomplete is **U**.
- An xAPI Launch URL.

The Tracking tab (Sep 2020, 3.44) allows **one, two or three criteria** ([More Quizzing and Tracking](https://www.articulatesupport.com/article/Storyline-360-More-Quizzing-and-Tracking-Options)):

- Slides viewed, as a % or a count, over a choice of slide sets.
- Quiz completion, using the quiz-type list in §6.
- Completion triggers.

**The first criterion met is reported, and only it.** Under SCORM 2004, completion shows in LMS reports only after the learner exits ([When a Course Communicates Completion](https://www.articulatesupport.com/article/Storyline-360-Here-s-When-a-Course-Communicates-Completion-to-an-LMS)). Courses can report to an LMS, an LRS, or both (3.58).

The **xAPI wire format** is documented in detail ([Implementing xAPI](https://www.articulatesupport.com/de/article/Implementing-Tin-Can-API-to-Support-Articulate-Content)).

Launch:

- The query string carries `endpoint`, `auth`, `actor` and optionally `activity_id` and `registration`.
- **Custom launch parameters are echoed on every statement.**
- `index_lms.html` is the launch page.
- `tincan.xml` declares course, Module, Objective and `cmi.interaction` activities, with interaction types choice, fill-in, matching, sequencing, numeric and likert.

Verbs, by when they're sent:

| Verb | Sent on |
|---|---|
| attempted | Course start |
| experienced | Slide viewed |
| answered | Interaction |
| completed | Slides- or survey-based completion |
| passed / failed | Graded completion |
| exited | Leaving a slide (Storyline only) |

Response and result encoding:

- Multiple choice responses are joined with `[,]`.
- Matching pairs are `src[.]tgt`, joined with `[,]`.
- Sequencing responses are comma-separated.
- Likert results have no score.

Transport:

- Statements are POSTed in IE cross-origin style (`method=` in the query, headers and body as form params).
- Resume uses the State API.

**Custom xAPI statements** add 16 verbs (Abandoned through Waived), a JSON editor with a variable inserter, and "Invalid xAPI statement" errors with line numbers ([Custom xAPI](https://www.articulatesupport.com/article/Storyline-360-Custom-xAPI-Statements)).

This echo requirement is the same one CourseForge discovered the hard way in its LearnUpon xAPI fix of 2026-11-03, where it had to echo the launch's extra parameters on every LRS request. The clone can share that transport module outright.

What each question reports through SCORM/AICC:

- an ID that encodes scene, draw and slide;
- its type;
- the learner's response and the correct response;
- its weight;
- its text, in SCORM 2004 and xAPI only.

A SCORM 1.2 build has been seen reporting `cmi.interactions.0.type: Choice` (**S**). The full mapping from question type to cmi type is **U**. Test packages for closing this gap exist in [elearningplugins/xapi-examples](https://github.com/elearningplugins/xapi-examples).

**Suspend data** is compressed by Storyline and isn't human-readable ([Suspend Data](https://www.articulatesupport.com/article/suspend-data-isnt-human-readable)). A clone doesn't need byte compatibility with it, only its own round-trip within the SCORM 1.2 limit of 4,096 characters.

## 13. Review 360 and collaboration

The Review 360 tab offers three paths ([Review 360 publish](https://www.articulatesupport.com/article/Storyline-360-Publishing-a-Course-to-Review-360)):

- **Create a new item** (title from the first slide's title placeholder, ≤80 chars).
- **Publish a new version** of an existing item, in a personal or team folder.
- **Publish locally** for manual upload.

Further options are "Upload project file to Review 360", a thumbnail, Quality and scope, with a 5 GB limit per project. Its Tracking options apply only when the course is embedded as a Storyline block in Rise.

Comments and versions:

- Comments attach to slides. A deleted slide's comments move to "Scene not found".
- Disable comments.
- Share by public link, password, or named users.
- Comments carry forward across versions, but **comments on older versions are read-only**.
- **Restore** deletes newer versions and their comments.
- There's no version comparison (**S**).

The in-app **Integrated Review 360 Comments** panel (Jul 2023) reads and resolves comments, and **Team Slides** shares slides, scenes and projects within one team (both **S**).

An open-source extension adds per-slide diffs between versions, nav unlocks and quiz-answer lists, which shows demand that Articulate hasn't met ([storyline-review-tools](https://github.com/willswords/storyline-review-tools)). CourseForge's review links and comment tools already cover the core of this.

## 14. File internals: .story packages and published output

A **.story file is an unencrypted OPC package** (ZIP + XML + `_rels`, like .pptx). It contains `story/story.xml`, `story/_rels/story.xml.rels`, `story/slides/slide*.xml` each with its own `.rels`, `story/slideLayouts/`, `story/media/` and `[Content_Types].xml` ([storyline_MCP package.py](https://github.com/efee7946-cmd/storyline_MCP/blob/HEAD/storyline-mcp/storyline_mcp/package.py)).

Writer rules verified against a 294-file 360 corpus:

- Every XML and .rels part **must start with a UTF-8 BOM**. Without it Storyline reports "invalid or corrupt".
- Every slide needs a matching .rels file.
- Some parts are stored uncompressed, so copy a sibling's compression method.
- `layoutG` must point to an existing layout.

Schema facts from a reader ([elabora-core](https://github.com/aureliendossantos/elabora-core/blob/HEAD/packages/core/src/import/storyline-source.ts), Apache-2.0):

- `story.xml` holds `varLst/var`, `quizMgr/quiz@passPct`, `propLst/sz@w,h`, `sceneLst/scene` > `sldId`, and a media registry matched by MD5. Video parts are named `.mpeg` but hold MP4.
- Slides hold `shapeLst`, `trigLst` and `sldLayerLst` (`sldLayer`/`feedBackLayer`).
- Shape tags: `pic`, `char`, `video`, `sound`, `btn`, `web`, `textEntry`, `group`, `rsltsIntr`, plus the question tags in §6.
- Triggers are `trig` > `data@event,action,enabled,target,actSubType`, with actions such as `jumpToSlide`, `showSubSlide`, `adjustVar`, `changeShapeState`, `executeJavaScript`, `jumpToFileUrl`, `SubmitQuizSL`, `Move` and `LightboxSlide`.
- Rich text is an entity-escaped XML `Document`, sometimes double-escaped.
- Animation and transition XML, motion-path geometry, themes and masters, and the player part are **undocumented**.

**Published output** layout ([trainingapp #77](https://github.com/ZaxbyHub/trainingapp/issues/77); [elabora-core import.md](https://github.com/aureliendossantos/elabora-core/blob/HEAD/docs/architecture/import.md)):

- `story.html` is the entry point (`index_lms.html` for LMS builds), with `meta.xml` alongside.
- `html5/data/js/` holds `data.js` (scenes and assets), `frame.js` (menu outline and notes) and one `<slideId>.js` per slide.
- Each JS file wraps its JSON in `window.globalProvideData('<kind>', '<json>')`. Decode it as UTF-8 with a BOM, unescaping only `\\` and `\'`.
- Caption and transcript sidecars sit in `story_content/`.
- Published layers have no names.

## 15. Building it as CourseForge's interactive sibling

The notes don't describe a CourseForge integration directly, so this section is design inference, not research. Storyline itself shows the shape: its output embeds in Rise as a "Storyline block". In that mode the course always restarts and orientation locks are ignored ([Resume](https://www.articulatesupport.com/article/Storyline-360-Changing-the-Resume-Behavior); [Orientation](https://www.articulatesupport.com/article/Storyline-360-Restricting-Which-Mobile-Device-Orientations-Learners-Can-Use)), and the Review 360 tab carries tracking settings that matter only for that embed.

The clone should follow the same pattern. It would publish a self-contained player bundle that CourseForge mounts as one block type through the single renderer (ADR 0001), with completion and score passed up to the host course.

Concretely, the clone's runtime shares CourseForge's MIT-licensed exported-player packages, its design tokens and its SCORM/xAPI/cmi5 transport, and keeps its own timeline/trigger engine. CourseForge's rules already constrain the motion system: animate only transform, opacity, filter and clip-path, and respect reduced motion. Storyline's mask transitions fit that constraint naturally, because they are clip-path effects.

The rest of CourseForge carries over too:

- the MCP-first tool surface becomes the equivalent of Storyline's AI Chat;
- brand kits map onto themes and masters;
- the existing translation and RTL work maps onto Localization.

## 16. Open gaps that need hands-on verification in Storyline

Each item below blocks an exact 1:1 implementation. "How to close" names the fastest route: the app UI, a published package, or a `.story` diff.

| # | Area | Open question | Current best guess | How to close |
|---|---|---|---|---|
| 1 | Triggers | Complete, current action list and exact wording (background audio, print slide, emphasis, 360° actions) | §5 table | Screenshot every wizard Action drop-down group |
| 2 | Triggers | Full event list, key-combo syntax, focus filter, "Restore on mouse leave", swipe events | §5 events table | Wizard "When" drop-down per object type |
| 3 | Conditions | Full operator sets per type, Window-condition fields, mixed AND/OR precedence | = ≠ < > ≤ ≥ Between/Not between; text contains ± ignore case | Wizard plus a test slide with mixed AND/OR |
| 4 | Execution | Does a Jump/Lightbox mid-list stop later triggers? Layer vs base vs master order beyond "master first"? Does "variable changes" fire on equal values or on SetVar? | Jump halts later triggers; SetVar fires | Instrumented test slide logging to a text variable |
| 5 | Parameters | Open URL/file window options; Send email fields; Complete course statuses; Exit course outside an LMS; Hide layer "this layer"; Pause timeline targets | — | Wizard UI |
| 6 | Animations | Effect Options for all 30 entrance/exit effects; sequence sub-options; easing curves; exit timing (ends at or starts at bar end) | §3 table | Gallery screenshots plus frame capture of output |
| 7 | Emphasis | Direction and Easing values; looping; playing without a trigger | — | Ribbon UI |
| 8 | Motion paths | Direction options per path; easing Direction/Speed values; Freeform/Scribble/Curve gestures; intersection on bounding box vs geometry | None/In/Out/Both; Slow/Med/Fast | UI plus an intersection test with rotated shapes |
| 9 | Transitions | Official gallery names, per-transition options, default duration; Morph on layers | §3 list | Transitions tab |
| 10 | States | Full built-in list including combined names; priority resolution; auto-selection of "Hover Selected" | Hover > Selected/Visited; Disabled/Hidden override | New State drop-down plus a test slide |
| 11 | Slide properties | Per-slide "Player features" check-box list; Story View fit/zoom and link-line toggle | Menu, Resources, Glossary, Notes, Seekbar… | Slide Properties panel |
| 12 | Layers | Defaults for Behavior and Allow seeking | Layer; Automatically decide | New-layer dialog |
| 13 | Timeline | "Show Always" semantics; play-from-playhead | — | Test slide |
| 14 | Objects | Format Shape fields; Align/Distribute; Size & Position fields; font embedding; hotspot shapes; check-box/radio states; button icon options; marker animation options | PowerPoint-equivalent | UI walkthrough |
| 15 | Controls | Dial and scrolling-panel keyboard behaviour; slider arrow step; 360° keyboard camera, FOV, completion variable | Arrow = 1 Step | Keyboard test in published output |
| 16 | Masters/themes | Theme colour slot names; `.storytemplate` format; template insert dialog; Change Story Size options | PowerPoint 12-slot model | UI plus unzip a template |
| 17 | Editor | Find/Replace and Spell check options; Quizmaker import; undo depth and scope | — | UI |
| 18 | Questions | Max choices/pairs per type; How Many and Which Word mechanics; old vs 3.111 Likert; Likert settings | ~10 choices | Insert each type |
| 19 | Question settings | Score/Feedback/Attempts/Shuffle labels and defaults; Limit points; partial credit; negative totals | 10/0 points, 1 attempt | Form View ribbon |
| 20 | D&D | Exact snap-mode list and default; offsets | Snap to center default | Drag & Drop Options dialog |
| 21 | Results | Options-tab labels (review/retry/print sub-options), timer format, survey result variables, combined-scoring options, retry limit, bank draw dialog labels | §6 | Result slide properties |
| 22 | LMS | Question type → cmi interaction type mapping; interaction ID format; result values; LMS Course Info full fields; Passed/Incomplete status | §12 | Unzip `SL360_LMS_SCORM_2004.zip` from xapi-examples and run in SCORM Cloud |
| 23 | Publish | Word options; Video sizes and bitrates; whether CD/Reach tabs exist; `lms/` folder contents; `paths.js` | Rustici SCORM Driver | Publish once to each tab |
| 24 | Player | Glossary authoring; Colors & Effects fields; default accent; Modern breakpoints; landmark map; mobile options and swipe; player font control | — | Player Properties plus DevTools on output |
| 25 | Media | Audio start/loop/hide-icon options; video Loop / Hide when not playing; webcam recording; SSML tag list; AI TTS Advanced settings; image formats; captions editor UI | Loop/hide exist | UI |
| 26 | JavaScript | `update()`/handler teardown; x/y origin; `depth` semantics; built-in state names; SetVar coercion; `user.js` layout; parent-frame access | rAF loop cancelled on slide exit | Published-output inspection plus test triggers |
| 27 | Localization | Multi-language authoring UI (language switcher, per-language timing UI); picker customisation; label translation; CJK/Arabic fonts | — | Trial a Localization project |
| 28 | Review 360 | Replies, @mentions, attachments, guest identity, statuses; Team Slides link vs copy | — | Review 360 trial |
| 29 | .story | Animation/transition/motion-path XML; theme/master schema; player part; version markers; save-as-SL3 compatibility | — | Diff `.story` files before and after a single change |
| 30 | Suspend data | Compression algorithm | Proprietary | Not needed for parity; skip |

## 17. Where a web-native clone can beat Storyline

Storyline's remaining weaknesses come mostly from its SVG-text, fixed-stage design, so each one is cheap to fix in a semantic-HTML runtime. Each item below cites Articulate's own admission ([ACR](https://www.articulate.com/about/accessibility/storyline-360-accessibility-conformance-report-vpat/); [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)).

**Keyboard and single-pointer drag-and-drop** is the headline. It fails WCAG 2.1.1 and 2.5.7 across matching, sequence, ranking and freeform types, and the fix is "Planned" with no date. A clone can provide Space/Enter pick-up, arrow movement and drop, a click-to-select-then-click-target alternative, and live-region announcements.

**Reduced motion** is absent. Storyline leaves it to authors to build a toggle. A clone can read `prefers-reduced-motion` and swap entrance, emphasis, motion-path and Morph effects for opacity-only or instant equivalents, with an author override. CourseForge's motion rules already require this.

**Focus management**:

- Author-defined **player tab order** (2.4.3, planned) and custom focus styles (1.4.13).
- Returning focus to the triggering control when a layer closes.
- A live announcement when a layer opens.
- Taking hidden layers out of the accessibility tree.
- Keeping hover-only or right-click-only objects in focus order.

**Language and text**:

- Per-element `lang` and `dir` (3.1.2 "Does Not Support").
- `autocomplete` input purposes on entry fields (1.3.5).
- Semantic HTML text by default instead of an opt-in "accessible text" mode.
- Real reflow for a responsive slide mode.
- Learner caption styling (EN 301 549 7.1.4).
- Several caption languages at once.

**Controls and media**:

- Slider and dial `aria-valuetext`.
- Pausable GIFs.
- Non-colour hyperlink states.
- A transcript button.
- 360° marker colour control.
- Audio fades and per-clip fade-in/out, which the editor lacks.
- Horizontal scrolling panels.

**Workflow**:

- Version diffs in review, which a third-party extension already bolts on.
- An open JS lifecycle contract.
- An open file format with a public schema, instead of the BOM-sensitive OPC package that two independent projects had to reverse-engineer.

## Conclusion

Storyline's documentation supports building the **data model and runtime contracts** now. Scenes, slides, layers with their full property set, states, the 12 emphasis effects, motion-path options, the slider and dial ranges, built-in variables, the Advanced JavaScript API surface, the player options, the quiz-tracking types and the xAPI wire format are all specified precisely enough to code against. The documentation does not support building the **authoring vocabulary**: exact wizard wording, operator lists, per-effect option menus and the transition gallery are folklore until someone screenshots them.

The efficient sequence is to build the engine first. After that, one focused session in a licensed Storyline 360 closes the vocabulary gaps, and one published SCORM 2004 package run through SCORM Cloud closes the LMS mapping. Those two artifacts would close about 20 of the 30 open items.

The strategic finding is that 2026 changed nothing in Storyline's interactive primitives. The whole year went into an AI agent that edits the project model. A clone that ships the primitives faithfully, exposes the same model through MCP, as CourseForge already does, and fixes the accessibility debt Articulate itself documents would be a credible replacement, not just an imitation. It would be the only one that passes WCAG 2.1.1 with drag-and-drop in the course.
