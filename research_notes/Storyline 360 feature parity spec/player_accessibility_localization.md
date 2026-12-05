# Storyline 360: Course Player, Accessibility and Localization (parity spec notes, as of 2026-11-25)

Research note: articulatesupport.com (the new home of articulate.com/support and access.articulate.com, which 301-redirect there) was readable, but only when the exact article slug was known. Several guessed slugs returned an empty shell. community.articulate.com was not used (it returns 403). Search-snippet summaries that came only from community pages are marked "(community, unverified)". "Last updated" dates are the dates shown on the support pages.

## 1. Player: Modern vs Classic, and every Player Properties tab

### Takeaway
Storyline 360 has two player styles. Modern is the default for new projects and the only one Articulate is still developing. Classic is legacy. Player Properties (Home > Player) has these ribbon sections: Features, Menu, Resources, Glossary, Colors & Effects, Text Labels and Other. You can save the setup as a reusable "Current Player" (.xml). Several modern-only features (playback speed, separate play/pause, full-screen, cover photo, background-audio toggle, collapsed sidebar, scaling) don't exist in Classic. A clone should implement Modern first.

### Cited Findings

**Player styles and switching**
- New projects default to the Modern player. Existing projects keep Classic until switched (Home > Player > Player Style drop-down > Modern), and you can switch back any time. Modern "scales to fill the browser" and gives a consistent desktop/mobile experience. (Last updated Jan 16 2026.) — [Storyline 360: The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player)
- Modern-only features include separate play/pause and seekbar toggles, a conditional seekbar, playback speed 0.25x–2x, full-screen, cover photo, a sidebar that starts collapsed, background audio toggled from the accessibility controls, and a two-colour focus indicator (Classic uses a single focus-rectangle colour). Closed-caption font size and player-feature font size can be set independently (Classic links them). Modern captions also have foreground/background colours, placement options and a text-shadow toggle. — [The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player)
- Switching a project that uses modern-only features to Classic shows a warning. Opening a modern-player project in Storyline 3 reverts it to the Classic player and default colours. — [search summary of Articulate guides](https://www.articulatesupport.com/article/Storyline-360-Choosing-Player-Features) (secondary)
- Modern quiz feedback has "modern" and "accessible" feedback styles. New projects default to modern, and the accessible style can be enabled. New projects have defaulted to accessible feedback layers (contrast and focus visibility) since Feb 2024. — [The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player); [Accessibility Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)

**Features tab** — [Storyline 360: Choosing Player Features](https://www.articulatesupport.com/article/Storyline-360-Choosing-Player-Features)
- **Menus & Controls master switch.** Turning it Off disables most features and leaves only the cover photo. Turning everything off gives a "chromeless" course with no player, so each slide needs its own navigation.
- **Built-in tabs:** Menu, Glossary, Notes and Resources. Each can be shown or hidden (checkbox), placed in the Sidebar or the Topbar, renamed (through text labels), and reordered with Up/Down buttons. They can't be deleted. Several tabs can share an area. Search requires the Menu tab.
- **Custom tabs** are topbar only. You add one with Add and configure it in a trigger wizard: Name, Alignment (Topbar Left/Right, Classic only) and Action (for example, open a lightbox slide or exit the course). They're edited with the pencil and removed with Delete.
- **Topbar placement.** Modern: topbar tabs always sit on the side opposite the sidebar and collapse into a three-dot menu on small screens. Classic: tabs can be on either side and collapse into the ☰ mobile menu on tablets and phones.
- **Per-slide:** every tab shows on every slide by default. Built-in tabs can be hidden per slide in Slide Properties.
- **Sidebar** drop-down: Left (default) or Right. "Sidebar starts collapsed" is Modern only. The sidebar appears only if a sidebar tab or the logo is enabled.
- **Title** checkbox shows the course title top-left. It defaults to the project file name, is limited to 80 characters, and changing it doesn't rename the file.
- **Logo.** Modern: max height 170 px, supports alt text, hidden on smartphones and when every sidebar tab is off. Classic: max 200 px wide × 220 px high, hidden on tablets and phones.
- **Cover photo** (Modern only): "+ Photo", alt text, and a "Fill player frame" option. A visibility checkbox on the logo and cover photo controls whether screen readers announce them. Without alt text, screen readers read the file name.
- **Player controls:**
  - Volume: lower left, desktop only.
  - Search: added to the Menu tab.
  - Captions: the CC button appears only when the current slide or layer has captions.
  - Seekbar options: "Allow user to drag seekbar", "Seekbar is read-only", and "Allow drag after completion" (the conditional seekbar). It can be shown or hidden per slide.
  - Play/Pause: a separate toggle in Modern only. Classic ties it to the seekbar.
  - Playback speed: Modern only, 0.25x–2x.
  - Accessibility controls: a gear icon. On by default for new projects and off for existing projects and saved custom players (since the Feb 2021 update).
  - Full-screen: Modern only.
- **Navigation buttons** are added to every slide automatically. Content slides get Previous/Next and question slides get Submit. They can be shown or hidden per slide. In Modern they can be icon, text or both, but desktop always shows text and tablets/phones always show icons. — [Choosing Player Features](https://www.articulatesupport.com/article/Storyline-360-Choosing-Player-Features); [The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player)
- **Saving:** OK saves to the project. Current Player > Save stores the setup for reuse in other projects. — [Choosing Player Features](https://www.articulatesupport.com/article/Storyline-360-Choosing-Player-Features)

**Modern seekbar, sidebar and layout behaviour** — [The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player)
- The seekbar runs along the bottom. On landscape smartphones it becomes a ring around the play/pause button, and turns into a line when the slide is paused or finished.
- The sidebar can start collapsed and collapses automatically on small screens. Classic is always expanded on desktop and always collapsed on mobile.
- Tablets and phones use the responsive mobile player behind the ☰ menu icon.

**Menu tab** — [Storyline 360: Customizing the Menu](https://www.articulatesupport.com/article/Storyline-360-Customizing-the-Menu) (last updated Jan 16 2026)
- The menu is auto-generated from scene and slide titles. Entries can be renamed without changing slide titles. Reordering (drag or arrows) changes only how the menu looks, not navigation order, which triggers control.
- Buttons:
  - New heading: a static title.
  - Left/Right arrows: promote or demote to create levels. Published output shows a triangle to collapse or expand, except in the Classic mobile player.
  - Delete heading: removes an entry. The slide stays in the course, and you choose whether to keep or remove child items.
  - Insert from project.
  - Reset from story: restores titles, removes indents and added headings, and restores removed items.
- A question draw appears as a single entry ("Draw from Question Bank 1"). Its gear option "Show Slide Draw Contents" lists each drawn slide.
- Levels start expanded. Clicking a level's triangle in the editor makes it start collapsed.
- **Additional Options (gear):**
  - Wrap long menu item titles
  - Show tooltip on hover
  - Number entries in the menu automatically
  - Auto-collapse menu as learner progresses
  - Navigation Restrictions:
    - Free: any slide, any order.
    - Restricted: the current slide and previously viewed slides, but no jumping ahead.
    - Locked: the menu is a guide only, with no menu navigation.
  - Restrict Next/Previous buttons (with Restricted).
  - Lock Next/Previous buttons (with Locked).
  - Triggers can override restrictions per slide.
- The Menu tab label is renamed through Text Labels.

**Resources and Glossary tabs**
- The Resources tab holds file attachments, URLs or both. — [Choosing Player Features](https://www.articulatesupport.com/article/Storyline-360-Choosing-Player-Features)
- Language-specific resource links and files were added in a localized project on May 12 2026 (build 3.117.36909.0). Resource-tab link and file icons were made to meet contrast requirements on Mar 17 2026. — [Storyline 360 Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Linked or attached resources (for example PDFs) are not translated by Localization. — [Articulate Localization FAQs](https://www.articulatesupport.com/article/Articulate-360-FAQs-Articulate-Localization)

**Colors & Effects** — [The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player); [Modern Player Accessible Contrast](https://www.articulatesupport.com/article/Storyline-360-Modern-Player-Accessible-Contrast)
- Modern has built-in Light and Dark themes that meet WCAG AA contrast by default. Alternatively you can set a custom background and accent colour, with the default accent choices drawn from the theme colours.
- The accent colour is used for the current slide in the menu, the selected sidebar tab indicator, seekbar progress, the volume controller, and the underline on the CC button when captions are on.
- With "Lock player size", a custom page background colour can be set. From Jun 17 2025 it can also be set when the player is scaled to fill. "Player background color" was renamed "custom background color" in Apr 2025. — [The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player); [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Classic player colours must be set manually and should reach 4.5:1 contrast. Classic uses per-element colour schemes for the base frame, menu, buttons, Glossary and Notes panels, and so on. — [The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player); [Storyline Player Colors PDF](https://cdn.articulate.com/assets/kb/sl1/StorylinePlayerColors.pdf) (legacy SL1 reference)

**Text Labels** — [Storyline 360: Customizing the Text Labels](https://www.articulatesupport.com/article/Storyline-360-Customizing-the-Text-Labels) (last updated Mar 4 2026)
- Text labels control the default text for buttons, messages, screen-reader instructions and the other player strings. You type replacements in the "Custom Text" column, and "Update Preview" refreshes the preview. Variable tokens such as `%count%`/`%total%` must be kept.
- A Language drop-down offers 84 built-in entries, including regional variants such as French (Canada/France), Portuguese (Brazil/Portugal), Spanish (Mexico) and Chinese (Simplified, China / Traditional). Nine languages were added Sep 23 2025: Khmer, Lao, Luxembourgish, Maori, Nepali, Nyanja, Samoan, Tetum and Tigrinya. Custom label sets are listed above the built-in ones. — [Text Labels](https://www.articulatesupport.com/article/Storyline-360-Customizing-the-Text-Labels); [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Label sets are saved and loaded as .xml files. A set saved outside the default folder must be loaded with the Load (folder) button. A spreadsheet of all labels (sl360-text-labels.xlsx) can be downloaded for translators.
- The chosen label language sets the language code written into story.html for screen readers.

**Other tab: browser and player size, launch window, resume** — [Changing the Browser Settings and Player Size](https://www.articulatesupport.com/article/Storyline-360-Changing-the-Browser-Settings-and-Player-Size) (Jan 16 2026); [Changing the Resume Behavior](https://www.articulatesupport.com/article/Storyline-360-Changing-the-Resume-Behavior) (Jan 16 2026)
- **Modern player size:**
  - "Scale player to fill browser" (default): no white space.
  - "Lock player size": slide size plus the frame, whatever the browser size.
  - "Lock player size to fit browser": scales while keeping the aspect ratio, so some white space shows.
  - The lock and fit-to-browser options were added Apr 29 2025. — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- **Classic player size:** "Lock player size" or "Lock player size to fit browser". Older wording, "Lock player at optimal size", appears in community and search snippets.
- **Space the player adds (useful for a layout clone):**
  - Frame: +20 px width and height.
  - Title: +23 px height.
  - Topbar tabs: +24 px height.
  - Volume/CC/play-pause/seekbar/nav buttons: +51 px height.
  - Sidebar: +240 px width.
  - Maximum: +260 px width and +118 px height.
- **Launch:**
  - "Launch player in new window (creates launch page)" produces launcher.html.
  - "Display window with no browser controls".
  - "Allow learners to resize browser".
  - "Browser Size": slide size or full screen on desktop.
  - Mobile always fills the screen, and none of the window options apply to tablets or phones.
- **Resume, "On restart":** "Prompt to resume", "Always resume" or "Never resume". The prompt wording comes from the text labels. Courses always restart when published to Review 360 or embedded in Rise 360.
- **Text reading direction:** the "Text is read from" drop-down (Left to Right / Right to Left) under Other turns on RTL for player features. — search summary of an Articulate guide (snippet only; full article not fetched)

**Lightbox and video player options**
- A custom tab action can open a lightbox slide. — [Choosing Player Features](https://www.articulatesupport.com/article/Storyline-360-Choosing-Player-Features)
- Feb 3 2026: a video setting stops accidental pausing from clicks or taps. Jul 21 2026: a 9:16 (1080×1920) slide-size preset for mobile projects was added. — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)

### Inferences
- A parity clone needs a `player.json`-style schema with:
  - style (modern | classic)
  - tabs[] (id, type builtin|custom, area sidebar|topbar, side, visible, label, action, per-slide hide)
  - sidebar {side, startCollapsed}
  - title, logo {src, alt, srVisible}, coverPhoto {src, alt, fill}
  - controls {volume, search, captions, seekbar {mode: drag|readonly|dragAfterCompletion}, playPause, speed, a11yControls, fullscreen}
  - menu tree {label, level, collapsedDefault, slideRef|heading} plus options {wrap, tooltip, autoNumber, autoCollapse, restriction free|restricted|locked, restrictNav}
  - colors {theme light|dark|custom, accent, bg}
  - labels {lang, overrides}
  - size {scaleFill|lock|lockFit}, launch {newWindow, noControls, resizable, browserSize}, resume {prompt|always|never}, textDirection ltr|rtl
- The per-slide override layer (hide tabs, seekbar and nav buttons per slide) is a separate model attached to each slide.

### Gaps
- "Player fonts / custom fonts added 2023": no official doc confirming a player-font picker or a 2023 custom-font feature. Search found only community reports of a player font set in the modern player (for example, Proxima Nova rendering italic) and that published fonts are WOFF, with variable fonts and Type 1 fonts not supported ([Variable Fonts Aren't Supported](https://access.articulate.com/support/article/Storyline-360-Variable-Fonts-Aren-t-Supported)). Unverified.
- "Mobile options" on the Other tab (allow mobile rotation, show/hide mobile player controls, swipe navigation): not confirmed. The only official mobile control found is the orientation restriction, under the gear on the responsive-preview toolbar, with separate Tablets and Phones drop-downs. It is ignored in Review 360 and in Rise Storyline blocks ([Restricting Which Mobile Device Orientations Learners Can Use](https://www.articulatesupport.com/article/Storyline-360-Restricting-Which-Mobile-Device-Orientations-Learners-Can-Use), Jan 16 2026). The exact orientation values weren't listed. Swipe navigation is unverified.
- The Colors & Effects and Glossary authoring dialogs (field list, import of glossary terms) were not fetched: the slugs I guessed returned empty pages. The default accent colour is unknown.
- I didn't see a "Hide player controls" or "bottom bar" option by those names. The closest are "Menus & Controls: Off" and per-slide hiding.

## 2. Responsive and mobile playback, mobile app, browser support

### Takeaway
Published output is HTML5 only. The Modern player is fully responsive on desktop, tablet and phone. Supported browsers are the latest Edge, Chrome, Firefox and Safari, plus iOS/iPadOS Safari and Chrome, and Android 6+ Chrome. I found no current official mention of the Articulate Mobile Player app.

### Cited Findings
- **Browsers for viewing published courses:**
  - Windows: Edge (Chromium), Chrome and Firefox, latest versions.
  - Mac: Safari, Chrome and Firefox, latest versions.
  - Mobile: Safari on iOS/iPadOS, Chrome on iOS/iPadOS, and Chrome on Android OS 6 or later.
  - Screen readers: NVDA, JAWS, Narrator and Magnifier (Windows); VoiceOver (Mac, iOS, iPadOS); TalkBack (Android).
  - Last updated Oct 23 2026. — [System Requirements for Storyline 360](https://www.articulatesupport.com/article/System-Requirements-for-Articulate-Storyline-360)
- All Modern player features work on desktop and mobile. Some Classic features don't work on mobile. — [The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player)
- The responsive mobile player "moves out of the way to maximize screen space". Orientation can be restricted per device class (Tablets and Phones drop-downs). — [Restricting Mobile Orientations](https://www.articulatesupport.com/article/Storyline-360-Restricting-Which-Mobile-Device-Orientations-Learners-Can-Use)
- Pinch-to-zoom is always available on mobile. Zoom to Fit appears only on laptop or desktop. — [Adjustable Accessibility Settings](https://www.articulatesupport.com/article/Storyline-360-Adjustable-Accessibility-Settings)
- Smartphones hide the logo. Mobile nav buttons show icons only. — [The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player)

### Inferences
- The clone needs three breakpoints (desktop, tablet, phone) with distinct chrome: sidebar collapse, three-dot topbar overflow, the ring seekbar on landscape phones, and icon-only nav buttons.

### Gaps
- Articulate Mobile Player app status (discontinued or not) is unverified. It isn't mentioned on the current System Requirements page, which suggests it is no longer a supported viewing path.
- Exact breakpoint widths for the Modern player aren't documented in the sources I found.

## 3. Accessibility

### Takeaway
The published output targets WCAG 2.x AA. The Sep 24 2026 ACR (VPAT 2.5 INT, build 3.126.38052.0) reports the following as not fully supported:
- Partially Supports: 2.1.1 Keyboard (drag-and-drop) and 1.4.13 Content on Hover or Focus.
- Does Not Support: 2.5.7 Dragging Movements, 1.3.5 Identify Input Purpose and 3.1.2 Language of Parts.

Authoring has an Accessibility Checker (May 2025), AI alt text (Apr 2025), AI captions (May 2025), learner accessibility controls (zoom to fit, accessible text, keyboard shortcuts, background audio) and 11 Ctrl+Alt player shortcuts. Authors can't yet customize the player tab order or focus styles; both are listed as planned gaps.

### Cited Findings

**Learner accessibility controls (gear menu)** — [Adjustable Accessibility Settings](https://www.articulatesupport.com/article/Storyline-360-Adjustable-Accessibility-Settings) (Jan 16 2026)
- **Zoom to fit** (Modern, desktop only, off by default): learners use browser zoom to enlarge slides. Authors can default it on with the `Player.ZoomToFit` variable.
- **Accessible text** (off by default): switches from high-fidelity SVG text to accessible HTML text, so learner stylesheets and extensions can change the font, size and spacing. It requires Modern Text (Design > Fonts > Use Modern Text). Authors can default it on with `Player.AccessibleText`.
- **Keyboard shortcuts** (desktop, on by default): learners can turn them off.
- **Background audio** (shown only if the course has background audio, on by default).
- **Full-screen:** an author checkbox.

**Player keyboard shortcuts** (work wherever focus is; Shift+? opens the list, and Shift+?, Esc or X closes it) — [Accessible Player Controls](https://www.articulatesupport.com/article/Storyline-360-Accessible-Player-Controls) (Jan 16 2026)

| Action | Shortcut |
|---|---|
| Zoom to fit | Ctrl+Alt+Z |
| Accessible text | Ctrl+Alt+T |
| Mute/unmute | Ctrl+Alt+M |
| Closed captions | Ctrl+Alt+C |
| Replay slide | Ctrl+Alt+R |
| Play/pause | Ctrl+Alt+P |
| Previous slide | Ctrl+Alt+, |
| Next slide | Ctrl+Alt+. |
| Submit | Ctrl+Alt+S |
| Full-screen | Ctrl+Alt+F |
| Background audio | Ctrl+Alt+A |

- Known gap: Ctrl+Alt+P doesn't control audio on lightbox slides. — [Accessibility Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)

**Focus indicator and contrast**
- The Modern focus indicator uses two colours, one light and one dark, so it shows on any background. Classic uses one colour. — [The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player)
- Modern player controls meet the WCAG 2.2 minimum target size (Jan 2024). — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)
- Player controls, resources and glossary stay usable at up to 400% zoom (Aug 19 2025). — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Authors can't customize keyboard focus styles. This is a planned gap (WCAG 1.4.13). — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)

**Screen-reader model and author controls**
- Mar 2025: a "Set focus" trigger was added, icons are exposed as single accessible objects, and objects removed from the focus order are hidden from keyboard and screen-reader users (May 2024). Custom focus order is honoured for web objects (Mar 2024) and for text-entry fields in preview (May 2026). — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)
- Apr 14 2026: a timeline toggle controls which objects are visible to screen readers. — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Nov 10 2026: slide and feedback master title placeholders default to Heading 1 in new projects, so titles are announced as headings. — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Jun 17 2025: the player label for the sidebar menu landmark can be customized. Jun 2025: the sidebar has an accessible name. Sep 2025: the search landmark is hidden when search is visually hidden. — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History); [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)
- Tables are recognized by screen readers (Jul 2024), and table text supports accessible text (Jun 2024). Lists in Notes use semantic markup (Sep 2025). — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)
- Aug 19 2025: richer screen-reader context for multiple choice, drop-down, math equations and the seekbar. Jul 22 2025: Windows Narrator and Magnifier officially supported. Feb 17 2026: the Likert scale is screen-reader and keyboard accessible. — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Players announce the slide title and state when a selected menu slide gets focus, and announce Zoom to Fit and Accessible Text changes (Dec 2025). Search results are announced and focus moves to them (Jul 2025). — [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)

**Alt text, AI alt text and the Accessibility Checker**
- AI alt text:
  - Apr 29 2025: AI-generated alt text for slide objects.
  - Dec 2 2025: cover-photo alt text.
  - Dec 16 2025: bulk generation for all assets.
  - Jan 6 2026: manage suggestions from Size and Position or the media library; pending suggestions persist.
  - Mar 17 2026: suggestions generated automatically when assets are imported.
  - — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- **Accessibility Checker** (May 27 2025, build 3.100) — [Improving Experiences With the Accessibility Checker](https://www.articulatesupport.com/article/Storyline-360-Improving-Experiences-With-the-Accessibility-Checker) (updated Apr 1 2026):
  - Opens from the View tab or the "Accessibility Issues" status-bar item.
  - Scans automatically on open and edit, with Refresh for an on-demand scan.
  - Two views: Summary (tiles by WCAG criterion and complexity) and All Issues (impact, WCAG link, fix guidance).
  - Filter and Sort (by status, level, issue name or instance count). Skip all instances and Show skipped.
  - Fix types: "Fix in one click" ("Fix it for me", for example enabling playback speed), "Fix with AI" (alt text, captions) and "Manual Fix".
  - Coverage: up to 15 automatically testable WCAG criteria and 24 issues.
  - Publishing warns about unresolved issues (skipped issues excluded).
  - The pane can Redock, Pin or Undock.
  - Projects with skipped issues can't open in older versions.
  - Later updates: faster scans and sort options (Jul 2025), scene thumbnails (Sep 2025), an icon for pending AI alt text (Jan 2026), and the alt-text length warning now triggers only at 151+ characters (Sep 29 2026). — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- May 27 2025: an accessibility-compliant starter template. — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)

**Closed captions**
- Modern caption styling: font size separate from player text, foreground and background colours, placement, and a text-shadow toggle (Oct 21 2025). — [The Modern Player](https://www.articulatesupport.com/article/Storyline-360-Modern-Player); [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- AI caption generation:
  - May 27 2025: introduced.
  - Oct 2025: generated on import.
  - Dec 2025: generated after recording, or in bulk.
  - Feb 2026: from AI Chat.
  - Aug 2026: export of all captions, and export from Video Tools.
  - Sep 2026: captions update when TTS narration is edited.
  - — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History); [Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)
- The ACR says learners can't adjust caption appearance in the published player (EN 301 549 7.1.4, Partially Supports), and there are no separate audio-description controls (7.3). — [Storyline 360 ACR/VPAT](https://www.articulate.com/about/accessibility/storyline-360-accessibility-conformance-report-vpat/)

**Conformance (ACR/VPAT)** — [Storyline 360 Accessibility Conformance Report](https://www.articulate.com/about/accessibility/storyline-360-accessibility-conformance-report-vpat/)
- Dated Sep 24 2026 for build 3.126.38052.0, on the VPAT 2.5 INT template. It covers WCAG 2.0/2.1/2.2 A/AA/AAA, Section 508 and EN 301 549 V3.1.1/V3.2.1, for published learner output only.
- Not fully supported:
  - 2.1.1 Keyboard: Partially. Drag-and-drop isn't keyboard accessible.
  - 1.4.13: Partially. Some hover states can't be dismissed, and Likert tooltips aren't hoverable.
  - 2.5.7 Dragging Movements: Does Not Support.
  - 1.3.5 Identify Input Purpose: Does Not Support.
  - 3.1.2 Language of Parts: Does Not Support. Only one course language can be set.
  - 2.1.3 (AAA): Partially.
  - 302.7 / 4.2.7: Partially.
- 1.4.10 Reflow is marked "Supports", but the remarks say content doesn't reflow (a two-dimensional content exception).
- Testing covered Windows, macOS, iOS and Android; Chrome, Edge, Firefox and Safari; and JAWS, NVDA, Narrator, Magnifier, VoiceOver and TalkBack. Usability testing was done with assistive-technology users through Fable.

**Maturity Plan open gaps (all "Planned"; page updated Nov 13 2026), selected items most relevant to a clone** — [Storyline 360 Accessibility Maturity Plan](https://www.articulate.com/about/accessibility/storyline-360-accessibility-maturity-plan)
- Drag-and-drop lacks full keyboard access (matching, sequence, ranking, freeform). The workaround is a downloadable "Accessible Drag-and-Drop Chat Interaction".
- Authors can't customize the player tab order (2.4.3).
- No multiple languages in one course, including multiple caption languages (3.1.2).
- Sliders lack meaningful value labels, and new sliders can be announced with the wrong number (4.1.2).
- Closing a layer returns focus to the start of the base layer, not the trigger (2.4.3). There's no announcement on a base-to-layer change (4.1.3). Hidden layers are read (1.3.2).
- No built-in video transcript button in the Modern player. GIFs can't be paused. Hyperlink states rely on colour alone. Layers can't have their own notes. There's no input-purpose declaration.
- Focus order skips objects that have only right-click, click-outside or hover triggers.
- 360° image marker colours can't be changed (1.4.3).
- 30 gaps in total. The full table, with WCAG criteria and workarounds, is on the page.

### Inferences
- An accessible-by-default clone could beat Storyline on several planned gaps: semantic HTML text by default (no SVG/accessible-text toggle), lang attributes per element (3.1.2), keyboard drag-and-drop, slider aria-valuetext, focus returning to the trigger, layer-change live regions, and customizable focus styles.
- Parity still requires the gear menu, the Ctrl+Alt shortcut map, the Shift+? help dialog, and the `Player.ZoomToFit` and `Player.AccessibleText` variables.

### Gaps
- The list of the checker's 15 criteria and 24 issues is in a separate "covered issues" article I didn't fetch.
- I didn't fetch official docs for the slide-object Focus Order (custom tab order) dialog, the object "visible to accessibility tools" checkbox, text heading styles (H1–H6 paragraph styles) or the table accessibility UI. The changelog and maturity-plan entries above confirm these exist, but not their exact UI.
- Accessible slider and dial: no doc fetched beyond the open gaps above.
- Landmarks: only the sidebar-menu and search landmarks are documented. A full landmark map of the published player is unverified.
- "High contrast" as a learner option: not found. It doesn't appear among the gear-menu options.

## 4. Localization

### Takeaway
There are two systems:
1. Legacy manual translation: File > Localization > XLIFF/Word Translation export and import, one project copy per language.
2. Articulate Localization (launched Apr 8 2025): AI translation (DeepL by default, AWS or Google Cloud fallback) into 80+ languages, with every language stored in one multi-language .story file.

Localization supports:
- Language-specific media without triggers (audio Jul 2025, video Jun 2026)
- Language-specific resources (May 2026)
- Per-language object timing (beta, Mar 10 2026)
- One-click resizing of text boxes or font size for overflow (May 12 2026)
- TTS translation (beta, Dec 2025)
- Validation in Review 360

Published output is either one package with a launch-time language picker or a package per language.

### Cited Findings

**Manual translation (XLIFF/Word)** — [Storyline 360: Manually Translating Courses](https://www.articulatesupport.com/article/Storyline-360-Translating-Courses) (Oct 9 2026)
- File > Localization > XLIFF/Word Translation > Export.
  - XLIFF: choose the source language and XLIFF version 1.2 or 2.0.
  - Word (.docx): "Include slide thumbnails for reference" and "Export as a single table" (for CAT tools). Enhanced Word translation has been the default since Feb 2021. Bold, italic, underline, strikethrough, superscript and subscript survive a round-trip (since Jun 2021).
  - Only the "Translation" column should be edited.
- Import: copy the project, then File > Localization > XLIFF/Word Translation > Import > OK.
- Not covered by export: closed captions (translate and import separately), trigger conditions, player text labels and variable names. Variable values are exported but result-slide variable references must not be translated.
- Articulate recommends XLIFF over Word for bulleted or numbered lists or custom paragraph spacing. — [Use XLIFF Translation If Your Project Has Lists or Custom Paragraph Spacing](https://access.articulate.com/support/article/Storyline-and-Studio-Use-XLIFF-Translation-If-Your-Project-Has-Lists-or-Custom-Paragraph-Spacing)
- Multi-language (Articulate Localization) projects can't export or import XLIFF or Word after translation. An HTML import/export workflow is in development, and there's no TMS integration yet. — [Articulate Localization FAQs](https://www.articulatesupport.com/article/Articulate-360-FAQs-Articulate-Localization) (Nov 16 2026)

**Articulate Localization (multi-language projects)** — [Articulate Localization FAQs](https://www.articulatesupport.com/article/Articulate-360-FAQs-Articulate-Localization)
- 80+ languages. The launch release notes (Apr 8 2025) said 70+. — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Engines: DeepL by default, AWS or Google Cloud for languages DeepL doesn't cover.
- Formality: Formal, Informal or Automatic (default), where the language supports it.
- Glossaries: up to 15 per subscription (multiple glossaries since Aug 19 2025), 10 MB per file, entries under 200 bytes.
- Translation memory is "being evaluated".
- **Translated:** course text, customized alt text, closed captions and Storyline TTS narration (TTS translation was beta Dec 2 2025).
- **Not translated:** text in images or video, external embedded media and attached resources.
- All languages live in one project and share everything except text. Edits to a slide apply to every language. Per-language options:
  - Swap images, video and audio.
  - Language-specific player resources.
  - Language trigger conditions, for example to show a layer per language.
  - Save one language as a separate file, which breaks the link to the source.
- Deleting all target languages turns the file back into a normal project.
- Requires build 3.125.37980.0+ for credit-based translation.
- Cost: 2 credits per source character per target language, about $0.05 per word per language.
- Since May 27 2026, projects can be localized under an Articulate 360 AI subscription, but publishing needs a paid Localization plan. — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Learner language switching:
  - In an LMS, progress must be reset first. Prompt-to-resume lets a learner choose Restart and then pick a different language.
  - Reach 360 picks the language from the learner's profile, allows switching without losing progress, and aggregates question reporting across languages.
- Validators review translations in Review 360, where edits come back as suggestions the author accepts or rejects. — search summary of [Articulate Localization](https://www.articulate.com/features/localization/) (vendor marketing)
- A language variable lets authors show different content per language. — search summary (community, unverified)

**Dated Localization additions** — [Storyline 360 Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)

| Date | Change |
|---|---|
| Apr 8 2025 | Launch |
| Jul 22 2025 | Localized audio without triggers |
| Aug 19 2025 | Multiple glossaries |
| Dec 2 2025 | TTS and AI narration translation (beta) |
| Mar 10 2026 | Fine-tune object timings per language (beta), marketed as "Localizable Timelines" ([Q1 2026 release](https://www.articulate.com/blog/articulate-feature-release-whats-new-in-q1-2026/)) |
| Mar 31 2026 | Sample multi-language project |
| May 12 2026 | Language-specific Resources links and files; one-click fix for layout issues by resizing text boxes or adjusting font size (likely the "Quick Layout Adjustments" in the brief; that exact name is unverified) |
| Jun 9 2026 | Per-language videos without triggers |
| Nov 10 2026 | AI Chat answers questions about translations and opens the Translate Course window |

- A "Layout Issue Finder" under File > Localization finds overflow across slides. Users report that "Shrink text on overflow" is unreliable on translated languages. — search summaries (community, unverified); [Text Autofit Improvements](https://access.articulate.com/support/article/Storyline-360-Text-Autofit-Improvements)

**Publishing multi-language projects** — [Publish Multi-Language Storyline Projects](https://www.articulatesupport.com/article/Articulate-Localization-Publish-Multi-Language-Storyline-Projects) (Sep 10 2026)
- A Language drop-down in Publish selects all languages or a subset. A globe icon edits the per-language Title.
- Output options:
  - Reach 360: one training containing all languages.
  - LMS/Web single package: learners choose a language at launch.
  - LMS/Web separate packages: a folder per language.
  - Video and Word: one file per language.
- Learner language reported to the LMS:
  - AICC: `cmi.learner_preference.language`
  - SCORM 1.2: `cmi.student_preference.language` (optional in 1.2)
  - SCORM 2004: `cmi.learner_preference.language`
  - xAPI and cmi5: `context.language`

**Player text, RTL and scripts**
- Player text labels come in 84 built-in languages. The label language sets the story.html `lang` code. — [Text Labels](https://www.articulatesupport.com/article/Storyline-360-Customizing-the-Text-Labels)
- RTL for the player: Player > Other > "Text is read from" > Right to Left (for Hebrew, Arabic and so on). — search summary of Articulate guide (snippet)
- A past build (3.33.20697.0) fixed reversed variable references in RTL text. Community users still report RTL bugs, such as scrambled word order in mixed Arabic and English text. — search summaries (community, unverified)
- AI voiceovers support 90+ languages with the v4 model (Oct 15 2026). — [Version History](https://www.articulatesupport.com/article/Articulate-Storyline-360-Version-History)
- Only one language per course can be declared for screen readers. Per-object `lang` isn't supported (ACR 3.1.2 "Does Not Support"). — [ACR/VPAT](https://www.articulate.com/about/accessibility/storyline-360-accessibility-conformance-report-vpat/)

### Inferences
- Sources conflict. The Maturity Plan still lists "No multiple language options in one course" as a planned gap, yet Localization ships multi-language projects and a launch-time language picker. The most likely reading is that the gap is about multiple languages *simultaneously within one course experience* (language of parts, several caption tracks at once), not separate language versions.
- A clone data model would be: project → languages[] with source/target, per-language string table keyed by object ID, optional per-language media and timing overrides, per-language resources and title, and language conditions in triggers. A publish step would emit either a language picker plus all variants or one package per language, and set `lang`/`dir` on the root and ideally on parts.

### Gaps
- The main "Create Multi-Language Projects in Storyline 360" article couldn't be fetched (empty shell), so these UI details are unverified: authoring language-switch control, add/remove language dialog, per-language timing UI and the RTL handling inside Localization.
- Whether the single-package language picker can be customized or skipped is unverified. Community reports say no default language can be set.
- Non-Latin font handling (fallback fonts, CJK/Arabic font embedding) isn't documented in the pages I fetched.
- Whether player text labels are translated automatically by Localization isn't stated in the FAQ.
