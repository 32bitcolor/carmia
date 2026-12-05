# Storyline 360 Authoring Environment and Slide Composition (as of Nov 2026)

Scope note: Articulate's support site (articulatesupport.com) loads most articles via JavaScript. Some article URLs returned full content to the fetcher. Many guessed URLs returned an empty shell. The pages that loaded are cited directly. Items marked **[UNVERIFIED]** come from general product knowledge, not a page fetched in this session. Treat them as leads to confirm, not as spec. Dated items ("3.xx") come from the GitHub issue that copies Storyline's official Version History for builds 3.57 to 3.127: [elearningplugins/storyline-on-mac#27](https://github.com/elearningplugins/storyline-on-mac/issues/27). The latest build listed there is 3.127. The issue says build 3.125.37980.0 was released on September 3, 2026.

---

## 1. Story View, project structure, slide size, slide properties, Slide View, Notes, panels, zoom

### Takeaway
A project is a set of **scenes**, and each scene holds **slides**. One scene is the **starting scene** (red flag). Slides have per-slide properties:
- **Slide advances**: Automatically / By user.
- **When revisiting**: Automatically decide (default) / Resume saved state / Reset to initial state.
- Navigation buttons (Prev/Next/Submit) and swipe gestures.
- Per-slide player features: "Custom for the selected slides" or Reset to player defaults.

Story View has docked or undockable Triggers and Slide Properties panels. The default slide size became 16:9 1920×1080 in 3.122, and a 9:16 preset was added at the same time.

### Cited Findings

**Story View access and scenes**
- Ways into Story View:
  - The Story View button in the lower-right corner, next to the zoom slider.
  - View tab > Story View.
  - The Story View tab below the ribbon in Slide View.

  — [Using Story View](https://www.articulatesupport.com/article/Storyline-360-Using-Story-View)
- Scene operations:
  - **New Scene**: Home > New Scene, or right-click the workspace.
  - **Duplicate**: Ctrl+D, or right-click > Duplicate. Copies the scene with all its slides.
  - **Rename**: double-click the title, or right-click > Rename. The default name is **"Untitled Scene"**.
  - **Delete**: also deletes the scene's slides.

  — [Using Story View](https://www.articulatesupport.com/article/Storyline-360-Using-Story-View)
- **Starting scene**:
  - Shown by a small red flag beside the scene title.
  - Set it with Home > Starting Scene, or right-click > Starting Scene.
  - Setting a new starting scene also changes its index to 1.
  - Changing another scene's index to 1 does **not** move the flag.

  — [Using Story View](https://www.articulatesupport.com/article/Storyline-360-Using-Story-View)
- **Scene index (renumber)**:
  - The Index drop-down renumbers scenes immediately.
  - Index changes update the player menu order unless the menu has been customised.
  - Reordering the player menu does not change Story View order.
  - Scene renumbering was added in 3.67.

  — [Using Story View](https://www.articulatesupport.com/article/Storyline-360-Using-Story-View); [GH #27 §13.2](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Collapse / expand**:
  - A triangle in the scene's upper-right corner collapses or expands it.
  - Right-click the workspace for "Collapse All Scenes" or "Expand All Scenes".
  - Expanded scenes show slide thumbnails by default.

  — [Using Story View](https://www.articulatesupport.com/article/Storyline-360-Using-Story-View)
- **Chain-link icon** at the bottom of a scene offers "Link to Slide" or "Link to Scene" for branching. Lines and arrows show slide and scene relationships. — [Using Story View](https://www.articulatesupport.com/article/Storyline-360-Using-Story-View)
- Slide operations in Story View:
  - **New Slide**: Ctrl+M, Home > New Slide, or right-click > New Slide.
  - **Duplicate**: Home > Duplicate.
  - **Record Screen**: Home > Record Screen.
  - **Rename**: double-click the title under the thumbnail. This renames the Story View title only, not on-slide text.
  - **Reorder**: drag, with a small blue arrow marking the drop point.
  - **Multi-select**: Shift+Click or Ctrl+Click. Selected slides can move within or across scenes.
  - **Apply Layout**, **Reset Slide** (Home > Reset), **Format Background**.
  - **Themes**: right-click a theme on the Design tab to apply it to the selected slides.
  - **Transitions**: the Effect Options button is enabled only when the transition supports options.

  — [Using Story View](https://www.articulatesupport.com/article/Storyline-360-Using-Story-View)
- **Question banks**: Home > Question Banks lets you create a question draw, create a bank or manage banks. Each project starts with one bank named **"Question Bank 1"**. — [Using Story View](https://www.articulatesupport.com/article/Storyline-360-Using-Story-View)
- **Panels**:
  - Story View panels include Triggers and Slide Properties. Slide Properties sits in the lower right.
  - Drag a panel's title to undock it.
  - Each panel has a "Redock" button, and View > "Redock All Windows" redocks everything.

  — [Using Story View](https://www.articulatesupport.com/article/Storyline-360-Using-Story-View)
- Story View still shows thumbnails at zoom levels below 30% (3.106). — [GH #27 §13.1](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Ctrl+Tab** cycles through the Story View and Slide View tabs. **Ctrl+W** closes the active Slide View tab. This means slides open as tabs. In 3.124, AI Chat gained the ability to open slides in tabs. — [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts); [GH #27 §14.5](https://github.com/elearningplugins/storyline-on-mac/issues/27)

**Slide size / story size**
- The New Project dialog offers a 16:9 HD **1920×1080 default** and a **9:16 1080×1920** preset (3.122). — [GH #27 §1.1](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- History of the default size:
  - The widescreen preset grew from 720×405 to **960×540** in build 3.53.25436.0 (June 2021).
  - Articulate recommends 960×540 or larger to reduce unexpected scroll bars.
  - The 4:3 default has been 720×540.

  — [Text Autofit Improvements](https://www.articulatesupport.com/article/Storyline-360-Text-Autofit-Improvements); [community article via search snippet](https://community.articulate.com/articles/storyline-360-setting-your-slide-size)
- Changing the slide size scales font sizes automatically. This has been enabled by default since 3.84 (January 2024). — [GH #27 §1.2](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- The Change Story Size dialog is on the Design tab and offers a "Scale to fit" option. This comes from community posts, not an official page. — [search snippet, community thread](https://community.articulate.com/discussions/articulate-storyline/why-default-story-size-of-4-3)
- Transitions on 1920×1080 projects were fixed to match the slide size (3.111). An accessible project template was added (3.100). A localization sample project can be downloaded in-app (3.114). — [GH #27 §1](https://github.com/elearningplugins/storyline-on-mac/issues/27)

**Slide Properties**
- **Slide advances**: "Automatically" or "By user". Slides imported from Articulate Presenter keep Presenter's advance behaviour. — [Adjusting Slide Properties](https://www.articulatesupport.com/article/Storyline-360-Adjusting-Slide-Properties)
- **When revisiting**:
  - "Resume saved state": the slide remembers its previous state. For example, a video resumes where it stopped.
  - "Reset to initial state": the timeline restarts and interactive objects return to their initial states.
  - "**Automatically decide**" (**default**): resets slides that contain only simple objects (text, images, audio, video) and resumes slides that contain interactive elements (buttons, objects with visited or selected states).

  — [Adjusting Slide Properties](https://www.articulatesupport.com/article/Storyline-360-Adjusting-Slide-Properties)
- **Result slide** selector: shown only on question slides. It picks which result slide reports the score. — [Adjusting Slide Properties](https://www.articulatesupport.com/article/Storyline-360-Adjusting-Slide-Properties)
- **Navigation controls**:
  - Prev, Next and Submit check boxes.
  - Content slides default to Prev and Next. Question slides default to Submit.
  - **Swipe gestures** have separate next and previous check boxes.
  - Any combination of buttons and gestures is allowed.

  — [Adjusting Slide Properties](https://www.articulatesupport.com/article/Storyline-360-Adjusting-Slide-Properties)
- **Player features**:
  - A drop-down: player defaults, or "Custom for the selected slides" followed by per-feature check boxes.
  - "Reset" reverts the slide to player defaults and resets the navigation buttons.
  - Course defaults are set at Home > Player.

  — [Adjusting Slide Properties](https://www.articulatesupport.com/article/Storyline-360-Adjusting-Slide-Properties)
- Where Slide Properties live:
  - Story View: the Slide Properties panel, lower right. It supports multi-slide editing.
  - Slide View: the gear icon at the lower right of the Slide Layers panel, or right-click the slide > Properties.
  - Question banks: the same lower-right panel.

  — [Adjusting Slide Properties](https://www.articulatesupport.com/article/Storyline-360-Adjusting-Slide-Properties)
- Quiz navigation on submitted questions can be switched on or off (3.79). — [GH #27 §7.4](https://github.com/elearningplugins/storyline-on-mac/issues/27)

**Notes**
- The Notes panel defaults to 12 pt. It has an "update formatting of all notes" (global notes formatting) command (3.85). Notes support line spacing and space-before paragraphs, which carry through to output (fixed 3.95 and 3.97). — [GH #27 §2.17](https://github.com/elearningplugins/storyline-on-mac/issues/27); [GH #27 comments E260/E279](https://github.com/elearningplugins/storyline-on-mac/issues/27)

**Slide View panels and zoom**
- The timeline sits below the stage and can be resized by dragging its top edge.
- Drag the word "Timeline" to undock it. A "Redock" button docks it again.
- The timeline area holds tabs for Timeline, States, Notes, and Triggers / Slide Layers.

— [Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline); docked layout from 3.111 notes in [GH #27 §13.5](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Ctrl+Mouse Wheel zooms the stage. A zoom slider sits next to the view buttons in the lower right. — [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts); [Using Story View](https://www.articulatesupport.com/article/Storyline-360-Using-Story-View)
- You can find where slide masters, feedback masters and layouts are used (3.118). — [GH #27 §13.3](https://github.com/elearningplugins/storyline-on-mac/issues/27)

### Inferences
- The project data model needs: scenes (ordered, with an index), a starting-scene pointer, slides per scene (title, layout reference, properties), question banks (at least one by default), and global player defaults with per-slide overrides.
- "Automatically decide" is a runtime heuristic: if the slide contains any interactive object or stateful object, resume; otherwise reset. A clone should apply the same heuristic to layers (see section 3).

### Gaps
- Exact list of per-slide "Player features" check boxes (believed to be Menu, Resources, Glossary, Notes, Seekbar, Volume, Captions, Title, etc.) **[UNVERIFIED]**. The official page doesn't name them.
- Change Story Size dialog options. Believed to be preset list plus custom W×H with "Lock aspect ratio", and scaling choices "Scale to fit / Crop / Letterbox" **[UNVERIFIED]**. Neither the official article nor guessed URLs loaded.
- Story View zoom: "fit" button, and the toggle for showing or hiding connection lines, were not confirmed.
- The per-slide "Slide navigation restrictions" (Free / Restricted / Locked) is believed to be a **player** Menu setting, not a slide property **[UNVERIFIED]**.

---

## 2. Slide masters, layouts, feedback masters, themes, templates, Content Library 360

### Takeaway
Masters work like PowerPoint masters:
- A master is a collection of layouts.
- Masters hold themes, theme colors, theme fonts and background styles.
- Layouts have placeholders (content, text, picture, character, video, web object), a "Title" toggle and a "Hide Background Graphics" toggle.

Feedback masters have five default layouts: Correct, Incorrect, Try Again, Review, Thank You. Content Library 360 offers templates and illustrated and photographic characters (100,000+ combinations).

### Cited Findings

**Slide Master view**
- Ways into Slide Master view: **F4**, clicking the theme name in the lower-left corner, or View > Slide Master.
- Every course has at least one master. Master thumbnails are slightly larger than the layout thumbnails nested under them.
- Layouts inherit from their master but can be customised independently.

— [Using Slide Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Slide-Masters)
- **Insert Slide Master**: from the Slide Master tab, right-click the left panel, or right-click a theme > "Add as New Slide Master". — [Using Slide Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Slide-Masters)
- **Insert Layout**: from the ribbon or right-click. A new layout inherits the master and includes a title placeholder by default. — [Using Slide Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Slide-Masters)
- Master and layout management commands:
  - "Rename Master" / "Rename Layout".
  - "Preserve Master": keeps an unused master.
  - "Duplicate Slide Master" / "Duplicate Layout".
  - Delete: blocked when the master or layout is in use.
  - "Show Slides Using This Master" / "Show Slides Using This Layout": a window of clickable links to each slide.
  - "Close Master View": applies changes.

  — [Using Slide Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Slide-Masters)
- **Insert Placeholder** (layouts only): content, text, picture, character, video, web object. The **Title** check box toggles the title placeholder. **Hide Background Graphics** hides objects inherited from the master, in output too. — [Using Slide Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Slide-Masters)
- You can insert an image from the media library through an image placeholder (3.89). — [GH #27 §13.4](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Layout layers and audio on master layouts exist. Fix notes from 3.94 and 3.98 mention "audio on a slide master layout layer". — [GH #27 comments E249/E288](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Applying a layout**: Home > Apply Layout, or right-click a slide in Story View, the workspace, or a Scenes-panel thumbnail. — [Using Slide Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Slide-Masters)

**Themes**
- A theme bundles colors, fonts and objects, and applies per master.
  - "Save Current Theme" saves custom themes to `%AppData%\Articulate\Storyline\Themes`.
  - "Browse for Themes" opens a received theme file.
- **Colors**: hover to preview, click to apply to the current master, or right-click > "Apply to All Slide Masters". "Create New Theme Colors" makes custom sets, which can be edited or deleted. Built-in sets can't be edited.
- **Fonts**: work the same way, with "Create New Theme Fonts".
- **Background Styles**: apply to the master, or right-click > "Apply Only to This Slide". "Format Background" opens a dialog with Fill and Picture tabs.

— [Using Slide Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Slide-Masters)
- Right-click a saved theme > "Set as Default Theme" (a crash with image backgrounds was fixed in 3.98). — [GH #27 comment E240](https://github.com/elearningplugins/storyline-on-mac/issues/27) (Docs: [Using Design Themes](https://www.articulatesupport.com/article/Storyline-360-Using-Design-Themes))
- AI can generate theme colors from an image or a prompt (3.109). The color selector supports saving custom colors into palettes (3.70) and gradients and HSL values (3.71). It has an eyedropper. — [GH #27 §3.10, §3.14](https://github.com/elearningplugins/storyline-on-mac/issues/27)

**Feedback masters**
- Opened from View > Feedback Master. **F5** switches to Feedback Master View.
- Each master has layouts **Correct, Incorrect, Try Again, Review, Thank You**.
- Management commands match slide masters: Insert Slide Master or Layout, Rename, Delete (blocked when in use), Preserve, Duplicate, "Show Slides Using This Master/Layout", Close Master View.
- Placeholders, the Title toggle and Hide Background Graphics work as on slide masters.
- "Theme Preview" previews layouts under another theme without changing feedback layers.
- Feedback masters inherit colors and fonts from the slides they're applied to.
- Apply one by selecting a feedback layer in the Feedback Layers panel, then Home > Apply Layout.

— [Using Feedback Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Feedback-Masters); [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts)
- Default layer properties for feedback masters (accessibility attributes, revisit behaviour) arrived in 3.69. Applying a feedback master to many question slides at once arrived in 3.74. New projects use accessible feedback layers from 3.85. — [GH #27 §7.3](https://github.com/elearningplugins/storyline-on-mac/issues/27); [Using Feedback Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Feedback-Masters)

**Templates**
- You can save a project as a custom template and insert its slides into new projects. Templates can include result slides (fix in 3.87). — [GH #27 comment E372](https://github.com/elearningplugins/storyline-on-mac/issues/27) (Docs: [Using Custom Templates](https://www.articulatesupport.com/article/Storyline-360-Using-Custom-Templates))
- **Ctrl+Shift+M** inserts a Content Library 360 slide template. **Ctrl+Shift+J** opens the Content Library 360 media browser. — [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts)

**Characters (Content Library 360)**
- The library is "photographic and illustrated characters", over **100,000** combinations of character, expression, pose and perspective.
- Insert via Insert > Characters in Slide View, or through the media library.
- Browser controls: filters on the left (click an active filter again to clear it), a sort drop-down at the upper right, and a zoom slider at the bottom left.
- Characters not yet installed show "Download from 360".
- Once inserted, characters behave like images: move, resize, crop, format, animate.

— [Adding Content Library 360 Characters](https://www.articulatesupport.com/article/Storyline-360-Adding-Content-Library-360-Characters)
- Placeholder types include "character". — [Using Slide Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Slide-Masters)
- In Edit States, character states can change **expression, pose, and perspective**. Character expression states must be triggered; they don't fire automatically. — [Adding and Editing States](https://www.articulatesupport.com/article/Storyline-360-Adding-and-Editing-States)
- Content Library 360 videos (Insert > Video > Content Library) exist (fix in 3.101). — [GH #27 comment E211](https://github.com/elearningplugins/storyline-on-mac/issues/27)

### Inferences
- A clone needs a master → layouts tree with inheritance, placeholder types, per-master themes (color set, font pair, background style) and "in-use" reference tracking to block deletion and power "Show Slides Using…".
- Feedback masters are a second, parallel master tree that applies to feedback layers, not slides.

### Gaps
- Theme color slot names are believed to follow the PowerPoint model: Text/Background Dark 1, Light 1, Dark 2, Light 2, Accent 1–6, Hyperlink, Followed Hyperlink **[UNVERIFIED]**. Theme fonts are believed to be a Heading + Body pair **[UNVERIFIED]**.
- The `.storytemplate` file format, and template-insertion UI details ("Insert slides" dialog, keeping source formatting), were not verified.
- Character filter categories and perspective names were not on the fetched page. They are commonly front / left / right / back **[UNVERIFIED]**. The "Editing Characters" article URL returned an empty shell.

---

## 3. Timeline

### Takeaway
There is one row per object, listed in z-order with the top row frontmost. Each row has eye, lock and accessibility toggles and drag handles for start and end. Right-click options include Align to Cue Point, Alignment (object to playhead, playhead to object start or end), Show Until End, Show Always and Timing.

Cue points are added with C during playback. The timeline defaults to **5 seconds**, or the audio length when the slide has audio. Ctrl+H toggles timeline visualization.

### Cited Findings
- The timeline exists only in Slide View. It can be resized, undocked by dragging the word "Timeline", and redocked. — [Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline)
- Rows follow layer order, with the topmost row frontmost. Drag rows to reorder them. Shift or Ctrl multi-selects rows, which then move together (3.63). — [Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline); [GH #27 §4.3](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Row controls:
  - **Eye**: show or hide in the editor.
  - **Padlock**: lock or unlock.
  - **Accessibility icon**: hide from screen readers and keyboard navigation (3.115).

  Each control also has a "toggle all" version at the top of the panel. From 3.116, the toggles apply to every selected row.
  - **Triangle**: expands groups and answer choices.
  - **Rename**: double-click the name, or right-click > Rename.

  — [Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline); [GH #27 §4.8](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Timing**:
  - Drag a bar to set its start. Drag its right edge to set its end.
  - Animation bars have yellow handles at the start and end. Dragging them sets the animation duration, which updates on the ribbon (3.66).
  - Right-click options: **Align to Cue Point**; **Alignment** › Align Object to Playhead / Align Playhead to Object Start / Align Playhead to Object End; **Show Until End**; **Show Always**; **Timing…** (start time and duration in **minutes and seconds**, 3.68 and 3.74).

  — [Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline); [GH #27 §4.2, §4.5](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Timeline length** (right-click the background):
  - "Fit Timeline to Longest Object".
  - "Reset Timeline to Default": **00:05**, or the length of the slide's audio.
  - Both added in 3.63.

  — [Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline); [GH #27 §4.3](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Cue points**:
  - Add: right-click > "Create Cue Point at Playhead", or press **C** during playback.
  - Delete one: "Delete Cue Point". Delete all on the current slide: "Delete All Cue Points".
  - Move by dragging.
  - Cue points also serve as trigger timing anchors.

  — [Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline)
- **Playback**:
  - The play/pause button and **Spacebar** toggle playback. The playhead is the blue line.
  - Stop returns the playhead to the start.
  - Scrubbing doesn't show layers or fire triggers.
  - Objects appear and disappear while scrubbing (3.66).
  - The "Timeline Visualization" icon or **Ctrl+H** shows only the objects that intersect the playhead.
  - Timeline previews aren't interactive. Slide numbers, web videos, web objects and Engage interactions don't work in them.

  — [Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline); [GH #27 §4.1](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- A zoom slider scales the timeline. Grouped objects and answer choices collapse into one expandable row. Group rows align (3.116). — [Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline); [GH #27 §4.8](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Audio rows: right-click > Edit Audio (or double-click) and Export Audio (MP3, WAV or both). Video rows: Edit Video. Closed caption ("CC") labels show on the timeline (3.96 and 3.97). — [Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline); [GH #27 §8.6](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Paste options** (3.63): keep or discard duration, start time, animations and triggers. You can paste into an existing group. **Ctrl+Alt+V** opens Paste Special. — [GH #27 §4.3–4.4](https://github.com/elearningplugins/storyline-on-mac/issues/27); [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts)
- **Preview**:
  - **F12**: whole project. During preview, F12 opens the built-in console.
  - **Shift+F12**: current scene.
  - **Ctrl+F12**: current slide.
  - **Ctrl+Shift+F12**: selected scenes or slides.

  — [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts)
- Emphasis animations: pulse, shake, teeter (3.84), plus tilt, bounce, rotate, float and more (3.100). "Fluid transitions" (morph-like) between slides (3.98). — [GH #27 §4.6–4.7](https://github.com/elearningplugins/storyline-on-mac/issues/27)

### Inferences
- The timeline model per object: `start` (seconds), `end` or `showUntilEnd`, `showAlways` (spans every layer change), plus animation entrance and exit durations as sub-bars. The slide timeline duration is either explicit, fit-to-longest, or 5 s / audio length by default.

### Gaps
- "Play from playhead" as a distinct command was not documented on the fetched page. The play button starts from the playhead position **[UNVERIFIED]**.
- The exact semantics of "Show Always" (the object persists across slides? no — within the slide, it ignores the timeline end; believed to keep the object visible even when other objects are timed) need confirmation **[UNVERIFIED]**.

---

## 4. Layers

### Takeaway
Each slide has a base layer plus any number of slide layers. Layer Properties cover:
- **Visibility**: Hide other slide layers; Hide objects on base layer; Prevent the user from clicking on the other layers; Pause timeline of base layer; Hide slide layer when timeline finishes.
- **Behavior**: Layer / Dialog (modal, dims the background, 3.64), with ARIA Label and Description.
- **Allow seeking**: Yes / No / Automatically decide.
- **Revisiting**: Automatically decide (default) / Reset to initial state / Resume saved state.

### Cited Findings
- **Hide other slide layers**: hides all layers except the base layer while this layer shows. Implied on by default, since you uncheck it to show several layers at once. — [Working with Layers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Layers)
- **Hide objects on base layer**: hides every base-layer object. To hide only some, expand "Base Layer Objects" in the layer's timeline and click their eye icons. The objects reappear when the layer closes. — [Working with Layers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Layers)
- **Prevent the user from clicking on the other layers**: blocks interaction outside this layer. It's forced on and greyed out for Dialog layers. — [Working with Layers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Layers)
- **Pause timeline of base layer**: pauses base-layer animation, audio and video (base-layer video was fixed in 3.119). The base layer resumes where it stopped when the layer closes. — [Working with Layers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Layers); [GH #27 comment E041](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Hide slide layer when timeline finishes**: auto-hides the layer at the end of its timeline. — [Working with Layers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Layers)
- **Behavior**:
  - "Layer": learners can still interact with everything outside it.
  - "Dialog": traps focus, dims everything else and blocks other content. This is the modal dialog added in 3.64.
  - "Label" (`aria-labelledby`) and "Description" (`aria-describedby`) each pick a text element on the slide or "None". Both are greyed out for standard layers.

  — [Working with Layers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Layers); [GH #27 §5.4](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Allow seeking**:
  - Yes: layer content syncs with the seekbar.
  - No: ignores the seekbar, which stays visible.
  - "Automatically decide": the seekbar controls the layer if Hide objects on base layer, Prevent clicking, or Pause base timeline is checked.

  — [Working with Layers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Layers)
- **Revisiting**:
  - "Automatically decide" (**default**): resets if the layer has only simple objects or audio, and resumes if it has interactive elements.
  - "Reset to initial state".
  - "Resume saved state".

  — [Working with Layers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Layers)
- **Slide Layers panel**:
  - Eye icon: locks a layer's visibility in the editor.
  - "Duplicate Selected Layer" button. Groups stay grouped when a layer is duplicated (3.111).
  - Rename by double-clicking.
  - **Dim** check box (on by default): non-active layers render dimmed.
  - Drag to reorder. Stacking order doesn't control opening order.
  - Base-layer visibility is locked by default.

  — [Working with Layers](https://www.articulatesupport.com/article/Storyline-360-Working-with-Layers); [GH #27 §5.11](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Feedback layers live in a separate "Feedback Layers" panel on question slides. — [Using Feedback Masters](https://www.articulatesupport.com/article/Storyline-360-Using-Feedback-Masters)

### Inferences
- The layer data model: `{name, hideOtherLayers, hideBaseObjects, hiddenBaseObjectIds[], preventClickOtherLayers, pauseBaseTimeline, hideWhenTimelineFinishes, behavior: layer|dialog, ariaLabelledBy, ariaDescribedBy, allowSeeking: yes|no|auto, revisit: auto|reset|resume}`.

### Gaps
- The default value of "Allow seeking" was not stated; "Automatically decide" is likely **[UNVERIFIED]**. The default of "Behavior" is likely "Layer" **[UNVERIFIED]**.

---

## 5. States

### Takeaway
Every object has a "Normal" state, which can't be renamed and has a flag icon. Built-in states (lightning-bolt icon) work without triggers, except character expressions. Custom states are created in **Edit States** mode, which has these controls:
- New State, Duplicate State, Rename, Delete, Reset State, Done.
- "Insert Pictures as States".
- "Editing states on" (multi-object).
- "Dim background objects".

"Initial state" is a drop-down in the States panel.

### Cited Findings
- **Normal** is created automatically, can't be renamed and shows a flag icon. Other built-in states show a lightning-bolt icon. Most built-in states (for example Hover) work without triggers. Character expression states need triggers. — [Adding and Editing States](https://www.articulatesupport.com/article/Storyline-360-Adding-and-Editing-States)
- Edit States toolbar:
  - "New State" (blank paper icon): choose a built-in name from the drop-down or type a custom one, then "Add".
  - "Duplicate State" (two-paper icon).
  - "Rename State" (pencil icon). Renaming updates trigger references, and names must be unique.
  - "Delete State" (or the Delete key, then confirm "Yes").
  - "Reset State" (circular arrow).
  - "Done".

  — [Adding and Editing States](https://www.articulatesupport.com/article/Storyline-360-Adding-and-Editing-States)
- Renaming a built-in state removes its automatic behaviour. Renaming it back restores the behaviour. — [Adding and Editing States](https://www.articulatesupport.com/article/Storyline-360-Adding-and-Editing-States)
- States can be reordered by dragging without entering Edit States. Rename and reorder were added in 3.64. — [Adding and Editing States](https://www.articulatesupport.com/article/Storyline-360-Adding-and-Editing-States); [GH #27 §5.3](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Initial state** drop-down in the States panel. For example, start an object Hidden. — [Adding and Editing States](https://www.articulatesupport.com/article/Storyline-360-Adding-and-Editing-States)
- A state can change: text, shape, colour, effects, placement, size and animations. For characters it can also change expression, pose and perspective. — [Adding and Editing States](https://www.articulatesupport.com/article/Storyline-360-Adding-and-Editing-States)
- Edit-mode options:
  - "Dim background objects" check box.
  - "Editing states on" drop-down to switch to other objects. The selected object is outlined in red, and all changes save on Done.
  - "Insert Pictures as States" (images only). Each file name becomes a state name, and files named "Hover.png" or "Visited.jpg" map to built-in states.

  — [Adding and Editing States](https://www.articulatesupport.com/article/Storyline-360-Adding-and-Editing-States)
- Default buttons have five built-in states. Community sources name them as Normal, Hover, Down, Visited and Disabled, with Selected on quiz response buttons. — [Adding and Editing States](https://www.articulatesupport.com/article/Storyline-360-Adding-and-Editing-States); [community primer (search snippet)](https://community.articulate.com/discussions/articulate-storyline/primer-take-advantage-of-built-in-states)
- A trigger can toggle an object between its current state and Hidden or Disabled (3.66). — [GH #27 §5.3](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Animated GIFs replay on state changes (3.90 and 3.91). Groups can have states, for example a Hover state on a group. — [GH #27 §3.12](https://github.com/elearningplugins/storyline-on-mac/issues/27); [GH #27 comment E273](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Hyperlink text has its own states (normal, hover, active, visited), set via the Hyperlink text style. — [Using Text Styles](https://www.articulatesupport.com/article/Storyline-360-Using-Text-Styles)
- Hover vs. Selected: Hover shows over Selected and Visited, and the two can't normally display at once. Articulate published a tip on combining Hover and Selected states. — [community tip (search snippet)](https://community.articulate.com/blog/tips-tricks/how-to-combine-hover--selected-states-in-storyline-360/1215606)

### Inferences
- The built-in state set needs a priority resolver. Community evidence says Hover is drawn over Selected and Visited, Visited can override Selected, and Disabled and Hidden override everything else.

### Gaps
- The full built-in list believed to exist: Normal, Hover, Down, Selected, Visited, Disabled, Hidden, Drag Over, Drop Correct, Drop Incorrect, Review, plus combined built-ins such as "Hover Selected", "Down Selected", "Selected Disabled" and "Visited Selected" **[UNVERIFIED]**. The official "Built-In States" article URL returned an empty shell.
- "**Restore on mouse leave**" is believed to be a check box in the Change State trigger when the event is "user hovers over". It reverts the state on mouse-out **[UNVERIFIED]**. No fetched page confirmed it.
- Exact combination rules (for example, whether a "Hover Selected" state is chosen automatically when present) were not confirmed.
- "Multi-object states" (states of objects on another slide or layer) appear in the 3.100 JavaScript-API notes. They are not otherwise documented here. [GH #27 §6.3](https://github.com/elearningplugins/storyline-on-mac/issues/27)

---

## 6. Objects and formatting

### Takeaway
Text boxes and shapes use the "Modern Text" engine. Autofit is one of three exclusive modes, **Expand width / Expand height / Fixed size**. A Fixed size box can overflow or "Add scroll bars". These modes replaced the legacy "Do not autofit / Shrink text on overflow / Resize shape to fit text".

Text styles are Normal Text, Heading 1–4 and Hyperlink, plus custom styles that "Publish as" p / h1–h4 / blockquote. Other features:
- Merge shapes.
- Exact corner radius.
- SVG and icons.
- LaTeX equations (3.97).
- Tables.
- Zoom Region.
- Size and Position window (Ctrl+Shift+Enter).
- Grid (Shift+F9, 8 px).
- Format painter (Ctrl+Shift+C/V).

### Cited Findings

**Text and autofit**
- The autofit options are "Expand width" (no wrap, box widens), "Expand height" (wraps, box grows taller, width fixed) and "Fixed size" (dimensions locked). They are mutually exclusive. A Fixed size box offers the overflow option "**Add scroll bars**", which is recommended for accessible text. Upgraded projects default to overflow. — [Text Autofit Improvements](https://www.articulatesupport.com/article/Storyline-360-Text-Autofit-Improvements)
- An autofit indicator at the bottom right of a text box cycles through the three options. Format Shape works on multi-selected text elements. — [Text Autofit Improvements](https://www.articulatesupport.com/article/Storyline-360-Text-Autofit-Improvements)
- Release timeline for autofit:
  - 3.52.25156.0 (May 2021): introduced.
  - 3.54 (July 2021): default-off.
  - 3.55 (August 2021): overflow and scroll bar options.
  - Once enabled in a project, the improvements can't be turned off.

  — [Text Autofit Improvements](https://www.articulatesupport.com/article/Storyline-360-Text-Autofit-Improvements)
- The legacy options were "Do not autofit", "Shrink text on overflow" and "Resize shape to fit text", with Wrap text. Users report that the shrink option disappears after upgrading. — [search snippets: community thread](https://community.articulate.com/discussions/articulate-storyline/new-in-storyline-360-text-autofit-enhancements?page=2)
- Text boxes with variable text don't resize dynamically in output. — [Text Autofit Improvements](https://www.articulatesupport.com/article/Storyline-360-Text-Autofit-Improvements)
- Overflowing fixed-size text shows a scroll bar (3.107). Line spacing above 20 pt doesn't overlap (3.88). — [GH #27 §2.4, §2.14](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Fonts and text:
  - **Home > Replace Fonts** finds every use of a font and replaces all of them or one at a time (3.127).
  - The Missing Fonts window has a Replace button (3.123).
  - OTF and CJK fonts are supported.
  - RTL text (Hebrew, Arabic), including hyperlinks and variable references.

  — [GH #27 §2.6–2.10](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Variable references show their default value on the stage (3.61). Right-click a reference to swap the variable (3.67). — [GH #27 §2.16](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Text formatting shortcuts:
  - Ctrl+B / I / U: bold, italic, underline.
  - Ctrl+E / L / R: center, left, right align.
  - Ctrl+= : subscript. Ctrl+Shift+= : superscript.
  - Ctrl+Shift+> and < : font size up and down.
  - F2: selects all text in a shape.

  — [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts)
- Justified alignment exists (3.60). Bulleted and numbered lists can animate by paragraph. — [GH #27 §2.2](https://github.com/elearningplugins/storyline-on-mac/issues/27); [GH #27 comments E104/E416](https://github.com/elearningplugins/storyline-on-mac/issues/27)

**Text styles**
- The built-ins are **Normal Text**, **Heading 1–4** and **Hyperlink**. Hyperlink has normal, hover, active and visited tabs, each with Text Color and Decoration.
- Custom styles are created from Home > Text Styles > "Add Style" (Name plus a "**Publish as**" option: Normal Text `<p>`, Heading 1–4 `<h1>`–`<h4>`, Blockquote `<blockquote>`).
- Style commands: "Update style from selection", "Modify" (rename), "Reset style".
- Styles apply per paragraph. The Hyperlink style is applied automatically when a hyperlink is added.

— [Using Text Styles](https://www.articulatesupport.com/article/Storyline-360-Using-Text-Styles)
- Custom text styles can be renamed and reordered, and they apply to placeholders. — [GH #27 §2.18](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Ctrl+K** inserts a hyperlink, which is created as a trigger. Hyperlink formatting follows the Hyperlink style (fixed 3.113). — [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts); [GH #27 comment E097](https://github.com/elearningplugins/storyline-on-mac/issues/27)

**Shapes, pictures, icons, media**
- SVG insert (3.57) and SVG Tools > Replace Picture (3.60). — [GH #27 §3.1](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Rounded rectangles accept an exact corner radius (3.100), and the radius handle hides on small shapes (3.101).
- **Merge Shapes** offers Union, Combine, Fragment, Intersect and Subtract (3.100).

— [GH #27 §3.2–3.3](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Crop works on images, rotated images and illustrated characters (3.87 and 3.103). Picture effects are available. Picture Tools Format > **Zoom Picture** lets learners click to enlarge (fixed for rotated images in 3.109). — [GH #27 §3.7, §3.9](https://github.com/elearningplugins/storyline-on-mac/issues/27); [GH #27 comment E129](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- The icon library gained info, exit, chevron and X-logo icons (3.66, 3.71, 3.99). Icons are exposed as one object to accessibility tools (3.98). — [GH #27 §3.11](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Animated GIFs (3.76). AI image generation and editing (3.105 onward). — [GH #27 §3.12–3.13](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Math equations** can be inserted with LaTeX, then recoloured and given alt text (3.97). — [GH #27 §2.15](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Tables** work with Classic and Modern Text (3.91). Table text supports accessible text (3.89). — [GH #27 §2.13](https://github.com/elearningplugins/storyline-on-mac/issues/27); [GH #27 comment E345](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Captions**: Closed Captions Editor (right-click, 3.97), unique captions per video instance (3.124), export from Video Tools > Options (3.124), Export all (3.123). — [GH #27 §8.6](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Video controls include picture-in-picture (3.65). Pause-on-click can be prevented (3.110). — [GH #27 §8.3](https://github.com/elearningplugins/storyline-on-mac/issues/27)

**Layout tools**
- **Grid**: Shift+F9 shows or hides gridlines. The default grid is **8 px**.
  - Ctrl+Arrow nudges by the grid size (snap off, the default) or 1 px (snap on).
  - Ctrl+Shift+Arrow resizes by the same amounts.

  — [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts)
- Drag modifiers:
  - Shift+Drag: constrain movement or keep aspect ratio.
  - Alt+Drag: 1 px fine control.
  - Ctrl+Drag: copy, or resize from the center.
  - Ctrl+Shift+Drag: duplicate along an axis.

  — [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts)
- Guides exist, for example for snapping a motion-path end point. — [GH #27 comment E291 area](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Size and Position** window: Ctrl+Shift+Enter. Format Shape / Format Picture: Ctrl+Enter. — [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts) (Docs: [Using the Size and Position Window](https://www.articulatesupport.com/article/Storyline-360-Using-the-Size-and-Position-Window))
- Group and ungroup: Ctrl+G / Ctrl+Shift+G. **Format painter**: Ctrl+Shift+C copies formatting, Ctrl+Shift+V pastes it. Ctrl+Shift+D pastes in place. Ctrl+D duplicates. — [Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts)

**Alt text and object names**
- The alt-text box shows a character count and a 150-character tip (3.90). The media library has Alt text, Captions and Notes tabs (3.98). AI alt text (3.99 onward). The Focus Order window supports multi-select move and remove (3.63). — [GH #27 §11.2–11.5](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Object names are edited in the timeline (double-click). — [Working with the Timeline](https://www.articulatesupport.com/article/Storyline-360-Working-with-the-Timeline)

**Zoom Region**
- Insert > Zoom Region adds a rectangle with the slide's aspect ratio. Content outside it dims while you edit.
- It is resizable from the corners. After editing it shows as a dashed green outline, which doesn't appear in output.
- You can add as many as you like. Consecutive regions create a pan effect.
- A zoom region is always the topmost timeline item, and its timing and duration are set by dragging.
- Right-click > "Zoom Transition Speed": default **medium**, with an instantaneous option.
- Zoom regions work on the **base layer only**. Copy and paste works across slides (3.99).

— [Adding Zoom Regions](https://www.articulatesupport.com/article/Storyline-360-Adding-Zoom-Regions); [GH #27 §4.9](https://github.com/elearningplugins/storyline-on-mac/issues/27)

### Inferences
- A web clone can map the autofit modes to CSS: Expand width = `white-space: nowrap` with an auto-width box; Expand height = wrap with an auto-height box; Fixed size = `overflow: visible | auto`.
- Text-style "Publish as" maps directly to semantic HTML tags.

### Gaps
- Full Format Shape dialog fields were not fetched. These include Text Box internal margins, vertical alignment, columns, text direction, fill, line, shadow, reflection, glow and soft edges **[UNVERIFIED]**.
- Font embedding behaviour was not verified. Storyline is believed to embed used fonts automatically on publish, with a warning for non-embeddable fonts **[UNVERIFIED]**.
- Alignment menu options (Align Left/Center/Right/Top/Middle/Bottom, Distribute Horizontally or Vertically, Align to Slide), Rotate and Flip options, Guides creation (from rulers), and Size and Position dialog fields (size, rotation, scale %, lock aspect ratio, position X/Y from top-left) were not fetched **[UNVERIFIED]**.
- The Selection Pane does not exist as a separate panel. The timeline serves as the selection/visibility/lock list **[UNVERIFIED but consistent with timeline docs]**.

---

## 7. Undo/redo, copy/paste, import, find/replace, spell check, keyboard shortcuts

### Takeaway
The standard Ctrl shortcuts apply. Ctrl+Z / Ctrl+Y are undo and redo. F7 runs spell check. Ctrl+F opens Find. Ctrl+Alt+V is Paste Special, with options to keep or discard timing, animations and triggers. Imports include PowerPoint (works without PowerPoint installed since 3.112), other Storyline projects, Engage interactions and Excel question files. Ribbon access works through Alt + letters, and custom shortcuts come from the Quick Access Toolbar (Alt + number).

### Cited Findings
- **Full documented shortcut list** — [Using Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts):

  | Key | Action |
  |---|---|
  | Esc | Close the window |
  | F1 | Help |
  | F2 | Select text, or rename the slide or scene title |
  | F3 | Slide View |
  | F4 | Slide Master View |
  | F5 | Feedback Master View |
  | F7 | Spell check |
  | F10 | Publish |
  | F12 | Preview the project (console during preview) |
  | Shift+F9 | Gridlines |
  | Shift+F12 | Preview the scene |
  | Ctrl+F12 | Preview the slide |
  | Ctrl+Shift+F12 | Preview the selected slides or scenes |
  | Alt+F12 | 360° preview |
  | Ctrl+A / B / C / D / E / F / G / H / I / J | Select all / Bold / Copy / Duplicate / Center / Find / Group / Timeline visualization / Italic / Insert picture |
  | Ctrl+K / L / M / N / O / P / Q / R / S / T / U / V / W / X / Y / Z | Hyperlink or trigger / Left align / New slide with the same layout / New project / Open / Publish to Word / New question slide / Right align / Save / Text box / Underline / Paste / Close tab / Cut / Redo / Undo |
  | Ctrl+Tab | Cycle tabs |
  | Ctrl+Alt+V | Paste Special |
  | Ctrl+Shift+C / V | Copy / paste formatting |
  | Ctrl+Shift+D | Paste in place |
  | Ctrl+Shift+G | Ungroup |
  | Ctrl+Shift+M | Content Library slide template |
  | Ctrl+Shift+J | Content Library media |
  | Ctrl+Enter | Format dialog |
  | Ctrl+Shift+Enter | Size and Position |
  | Ctrl+Wheel | Zoom |
  | Ctrl+(Shift+)Arrow | Nudge or resize |
  | Ctrl+= / Ctrl+Shift+= | Subscript / superscript |
  | Ctrl+Shift+> / < | Font size up / down |
  | C | Cue point |
  | Space | Play or pause the timeline |
  | Backspace / Delete | Delete the object |
- The ribbon is reachable with Alt then a tab letter then a command letter (for example Alt, N, V inserts a video). Custom shortcuts: right-click a button > "Add to Quick Access Toolbar", then Alt+position number. — [Using Keyboard Shortcuts](https://www.articulatesupport.com/article/Storyline-360-Using-Keyboard-Shortcuts)
- The Keyboard Shortcuts window scrolls and lists every command (3.114). — [GH #27 §0.24](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- **Paste options** (keep or discard duration, start time, animations, triggers) (3.63). Text pasted from PowerPoint into slides and slide titles fixed (3.115–3.116). — [GH #27 §2.19, §4.4](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Imports:
  - **Import PowerPoint** works without PowerPoint installed (3.112). It keeps custom line spacing (3.127) and block-arrow shapes (3.122). PowerPoint audio imports too (3.121).
  - **Import > Storyline** brings in slides from other .story files, including ones without Modern Text (fix in 3.101).
  - Engage interactions can be exported, edited and replaced (3.86).
  - Questions can be imported from Excel.
  - Opening a Storyline 1 project is refused and an upgraded copy opens instead (3.123). Storyline 2 and 3 projects upgrade.

  — [GH #27 §0.25–0.26, §2.5, §3.6, §7.14, §8.10, §13.6–13.7](https://github.com/elearningplugins/storyline-on-mac/issues/27); [GH #27 comment E200](https://github.com/elearningplugins/storyline-on-mac/issues/27) (Docs: [Importing Slides from Other Storyline Projects](https://www.articulatesupport.com/article/Storyline-360-Importing-Slides-from-Other-Storyline-Projects))
- **Replace Fonts** (Home tab, 3.127). "Remove all unused variables" (3.118). — [GH #27 §2.6, §5.10](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- Project-file recovery for corrupt assets (3.73 and 3.84). — [GH #27 §0.27](https://github.com/elearningplugins/storyline-on-mac/issues/27); [GH #27 comment E540](https://github.com/elearningplugins/storyline-on-mac/issues/27)
- AI Chat (3.106 onward) can edit shapes, slide properties, layers, triggers and variables, and can add, rename, reorder and delete scenes and slides (3.119–3.124). This is a parity consideration, since a clone may or may not mirror it. — [GH #27 §14](https://github.com/elearningplugins/storyline-on-mac/issues/27)

### Inferences
- Undo and redo are global and multi-level (Ctrl+Z/Y). The undo depth is not documented.
- "Import from Rise" is not a Storyline import. The reverse exists: Storyline blocks inside Rise (3.103 fix). — [GH #27 §10.11](https://github.com/elearningplugins/storyline-on-mac/issues/27)

### Gaps
- Find/Replace dialog options were not fetched; the article URL returned an empty shell. Believed to be Find what / Replace with, Match case, Find whole words only, Replace / Replace All, with a search scope covering slide text **[UNVERIFIED]**.
- Spell check options (dictionary language, Ignore / Ignore All / Change / Change All / Add) were not fetched **[UNVERIFIED]**.
- Import from Quizmaker (.quiz) is believed to be supported via Import > Quizmaker **[UNVERIFIED]**. No dated release note covered it in 3.57–3.127.
- Undo-stack depth and whether undo crosses slide tabs are unknown.
