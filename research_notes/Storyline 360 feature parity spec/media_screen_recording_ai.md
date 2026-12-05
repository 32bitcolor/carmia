# Storyline 360: Media, Screen Recording and AI Assistant (parity notes, as of 2026-11-25)

Research method: Articulate's own support articles (articulatesupport.com), the AI Assistant Version History changelog, and Articulate's quarterly "What's New" blog posts for 2026. community.articulate.com was not fetched because it returns HTTP 403. Some articulatesupport.com URLs I tried (Storyline-360-Version-History, Storyline-360-Text-to-Speech, Storyline-360-Mouse-Cursors) gave back an empty shell or "No articles found", so a few topics depend on adjacent articles or are listed under Gaps. Anything marked **[UNVERIFIED]** comes from prior product knowledge and was not confirmed by a source fetched in this session.

## Audio: recording, editor, import, timeline, background audio, playback options, cue points

### Takeaway
Storyline's audio feature set is: import (8 formats), mic recording, TTS, a destructive waveform editor (cut, copy, paste, delete, crop, silence, volume, zoom, import or record over a selection), per-clip volume and compression, and a project-level background-audio playlist that triggers and variables can control. The audio editor articles I fetched do not mention fade in/out or noise reduction.

### Cited Findings
**Import and insertion**
- Audio import formats: AAC, AIF, AIFF, M4A, MP3, OGG, WAV, WMA. Entry points: Insert > Audio > Audio from File, or Media Library; drag-and-drop onto a slide; Form View uses the Question tab. If an imported file has no captions, AI Assistant offers to generate them. — [Adding Audio](https://www.articulatesupport.com/article/Storyline-360-Adding-Audio)
- Record Mic (Insert > Audio > Record Mic) opens the "Record Microphone" window. It has a **Narration Script** button that shows the slide notes, Record, Stop recording, Play/Pause, Rewind, Delete, **Import audio file**, **Edit audio** and **Save**. Default speaker, microphone and recording volume are set under Insert > Audio > Options. — [Adding Audio](https://www.articulatesupport.com/article/Storyline-360-Adding-Audio)

**Audio editor** (opened by double-clicking the timeline track, right-click > Edit Audio, or right-clicking the slide's audio icon > Audio Editor) — [Editing Audio](https://www.articulatesupport.com/article/Storyline-360-Editing-Audio)
- Preview: play/pause and stop at lower left, or right-click the waveform > Play. Selecting a range previews only that range.
- Record: inserts at the playhead, records over a selection, or with Ctrl+A re-records the whole waveform. It reuses the Record Microphone window (re-record, delete take, or switch to import before Save). Narration can also be recorded from the Media Library.
- Import: the ribbon Import button inserts at the playhead, replaces a selection, or replaces everything after Ctrl+A.
- Export: File > Export. Save as type is MP3, WAV, or WAV and MP3.
- Cut/Copy (Ctrl+X/C, ribbon, or context menu) and Paste (Ctrl+V) at the clicked point.
- **Delete** removes the selection. **Crop** keeps the selection and removes the rest.
- **Silence**: inserts N seconds at the clicked point (prompts for seconds). With a selection, the selection is replaced by silence and no prompt appears.
- **Volume**: ribbon slider, applied to the whole waveform or a selection.
- Zoom: mouse wheel, zoom slider at lower right, **Zoom Selection**, **Show All**.
- Undo/Redo at upper left, **Save & Close**, and X to close without saving.
- Course-wide loudness consistency (normalization) is a publish-time quality setting, not an editor tool. The article does not mention fade or noise-reduction tools.

**Audio Tools—Options tab** — [Using the Audio Tools](https://www.articulatesupport.com/article/Storyline-360-Using-the-Audio-Tools)
- Preview; Text-to-Speech (reopens the TTS window to change language, voice or script, or to generate captions); **Audio Volume**: Low (50%), Medium (default, 100%), High (150%), Mute; Audio Editor; **Replace Audio** (from file, media library, mic or TTS); **Export Audio** (MP3, WAV, or both); **Compression**: None or Automatic (only MP3 can be left uncompressed); Audio Options (devices) from the group dialog launcher; Add Captions/Edit Captions plus Import, Export and Delete for caption files.

**Background audio** — [Adding Audio](https://www.articulatesupport.com/article/Storyline-360-Adding-Audio)
- Insert > Audio > Background Audio > **Create Playlist**, then add files with +. Learners can toggle background audio on or off in the player. Triggers play, pause or stop the playlist per slide, with optional conditions. Variable `Player.BackgroundAudioVolume` sets volume as a percentage. **"Lower background audio volume when slide audio plays"** (ducking) is on by default.
- Cross-slide behaviour: if background audio was paused or stopped and the learner jumps to another slide, it stays off there unless a trigger restarts it when that slide's timeline starts.

### Inferences
- A clone needs: a waveform editor with range selection and destructive operations (cut, copy, paste, delete, crop, insert or replace silence, gain on a range, insert recording or file at the playhead or over a selection, zoom), MP3/WAV export, a per-clip volume preset (50/100/150%/mute), a per-clip compression flag, a playlist-based background track with ducking and a volume variable, and learner toggles.
- Audio clips sit on the slide timeline like any object (start time, duration). Sync to cue points works through Storyline's general timeline cue points and markers; the audio articles did not describe a dedicated audio-specific cue system.

### Gaps
- **Fade in/out**: no fetched article lists audio fade options. [UNVERIFIED] Storyline does not have per-clip fade controls in the timeline or Audio Tools. Users approximate fades in the editor with volume changes on a range.
- **Noise reduction**: not mentioned in any fetched article. Assume absent [UNVERIFIED].
- **Start options** (automatically, when clicked, by trigger), loop, and hide audio icon: not in the fetched articles. [UNVERIFIED] Slide audio starts with the timeline by default and can be started with triggers (Play/Pause/Stop media).
- **Date background audio was added**: the brief says 2021. Not confirmed by a fetched source (version history page did not render).
- Cue-point/marker workflow (create cue points with "C" during playback; "align to cue point"): [UNVERIFIED], not fetched.
- Max recording length and file size limits are not documented in the fetched pages.

## Text-to-speech: voices, SSML/pronunciation, languages, slide notes, editing, AI sound effects

### Takeaway
Two TTS systems coexist. Classic TTS has standard and neural voices (Amazon Polly-style, SSML-capable, 10,000-character limit). AI Assistant TTS uses ElevenLabs voices: a model choice (v3, then v4 default from Oct 2026, with 90+ languages), a 5,000-character script limit, speed control, a voice library with favourites and community voices, project-wide voice replacement, and captions generated with the audio. AI sound effects are prompt-generated clips of 0.5–22 s, four variants per run.

### Cited Findings
**Classic TTS** — [Converting Text to Speech](https://www.articulatesupport.com/article/Storyline-360-Converting-Text-to-Speech) (updated Apr 24, 2026)
- Standard voices give "clear, reliable narration": about 59 voice entries across 28 language variants. Neural voices give "more natural, realistic narration": about 62 entries across 35 language variants. Some names appear in both lists.
- Limits: up to 10,000 characters per conversion; with SSML, 3,000 characters of text plus 3,000 characters of SSML tags. Longer scripts are split into clips placed back to back on the timeline.
- Pronunciation tips: spell out abbreviations, respell phonetically or hyphenate ("Articu-late"), and use commas or semicolons for short pauses. For long pauses, insert silence in the audio editor. SSML gives finer control of rate, pronunciation and pauses (a separate SSML article exists but was not fetched).
- Edit later: right-click the TTS track, or Options > Text-to-Speech, change script or voice, then **Update**. Options > Replace Audio swaps in recorded narration and keeps the captions.
- **Generate Closed Captions** checkbox at conversion time, or later via Options > Add Captions. Captions sync automatically.
- Insert > Audio > Text-to-Speech: choose language and voice, **Preview Voice**, type the script or use **Copy from Slide Notes**, optionally Generate Closed Captions, then Insert. — [Adding Audio](https://www.articulatesupport.com/article/Storyline-360-Adding-Audio)

**AI Assistant TTS (ElevenLabs)** — [Create Content with AI Assistant](https://www.articulatesupport.com/article/Storyline-360-Create-Content-with-AI-Assistant)
- "Generate AI Audio" window (Insert Audio > Text-to-Speech): **Voices** dropdown, **add from slide notes** link, script field (max **5,000** characters), **Generate Closed Captions** checkbox, **Advanced settings** (choose model or fine-tune voice quality), **Generate Voiceover**, **Insert and Close**, **Insert and Continue**. In replace mode: Replace and Close, Replace and Continue, Discard changes, **+ New Voiceover**, Toggle sidebar. Generated clips show a gear icon (view settings) and a **CC** label.
- Languages: "90+ languages, depending on the model". Narration follows the language of the script.
- Voice library ("Voices" under the AI Audio menu): **Voices** and **Community** tabs, search, filters, short descriptions, preview, heart favourites (stored per computer), **Use** button. Groups: favourites, recently viewed, currently used, Articulate, Community, Legacy.
- AI audio is exclusive to Storyline 360 as of Sep 17, 2024. Earlier versions keep AI text and images, but AI audio reverts to regular audio.
- Project voice management: Home/Insert > Insert Audio (top half) opens the Text-to-Speech tab. The sidebar lists the voices used in the project with a usage count per voice. Each voiceover shows its name and location, a play icon and **Go to shape**. Change the Voice dropdown (More voices / All Voices), **Generate Voiceover**, **Discard changes**, Replace and Close/Continue. — [Replacing Deprecated Voices](https://www.articulatesupport.com/article/AI-Assistant-Replacing-Deprecated-Voices)
- Voice deprecation: 19 legacy ElevenLabs voices (Roger, Sarah, Laura, Charlie, George, Callum, River, Harry, Liam, Alice, Matilda, Will, Jessica, Eric, Chris, Brian, Daniel, Lily, Bill) are removed **January 1, 2027**, each with a named replacement (e.g., Roger → "Darian - Warm Grounded Storyteller", Laura → "Elara - Crisp Pro Narrator"). A further 32 voices were "previously deprecated" (Domi, Arnold, Antoni, Rachel, etc.). — [Replacing Deprecated Voices](https://www.articulatesupport.com/article/AI-Assistant-Replacing-Deprecated-Voices). Date conflict: my fetch rendered the previous-deprecation header as "April 2027", which cannot be right for a past event, and a search snippet described a removal "as of April 2026". The likely date is April 2026, but it is unconfirmed.
- TTS changelog — [AI Assistant Version History](https://www.articulatesupport.com/article/AI-Assistant-Version-History):
  - Sep 17, 2024: launch with customizable AI voices and sound effects.
  - Oct 22, 2024: new model adds Hungarian, Norwegian and Vietnamese, plus voice favourites and filtering.
  - Nov 19, 2024: TTS and SFX in question feedback.
  - Feb 25, 2025: searchable voice library; Flash v2.5 model about 73% faster.
  - Sep 23, 2025: unsupported voices removed, then legacy voices restored.
  - Dec 2, 2025: v3 model with 70+ languages; legacy voices labelled as getting no model updates.
  - Feb 3, 2026: granular **speed control**; narration matches the preview more closely.
  - Mar 3, 2026: v3 becomes the default and leaves beta.
  - Apr 28, 2026: manage voices in the TTS tab, see usage, replace all instances.
  - May 12, 2026: fix for TTS defaulting to the Laura voice.
  - Oct 15, 2026: voiceovers and SFX generated in chat; v4 becomes the default model (90+ languages).
  - Nov 10, 2026: redesigned TTS workflow around a curated "Articulate Voices" collection; warning when picking a voice that retires Jan 1, 2027.

**AI sound effects** — [Create Content with AI Assistant](https://www.articulatesupport.com/article/Storyline-360-Create-Content-with-AI-Assistant)
- AI Audio menu > **Sound Effects**: description field (max 450 characters), Generate Closed Captions checkbox, **Duration** with an "Automatically pick the best length" checkbox or a manual value from 0.5 to 22 s, **Prompt influence** slider, Reset to default, **Generate Sound Effect**, Insert. Each run produces **four** versions.

### Inferences
- The parameters (stability/similarity/style hidden under "Advanced settings", model selection, 0.5–22 s SFX duration, prompt influence) match the ElevenLabs API. A clone can map directly to ElevenLabs (or an open model such as Kokoro, Piper or XTTS) and expose the same controls.
- Parity needs: TTS from slide notes, an editable TTS clip that keeps its script and voice metadata (re-generate on edit), per-project voice inventory with bulk replace, voice favourites, and auto-captions from the TTS script.

### Gaps
- Exact list of SSML tags supported by classic TTS (separate SSML article not fetched). A community post (not fetched; seen in a search snippet) says ElevenLabs voices do not fully support SSML.
- The exact contents of "Advanced settings" (stability, similarity, style, speaker boost) are not described in the fetched docs.
- Classic voice provider (believed to be Amazon Polly) [UNVERIFIED].
- No pronunciation dictionary or lexicon feature was found.

## Video: import formats, editor, properties, web embed, webcam, compression, playback speed

### Takeaway
Storyline natively plays MP4 and WebM (WebM with alpha transparency since Dec 2, 2025) and converts 14 other formats to MP4. The built-in video editor has trim, crop, volume, brightness/contrast and a logo/watermark with transparency. Video options cover volume presets, play mode, accessible controls, compression (Automatic/None), captions, poster frame and export frame. Website videos are embed-code iframes that are independent of the timeline.

### Cited Findings
- Insert > Video > **Video from File** (or drag-and-drop; Form View: Home > Media), or **Video from Website** (paste embed code; YouTube and Vimeo given as examples). — [Adding Videos](https://www.articulatesupport.com/article/Storyline-360-Adding-Videos)
- Native formats: **MP4, WebM**. Converted to MP4 on import: 3G2, 3GP, ASF, AVI, DV, M1V, M2V, M4V, MOV, MPE, MPEG, MPG, QT, WMV. — [Adding Videos](https://www.articulatesupport.com/article/Storyline-360-Adding-Videos)
- File videos are "automatically synchronized with the slide and controlled by the timeline". Website videos "play independently of the slide and aren't controlled by the timeline". — [Adding Videos](https://www.articulatesupport.com/article/Storyline-360-Adding-Videos)
- WebM: video is published as MP4 or WebM depending on the video quality setting. Alpha-channel transparency works in Edge, Chrome and Firefox desktop. WebM support is exclusive to Storyline 360 as of the Dec 2, 2025 update (article updated Jan 16, 2026). — [WebM Support](https://www.articulatesupport.com/article/Storyline-360-WebM-Support) (via search snippet; page not fetched in full)
- Video Tools > Options — [Adjusting Video Properties](https://www.articulatesupport.com/article/Storyline-360-Adjusting-Video-Properties):
  - **Video Volume**: Low 50%, Medium 100% (default), High 150%, Mute (not for website video).
  - **Edit Video**.
  - **Show Video**: in slide, or in a new browser window.
  - **Play Video**: Automatically, When clicked, When triggered. With "Show none" controls, an option to pause on click appears. Unavailable when the video opens in a new window.
  - **Video Controls**: accessible video controls in dark or light theme, or "Show none". The classic player adds "Below video" or "None" (separate playbar).
  - **Compression**: Automatic or None (only for MP4/WebM files with baseline, main or high profile; other files are always compressed).
  - **Manage Captions**: Generate with AI, Import, Export, Delete.
  - Arrange; Size in px (aspect ratio locked).
  - Right-click: **Set Poster Frame** / Remove Poster Frame, **Export Frame as Picture** (PNG), Export Video, Replace Video, Preview Video, Edit Video, **Change Embed Code** (website video only), Group, Bring to Front/Send to Back, Rename, Size and Position, Accessibility, Show in Media Library.
- Video editor — [Editing Videos](https://www.articulatesupport.com/article/Storyline-360-Editing-Videos):
  - **Trim**: drag start and end markers; Trim Start, Trim End and Trim Duration readouts; play/pause and stop.
  - **Crop**: resizable window, corner handles keep aspect ratio, Crop readout, no presets.
  - **Volume** % slider.
  - **Brightness** and **Contrast** % fields.
  - **Insert Logo** (resize and position) with **Transparency** % for a watermark, and Remove Logo.
  - **Reset Video** (the only revert; no undo described) and **Save & Close**.
- Playback speed is a course-level player setting ("Course Playback Speed Control"), recommended for accessibility. — [Adding Videos](https://www.articulatesupport.com/article/Storyline-360-Adding-Videos)
- Videos imported without captions can be auto-captioned by AI Assistant, and the choice can be remembered in Storyline Options > Features. — [Adding Videos](https://www.articulatesupport.com/article/Storyline-360-Adding-Videos)
- Accessibility guidance: turn off autoplay, enable the speed control and accessible controls, add captions, transcripts and audio descriptions, avoid more than three flashes per second. — [Adding Videos](https://www.articulatesupport.com/article/Storyline-360-Adding-Videos)

### Inferences
- A clone should store the original file plus a non-destructive edit list (trim in/out, crop rect, gain, brightness/contrast, logo overlay with opacity) and render to MP4/WebM on publish, keeping WebM alpha.
- Web embed = sanitized iframe with no timeline coupling and no captions (captions can't be added to website videos, per the captions article below).

### Gaps
- "Loop video" and "Hide video when not playing" options are not in the fetched article. [UNVERIFIED] Both have historically existed in Storyline's video options.
- No fade in/out in the video editor (not mentioned).
- **Webcam recording** (Insert > Video > Record Webcam): not covered by any fetched article. [UNVERIFIED] Exists and produces an MP4 video on the slide.
- Custom compression levels and the video-quality publish settings were not detailed beyond Automatic/None.
- Content Library 360 videos: only a link to a separate guide was found.

## Closed captions: import formats, editor, AI captions, styling, export, TTS caption updates

### Takeaway
Storyline imports SRT, VTT, SBV and SUB (UTF-8) and pairs them automatically when the caption file has the same name as the media. It has a built-in captions editor, AI caption generation (May 2025, with an approval workflow and bulk/auto-on-import modes), player-level caption styling, per-media or project-wide export (VTT/SRT), and a `Player.DisplayCaptions` variable. A Sep 15, 2026 fix made TTS captions update after narration edits.

### Cited Findings
- Formats: SRT, VTT, SBV, SUB (e.g., from YouTube, Amara, 3PlayMedia). Bold, italic, underline and **voice tags** are preserved. Other formatting (font, colour) is ignored and set in the player. One line break sets wrapping; two line breaks show two caption boxes at once (e.g., two speakers). Save as UTF-8. — [Import Closed Captions](https://www.articulatesupport.com/article/Storyline-360-Import-Closed-Captions-for-Narration-and-Videos)
- Auto-pairing: MyVideo.mp4 + MyVideo.srt in the same folder import together. — same source
- Import after insert: Options tab > Closed Captions > Import, or right-click > Accessibility > Import. Markers expose caption options too. Copied audio shares its captions with the original (import separate files to decouple). The Media Library manages captions project-wide. **Captions can't be added to website videos.** — same source
- Delete via Options > Closed Captions > Delete. — same source
- Export: per media (Export; for video choose Current Captions or All Captions), or project-wide via File > Export > Closed Captions as VTT or SRT, either as individual files in a ZIP or one combined file for the current language. — same source
- Player styling: Player properties > Colors & Effects > Closed Captions sets foreground and background colours, font, size, position and text shadow. The classic player also has a caption font setting. "Player font size" % scales the player and captions. The CC button is on by default (Home > Player > Captions checkbox) and appears only on slides or layers that have captions. The `Player.DisplayCaptions` variable (True/False) controls captions; they are off by default. — same source
- AI captions — [AI-generated Captions](https://www.articulatesupport.com/article/AI-Assistant-in-Storyline-360-AI-generated-Captions) (updated Feb 3, 2026):
  - Prompted on insert, drag or media-library insert of audio or video (not for videos without audible dialogue).
  - Multiple files at once through AI chat.
  - "Generate with AI" on Audio/Video Tools, or right-click > Closed Captions > Generate, or the Accessibility tab.
  - Media Library > Captions tab > "Generate captions".
  - Bulk from the Accessibility Checker (sparkle icon or "Generate captions for all").
  - Auto on import ("Remember my choice for future imports"; changeable in Options > Features).
  - Generation runs in the background with a "Processing" status bar and a "Processing complete" pop-up with Review or Retry. Pop-ups auto-dismiss after 5 s unless hovered, and notifications can be turned off.
  - Language = the spoken language.
  - Review in the Closed Captions Editor (Manage Captions, the Media Library "Needs Review" button, or the Accessibility Checker), then **Approve**. Unapproved captions trigger an Accessibility Checker link at publish. Older versions without AI Assistant can't open the project until captions are approved and the file resaved.
  - Supported inputs: audio OGG/WAV/MP3; video MP4/MOV/AVI.
- Caption changelog: May 27, 2025 launch; Jun 17, 2025 specific error messages; Jul 22, 2025 completion notification and French fix; Oct 21, 2025 auto-generate on import; Dec 2, 2025 after recording, on project import and multi-file; Feb 3, 2026 missing captions for AI TTS fixed, captions from AI Chat; **Sep 15, 2026 fix: "Closed captions for AI text-to-speech in Storyline 360 weren't updated after the narration was edited."** — [AI Assistant Version History](https://www.articulatesupport.com/article/AI-Assistant-Version-History)

### Inferences
- The fix implies the intended behaviour: captions on TTS clips are derived from the script and regenerate when the script changes. A clone should model TTS captions as derived data with an approval state.
- The data model needs per-cue text with b/i/u and voice tags, multi-box cues, per-language caption tracks (export "for the current language" implies one track per translation language), and an approved/needs-review flag.

### Gaps
- Detailed UI of the built-in captions editor (it creates caption placeholders synced to the media timeline and can split or merge cues [UNVERIFIED]). The article for it lives on community.articulate.com, which returns 403.
- Supported languages for AI captions are not listed.

## Screen recording: recorder, insert modes (video / View / Try / Test), generated objects, Action Fine Tuning, editing and reuse

### Takeaway
The built-in recorder captures a resizable area (up to 2046×2046 px, up to 2 hours) with optional mic and system audio, configurable hotkeys and a screenshot key. One recording can be inserted repeatedly as a single-slide video (keeps audio, optional cursor) or as step-by-step View, Try or Test slides (no audio). Step-by-step slides contain auto-generated captions, hotspots, data-entry fields, mouse movements and feedback layers. Action Fine Tuning adjusts each step's start and end frames.

### Cited Findings
**Recorder** — [Recording Your Screen](https://www.articulatesupport.com/article/Storyline-360-Recording-Your-Screen)
- Launch: Record Screen on the start screen, the Slides tab or Story View Home. Storyline hides while recording.
- Options (gear): **Shortcuts** for stop, pause/resume and take screenshot; **Microphone** checkbox plus device; **Speakers** checkbox plus device (system sound); **Move new windows into recording area**; **System tray icon** (show or hide).
- Recording area: dashed outline with sizing handles, preset size dropdown, drag to move. Max **2046 × 2046 px**. Match it to the slide size. Multiple monitors aren't supported (use the same resolution and 100% scaling). Firefox is recommended for web apps because Chrome exposes less information, which can mean missing captions or skipped steps. This implies the recorder reads UI-automation/accessibility info to name the controls clicked.
- Controls: Record, Pause (button or shortcut; resume with shortcut or Record), Trash (discard and restart), Cancel, Done. Max length **two hours**.
- After recording, the Insert Slides window has a rename field, play/pause and seekbar preview, and Cancel (discards).
- Audio is dropped for step-by-step insertion and kept for single-slide video.

**Insertion** — [Inserting Screen Recordings](https://www.articulatesupport.com/article/Storyline-360-Inserting-Screen-Recordings)
- Insert from the preview, or later via Slides > Record Screen dropdown > pick a stored recording. **Insert slides in**: New Scene (default, with Scene name) or an existing scene. The same recording can be inserted many times.
- **Video on a single slide**: keeps audio; **Show mouse cursor** option; then edited like any video.
- **View mode**: Language for captions; **Add text captions**; **Show mouse cursor**; **Indicate clicks with highlight** (semi-transparent rectangles over click areas).
- **Try mode** (ungraded practice): Language for captions; **Show correct feedback**; **Show hand cursor when hovering hotspots**; **Show hint captions**: Always or When hovered.
- **Test mode** (graded): **Show correct feedback**; **Show incorrect feedback**; **Automatically create a result slide**; **Limit attempts to** (default unlimited); **Show try again feedback** (when retries are allowed).
- Generated, editable elements: captions, hotspots, data-entry fields, mouse movements and feedback layers. Step-by-step slides show only the action-related video clips.
- Cross-project reuse: import at least one step-by-step slide from the original project and the whole recording becomes available. For video only, export MP4 and import it.

**Editing** — [Editing Screen Recordings](https://www.articulatesupport.com/article/Storyline-360-Editing-Screen-Recordings)
- Video screencast: the standard video editor (trim, crop, volume, brightness/contrast, logo).
- **Action Fine Tuning** (right-click a step slide): drag start and end markers; **Update Start Frame** / **Update End Frame** with **Previous Frame** / **Next Frame** for frame precision; play/pause; **Reset Original Timing**; a slide dropdown and Previous Slide / Next Slide buttons to move between steps; OK.
- Step slides can be duplicated, added or deleted, and their contents edited. Mouse movements are edited via a separate mouse-cursor guide (not retrievable).

### Inferences
- Data model for a recording: one master video plus an action log (timestamp, action type such as click, double-click, right-click, drag or typing, screen rect, target control name/role, typed text), and per-step start/end frame indices. Each insertion mode renders different slide objects from the same log:
  - View: video clip or still, cursor path animation, caption from a template plus control name, optional highlight box.
  - Try: still image, hotspot or text-entry field, hint caption, correct feedback layer.
  - Test: same as Try plus incorrect/try-again layers, attempt limit and a results slide.
- For a web clone, the browser equivalent is getDisplayMedia() for video plus a DOM-event capture extension or injected script for the action log (an accessible name plays the role of Storyline's UIA data). This is how tools like the user's navcap work.

### Gaps
- **Mouse cursor options** (cursor image, curved/straight path, click sound, click effect): the Mouse-Cursors article URL returned an empty page. [UNVERIFIED] Storyline lets you change the cursor icon, show or hide the cursor, choose a curved or straight path, and toggle a click sound and click effect on the mouse-path object.
- Default caption wording templates (e.g., "Click the X button"), the caption languages offered, and data-entry field validation behaviour are not documented in the fetched pages.
- Whether a recording can be "re-recorded" or appended is not documented. Re-use works by inserting the stored recording again.
- Export of screen recordings and deleting recordings are in separate articles that were not fetched.
- The brief's "webcam overlay during screen recording": no evidence found that the recorder captures webcam. Treat as absent [UNVERIFIED].

## AI Assistant (2024–2026): every feature

### Takeaway
AI Assistant launched in Storyline 360 on Sep 17, 2024 (text, images, TTS, SFX). Since then it has added alt text (Apr 2025), captions (May 2025) and AI Chat (Dec 2025). Chat has become an agent that can edit almost the whole project: animations, JavaScript, triggers, variables, layers, shapes, slides, scenes, layouts and masters, theme colours, timeline sync with audio, image generate/edit/combine/transparent background, voiceovers, quizzes, translation help and AI Avatars. Localization's "Quick Layout Adjustments" (Q2 2026) auto-fixes overflow caused by translated text.

### Cited Findings
**Text (write/rewrite)** — [Create Content with AI Assistant](https://www.articulatesupport.com/article/Storyline-360-Create-Content-with-AI-Assistant)
- **Insert Text** (Home/Insert) opens the text generation window: prompt field, paper-plane send, **Stop Generating**, **Insert**, **Copy**, **Continue**, **Cancel**, and generation history arrows with a counter. **Write and Edit Inline** is a resizable window. A dropdown of edit prompts covers changing tone and rewriting for an audience. Selected text can be edited from the **sparkle** icon on the floating toolbar, or **Edit Text** on the ribbon for a whole text object. Not supported: converting text to a table, inserting emoji.

**Quizzes, questions, summaries** — same source
- **Quiz**: select source slides > Continue > new slides or a question bank, with options such as learning objectives and difficulty > "Generate the quiz".
- **Question**: select slides > Continue > Preview the question > Insert. **Edit Question** with Replace / Insert Below.
- **Summary**: number of bullets, tone, target audience; placed on prebuilt-layout or blank slides.
- Sep 29, 2026: quiz generation supports more question types, grounds questions in the source content, and summarizes results with links to slides. Oct 28, 2026: insert new question slides at a chosen position. Apr 14, 2026: apply question-level settings across slides. Nov 10, 2026: apply a feedback master to question feedback. — [AI Assistant Version History](https://www.articulatesupport.com/article/AI-Assistant-Version-History)

**Images**
- **Generate AI Image** window (Insert Image, or Replace Picture > Generate Image with AI...): description, **Style** dropdown (with custom), keyword field with Copy, aspect ratio **16:9 / 1:1 / 9:16**, Generate Image, Generate Again, Insert Image, **Add all to media library**, View carousel. In chat: Image details, View, Add to media library, Insert Image, sliders icon. Edit by follow-up prompt, right-click > **Edit with AI**, paste from the clipboard, or + > Image from file / Image from Media Library (one attachment at a time). Inappropriate or protected prompts are blocked. — [Create Content with AI Assistant](https://www.articulatesupport.com/article/Storyline-360-Create-Content-with-AI-Assistant)
- Changelog: Oct 21/23, 2025 new image model (better prompt adherence and text rendering); Apr 14, 2026 generate images from chat; Apr 28, 2026 enhance and refine in chat; May 12, 2026 combine two images; Jun 9, 2026 aspect ratio when editing; Jul 21, 2026 legacy-model toggle removed; Oct 28, 2026 transparent background from chat. — [AI Assistant Version History](https://www.articulatesupport.com/article/AI-Assistant-Version-History)
- Q1 2026: "Edit AI-generated images directly using AI Chat in Storyline". — [Q1 2026 blog](https://www.articulate.com/blog/articulate-feature-release-whats-new-in-q1-2026/); repeated in [Q2 2026 blog](https://www.articulate.com/blog/announcing-new-articulate-features-q2-2026/) (Jul 16, 2026)

**Alt text** — [AI Assistant Version History](https://www.articulatesupport.com/article/AI-Assistant-Version-History)
- Apr 29, 2025: AI alt text for slide objects. Dec 16, 2025: bulk generate and edit from the Accessibility Checker. Jan 6, 2026: manage suggestions in Size and Position and the Media Library, with a checker icon for pending reviews. Mar 17, 2026: suggestions generated automatically on asset import.

**Audio, SFX, captions**: see the sections above. Oct 15, 2026: voiceovers and SFX generated in chat.

**Sync timeline with audio**
- Feb 17, 2026: "precisely sync slide objects and animations with your audio". — [AI Assistant Version History](https://www.articulatesupport.com/article/AI-Assistant-Version-History); Q1 2026 "Sync Timelines With Audio" — [Q1 2026 blog](https://www.articulate.com/blog/articulate-feature-release-whats-new-in-q1-2026/)

**Theme colours**
- Jan 21, 2026: "Create theme colors from an image or prompt". — [Version History](https://www.articulatesupport.com/article/AI-Assistant-Version-History); [Q1 2026 blog](https://www.articulate.com/blog/articulate-feature-release-whats-new-in-q1-2026/)

**Localization**
- Q1 2026 "Localizable Timelines": per-language slide timing (a localization feature, not strictly AI). — [Q1 2026 blog](https://www.articulate.com/blog/articulate-feature-release-whats-new-in-q1-2026/)
- Q2 2026 **Quick Layout Adjustments**: detects formatting problems from translated text (overflow, spacing) and fixes them "with a single click... across your entire Storyline project". — [Q2 2026 blog](https://www.articulate.com/blog/announcing-new-articulate-features-q2-2026/)
- Nov 10, 2026: AI Chat answers questions about existing translations and opens the Translate Course window. — [Version History](https://www.articulatesupport.com/article/AI-Assistant-Version-History)

**AI Chat panel and agentic editing**
- AI Assistant tab in the right side panel (Story or Slide View), chat box at the bottom, **"Use experimental features"** toggle. — [Create Content with AI Assistant](https://www.articulatesupport.com/article/Storyline-360-Create-Content-with-AI-Assistant)
- Changelog — [Version History](https://www.articulatesupport.com/article/AI-Assistant-Version-History):
  - Dec 2, 2025: chat launch (audio, images, JS entrance animations).
  - Dec 16, 2025: built-in entrance/emphasis/exit animations.
  - Jan 21, 2026: JS animations on layer objects.
  - Feb 3, 2026: motion paths and by-paragraph text animation; one-click reset of the conversation; "NEW!" labels.
  - Feb 17, 2026: JS interactions from chat.
  - Jun 9, 2026: variables and layers; guidance links when chat can't do a task; edit JS animation triggers.
  - Jun 23, 2026: add and format shapes.
  - Jul 8, 2026: experimental toggle.
  - Jul 21, 2026: navigate, add, rename, reorder and delete scenes and slides.
  - Aug 18, 2026: triggers create/edit; slide properties; open slides in new tabs.
  - Oct 15, 2026: list, inspect and apply layouts and slide masters.
- AI Avatars (Nova): pick a character, voice and script, then generate. Uses Nova credits by video length. — [Create Content with AI Assistant](https://www.articulatesupport.com/article/Storyline-360-Create-Content-with-AI-Assistant). Oct 15, 2026: insert AI Avatars from video and character placeholders. — [Version History](https://www.articulatesupport.com/article/AI-Assistant-Version-History)
- Compatibility: AI exclusive to Storyline 360 as of Sep 17, 2024. — [Create Content with AI Assistant](https://www.articulatesupport.com/article/Storyline-360-Create-Content-with-AI-Assistant)

### Inferences
- For parity, the AI layer should be a tool-calling agent over the project model (slides, scenes, layers, objects, timeline, triggers, variables, masters, theme), not a set of one-off generators. The 2026 changelog follows that path.
- Several AI outputs carry a "needs review/approve" state (captions, alt text suggestions). A clone should model AI provenance and review status per asset.

### Gaps
- **Custom instructions / tone / brand settings**: no fetched source documents a persistent custom-instructions feature in Storyline's AI Assistant. Tone exists only as an edit prompt option. Treat as unverified or absent.
- **Generate slides or a course from an uploaded document** in Storyline: not documented in the fetched sources. Quiz and summary generation work from selected slides. Rise AI does document-to-course drafts (Q1 2026 added images and duration choice to Rise drafts, per the [Q1 2026 blog](https://www.articulate.com/blog/articulate-feature-release-whats-new-in-q1-2026/)).
- Credit limits and usage quotas, and which LLM or image providers are used (other than ElevenLabs for voice per the [Replacing Deprecated Voices](https://www.articulatesupport.com/article/AI-Assistant-Replacing-Deprecated-Voices) page), are not documented here.
- Image styles list (the options in the Style dropdown) is not enumerated.

## Other media: Content Library, image formats (SVG, GIF), Lottie, 3D, characters

### Takeaway
I verified little here this session. Content Library 360 supplies photos, illustrations, icons, videos and characters inside Storyline; the separate guides could not be retrieved.

### Cited Findings
- Content Library 360 videos are inserted through a separate guide ("Adding Content Library 360 Videos"). Content Library videos without audible dialogue don't get the AI caption prompt. — [Adding Videos](https://www.articulatesupport.com/article/Storyline-360-Adding-Videos); [AI-generated Captions](https://www.articulatesupport.com/article/AI-Assistant-in-Storyline-360-AI-generated-Captions)
- AI Avatars can be inserted from character placeholders (Oct 15, 2026). — [Version History](https://www.articulatesupport.com/article/AI-Assistant-Version-History)
- Videos can export a frame as PNG and use poster frames. — [Adjusting Video Properties](https://www.articulatesupport.com/article/Storyline-360-Adjusting-Video-Properties)

### Inferences
- The asset pipeline should accept raster, SVG and animated GIF, expose a stock library (photos, illustrations, icons, videos, characters with poses and expressions), and attach alt text and AI review state per asset.

### Gaps
- **SVG**: [UNVERIFIED] Storyline 360 imports SVG (and can convert icons to editable shapes). Not confirmed by a fetched source.
- **GIF**: [UNVERIFIED] animated GIFs play on publish. Not confirmed.
- **Lottie**: no evidence found of native Lottie support. Assume absent [UNVERIFIED].
- **3D models**: no evidence found. Assume absent [UNVERIFIED].
- **Characters**: [UNVERIFIED] illustrated and photographic characters with selectable poses, expressions and perspectives, via Insert > Character and Content Library 360. Not fetched.
- Full image import format list (PNG, JPG, BMP, GIF, EMF/WMF, SVG, TIFF?) not confirmed.
