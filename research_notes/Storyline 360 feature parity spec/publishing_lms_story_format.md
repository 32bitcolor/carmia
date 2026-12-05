# Storyline 360: Publishing, LMS Tracking, Review 360 Collaboration, and .story / Published-Output Internals (as of Nov 2026)

Research date: 2026-11-25. Note: community.articulate.com was not fetched (403 policy); some claims rest on its search snippets and are labeled as such. Several articulatesupport.com slugs returned an empty "No articles found" shell when fetched (e.g. "Publishing-Courses-for-LMS-Distribution", "Exceeding-SCORM-Suspend-Data-Limits"), so some official details could not be read directly. Those gaps are listed below.

## 1. Publish targets and publish-dialog options

### Takeaway
Storyline 360 publishes from a single Publish window with per-target tabs (Web, Review 360, Reach 360, LMS, Video, Word, plus CD in older builds). The shared properties are Title, Description, Folder, Player, Quality and Publish scope (entire project / single scene / single slide). Output is HTML5 only: with the modern player HTML5 is the sole format. LMS output supports SCORM 1.2, SCORM 2004 2nd/3rd/4th edition, AICC, xAPI and cmi5. A Reporting and Tracking dialog sets LMS course and lesson metadata, the reported status, and tracking criteria. Since Sept 2020 tracking can use up to three criteria (slides viewed, quiz, completion triggers), and the first one met is reported.

### Cited Findings
**Publish window, general (LMS tab example)**
- Fields are **Title** (defaults to the project file name; changing it doesn't rename the file), **Description**, and **Folder** (Storyline creates a new folder there holding all output files). Publish to a local drive, since network or USB drives can corrupt output. — [Rustici: How to create a SCORM package with Storyline 360](https://rusticisoftware.com/resources/how-to-create-a-scorm-package-with-articulate-storyline/); [TAMU TrainTraq Storyline 360 Publishing Settings (2021-02-24 PDF)](https://media.tamus.edu/ttq-help/pdf/Storyline360-PublishingSettings-20210224.pdf)
- **Formats** property: a "Publish As" slider. With the modern player, HTML5 is the only option. — [TAMU PDF 2021](https://media.tamus.edu/ttq-help/pdf/Storyline360-PublishingSettings-20210224.pdf)
- Players: you choose between the **modern player** and the **classic player** (the frame holding the menu, seekbar and prev/next). — [TAMU PDF 2021](https://media.tamus.edu/ttq-help/pdf/Storyline360-PublishingSettings-20210224.pdf)
- **Quality** property (documented on the Review 360 tab, and the same control appears elsewhere):
  - Video is **Adaptive** or **Static**.
  - Audio bitrate, an **Optimize audio volume** option, and **JPG quality**.
  - Settings persist from your last publish.
  - **"Reset to standard optimization"** sets adaptive video, 56 kbps audio and 100% JPG quality.
  - Source: [Articulate Support: Storyline 360 Publishing a Course to Review 360 (updated 2026-01-16)](https://www.articulatesupport.com/article/Storyline-360-Publishing-a-Course-to-Review-360)
- The Static slider in the Quality property raises static video compression quality. MP4 compression can be turned off entirely for embedded MP4s using baseline/main/high profiles. — [Articulate Support: How to Adjust Video Compression](https://access.articulate.com/support/article/Storyline-360-How-to-Adjust-Video-Compression) (via search snippet)
- **Publish** property: entire project, a single scene, or a single slide. — [Review 360 publish article](https://www.articulatesupport.com/article/Storyline-360-Publishing-a-Course-to-Review-360)
- **Publish Successful** dialog offers **View Project**, **Email** (zip attached), **FTP**, **Zip** (writes a zip next to the output) and **Open** (the folder). — [Rustici](https://rusticisoftware.com/resources/how-to-create-a-scorm-package-with-articulate-storyline/)

**Video (MP4)**
- Publishes the entire project, a scene or a slide as one MP4. Size and Quality options are available.
  - Third-party guides cite "Story Size" (the exact slide dimensions), 1080p HD, 720p HD, and 540p SD as the default.
  - Output can't exceed the authored slide size; upscaling re-encodes.
  - Sources: [IconLogic blog 2018](https://blog.iconlogic.com/2018/03/articulate-storyline-360-publishing-to-video.html); [CommLab India](https://www.commlabindia.com/blog/articulate-storyline-360-new-video-publishing-feature); [Articulate Support article slug "Publishing-a-Course-to-a-Video-File"](https://www.articulatesupport.com/article/Storyline-360-Publishing-a-Course-to-a-Video-File) (search result only). The menu options may vary by update.

**LMS standards**
- The LMS drop-list offers SCORM 1.2, SCORM 2004 (Edition: 2nd, 3rd or 4th), AICC, xAPI and cmi5. — [Rustici](https://rusticisoftware.com/resources/how-to-create-a-scorm-package-with-articulate-storyline/)
- Articulate's marketing page lists SCORM, AICC, cmi5 and xAPI export. It also lists Reach delivery, "Quick Share" (a single trackable link), web publishing and PDF; PDF and Quick Share appear to be Rise-oriented. — [articulate.com Flexible Publishing](https://www.articulate.com/features/flexible-publishing/)

**Reporting and Tracking dialog: Reporting tab**
- Fields:
  - LMS drop-down, plus an Edition drop-down for SCORM 2004.
  - **LMS Course Information**: Title and **Identifier**. The Identifier is a unique string Storyline assigns and the LMS uses to identify the course. Don't change it when republishing, and don't start it with a number.
  - **LMS Lesson SCORM Information**: Title and Identifier.
  - **LMS Reporting**: "Report status to LMS as".
  - Sources: [TAMU PDF 2021](https://media.tamus.edu/ttq-help/pdf/Storyline360-PublishingSettings-20210224.pdf); [Rustici](https://rusticisoftware.com/resources/how-to-create-a-scorm-package-with-articulate-storyline/)
- The LMS Reporting status option applies only to SCORM and AICC, not to cmi5 or xAPI. — [Rustici](https://rusticisoftware.com/resources/how-to-create-a-scorm-package-with-articulate-storyline/)
- Status values seen in guides: Completed/Incomplete, Passed/Failed and Completed/Failed. — [TAMU PDF](https://media.tamus.edu/ttq-help/pdf/Storyline360-PublishingSettings-20210224.pdf); [community snippets](https://community.articulate.com/discussions/discuss/what-does-storyline-360-send-to-the-lms-when-tracking-criteria-are-met/1198380)
- For xAPI, the Identifier and **Launch URL** are the key settings. Leave the Launch URL at its default. — [xapiapps support](https://support.xapiapps.com/hc/en-us/articles/360000730936-Articulate-Storyline-Publishing-xAPI-Tin-Can-Packages)

**Reporting and Tracking dialog: Tracking tab (multiple completion criteria, Sept 2020 update)**
- Criteria (choose one, two or all three; at least one is required to publish for LMS/LRS):
  - "When the learner has viewed # slides": a percentage or a fixed number. Slide scope can be all slides (default), only slides in the player menu minus those excluded from slide numbering, or all slides minus excluded ones.
  - "When the learner completes a quiz": grayed out if there are no result slides.
  - "Using triggers": course completion triggers, grayed out if there are none. You can add any number of them to slides and layers.
  - Sources: [Articulate Support: More Quizzing and Tracking Options (updated 2026-03-03)](https://www.articulatesupport.com/article/Storyline-360-More-Quizzing-and-Tracking-Options); [TAMU PDF](https://media.tamus.edu/ttq-help/pdf/Storyline360-PublishingSettings-20210224.pdf)
- The first criterion a learner meets is reported, and only one is sent. — [More Quizzing and Tracking Options](https://www.articulatesupport.com/article/Storyline-360-More-Quizzing-and-Tracking-Options)
- The dialog is reachable at **Result Tools—Design > LMS / LRS Tracking**. — [same](https://www.articulatesupport.com/article/Storyline-360-More-Quizzing-and-Tracking-Options)
- Quiz tracking:
  - Every quiz with a "submit results" trigger is tracked automatically.
  - Each quiz has a type:
    - **Final Assessment** (the default; a standard trigger)
    - **Pre-Check** (a conditional trigger, reported only if passed; a failed pre-check isn't reported, but its question data is still submitted)
    - **Knowledge Check** (no trigger, not tracked)
    - **Custom** (multiple or conditional submit-results triggers)
    - **Combined** (child quizzes merged into a final result slide)
  - Controls:
    - **Add tracked quiz**.
    - A lightning-bolt icon enables or disables a quiz's submit trigger.
    - A garbage icon removes the quiz and deletes its submit triggers.
  - Tracking options and triggers stay in sync both ways. In legacy files, untracked quizzes have disabled triggers.
  - The first quiz each learner completes is the one sent.
  - Source: [same](https://www.articulatesupport.com/article/Storyline-360-More-Quizzing-and-Tracking-Options)
- Quiz Settings has an **"Only score viewed questions"** option. Unviewed questions don't count, but visited-and-skipped questions count against the score. — [same](https://www.articulatesupport.com/article/Storyline-360-More-Quizzing-and-Tracking-Options)
- When completion is sent:
  - As soon as the learner meets the criterion.
  - Under SCORM 2004, learners must fully exit for completion to show in LMS reports, so Articulate recommends an exit button.
  - Source: [Articulate Support: Here's When a Course Communicates Completion to an LMS](https://www.articulatesupport.com/article/Storyline-360-Here-s-When-a-Course-Communicates-Completion-to-an-LMS)
- To send a custom score via JavaScript, switch tracking to slides viewed so the quiz calculation doesn't overwrite it. — [Swift eLearning](https://www.swiftelearningservices.com/articulate-storyline-sending-learner-score-to-lms-using-javascript/)
- The Tracking options on the Review 360 tab apply only when the course is embedded as a Storyline block in Rise 360. — [Review 360 publish article](https://www.articulatesupport.com/article/Storyline-360-Publishing-a-Course-to-Review-360)

**xAPI specifics**
- Launch query string:
  - `endpoint` (the LRS).
  - `auth` (Basic).
  - `actor` (JSON with `name` and `mbox` arrays of `mailto:`).
  - Optional `activity_id` and `registration`.
  - Custom parameters, which the content echoes back on every statement.
  - All values URL-encoded.
  - The launch page comes from the `<launch>` tag (example: `index_lms.html`).
  - Source: [Articulate Support: Implementing xAPI to Support Articulate Content (updated 2026-01-16; German mirror read)](https://www.articulatesupport.com/de/article/Implementing-Tin-Can-API-to-Support-Articulate-Content)
- `tincan.xml`:
  - `<activity id type>` with `type="course"`, `cmi.interaction`, Module or Objective.
  - Children: `<name>` and `<description lang="und">`, plus `<launch>` on the course activity.
  - Interactions carry `<interactionType>` (choice, fill-in, matching, sequencing, numeric or likert), `<correctResponsePatterns>`, and `<choices>`, `<source>`/`<target>` or `<scale>` with `<component><id><description>`.
  - Source: [same](https://www.articulatesupport.com/de/article/Implementing-Tin-Can-API-to-Support-Articulate-Content)
- ID scheme:
  - Course ID: e.g. `61XkSYC1ht2_course_id`.
  - Interaction: `<courseID>.<GUID>`.
  - Likert item: `<courseID>.<GUID>.Statement_<id>`.
  - Choice components: prefixed `choice_` and `statement_` (casing varies).
  - Parents: Module → Course, Interaction → Objective, Objective → Course or parent objective.
  - Source: [same](https://www.articulatesupport.com/de/article/Implementing-Tin-Can-API-to-Support-Articulate-Content)
- Built-in verbs and when they're sent:
  - **attempted**: course start.
  - **experienced**: slide viewed (Module).
  - **answered**: interaction.
  - **completed**: course or objective, when completion is based on slides or a survey.
  - **passed** / **failed**: course or objective, only with graded completion.
  - **exited**: Module, Storyline only; sent when the learner leaves a slide.
  - **advanced**: Rise only.
  - Source: [same](https://www.articulatesupport.com/de/article/Implementing-Tin-Can-API-to-Support-Articulate-Content)
- Result encoding:
  - Fields: `success`, `response` and `score.raw`.
  - Multiple choice responses are joined with `[,]`.
  - Matching pairs are `src[.]tgt` joined with `[,]`.
  - Sequencing responses are comma-separated.
  - Likert results have no success or score.
  - Context carries `contextActivities.grouping` (course), `parent`, and `registration`.
  - Source: [same](https://www.articulatesupport.com/de/article/Implementing-Tin-Can-API-to-Support-Articulate-Content)
- Transport:
  - Statements are POSTed in the IE cross-origin style: a `method=` query parameter, headers as form params, and the JSON body URL-encoded in a `content` param. This is used across all browsers.
  - Resume uses the State API at `<endpoint>activities/state?method=GET|PUT`.
  - Source: [same](https://www.articulatesupport.com/de/article/Implementing-Tin-Can-API-to-Support-Articulate-Content)
- Custom xAPI statements arrived in Nov 2021 (build 3.58.26627.0):
  - The trigger action is "Send xAPI statement", with Verb, Object (slide, object or custom text), timing and conditions.
  - There are 16 built-in verbs: Abandoned, Answered, Asked, Attempted, Attended, Commented, Completed, Experienced, Failed, Interacted, Passed, Progressed, Satisfied, Terminated, Viewed and Waived.
  - An advanced JSON editor ("+ xAPI") offers Name, Verb, Object, Result and Reset, plus a variable inserter. Invalid JSON gives an "Invalid xAPI statement" error with the line number.
  - Variables can be sent when publishing for xAPI or cmi5.
  - Source: [Articulate Support: Custom xAPI Statements (updated 2026-01-16)](https://www.articulatesupport.com/article/Storyline-360-Custom-xAPI-Statements)

### Inferences
- A clone needs a Publish modal with these tabs, a shared Title/Description/Folder/Player/Quality/Publish-scope section, a Reporting and Tracking sub-dialog with Reporting and Tracking tabs, and a quiz-tracking list editor whose rows are bound two-way to "submit results" triggers.
- "First criterion met wins" is a runtime rule. The player latches the first satisfied criterion and ignores later ones.
- For xAPI, adopt Articulate's ID scheme and statement shapes so that LRS reports made for Storyline content keep working.

### Gaps
- I couldn't read the exact current LMS Course Information field list. From training knowledge, the fields are probably Title, Description, Identifier, Version, Duration and Keywords, plus a Launch URL for xAPI. This is unverified.
- I couldn't confirm the exact Reporting status list. From training knowledge, it is probably Passed/Incomplete, Passed/Failed, Completed/Incomplete and Completed/Failed. Only the last three appeared in sources.
- I couldn't verify these options:
  - The Word publish options (handouts: include notes, slide images, etc.).
  - Whether the CD tab still exists.
  - Whether "Publish for Articulate Online" or a Reach 360 tab is still present as of Nov 2026.
  - Any xAPI "also send to LRS" or "LMS + LRS" dual-reporting option. Articulate's own text says statuses go to "LMS, LRS, or both", which suggests one exists.
- I found no source for the exact video resolution list and audio bitrate choices in the current build.

## 2. Published output structure and runtime data

### Takeaway
Published HTML5 output has a `story.html` entry (LMS builds also have `index_lms.html`), `meta.xml`, `story_content/` (media, captions and transcript sidecars), and `html5/data/js/` holding `data.js` (the scene/slide index and asset library), `frame.js` (player/nav outline) and one `<slideId>.js` per slide. Each JS file wraps a JSON string in `window.globalProvideData('<kind>', '<json>')`. LMS builds add `imsmanifest.xml`, `tincan.xml` and an `lms/` driver folder. Suspend data is compressed by Storyline and isn't documented.

### Cited Findings
- `meta.xml` example:
  - `viewslides="384"`
  - `<application name="Articulate Storyline" version="3.114.36620.0">`
  - `duration="About 72 minutes"`
  - Source: [GitHub ZaxbyHub/trainingapp issue #77](https://github.com/ZaxbyHub/trainingapp/issues/77)
- `html5/data/js/data.js` (`globalProvideData('data', …)`):
  - Top-level keys: `version`, `projectId`, `courseId`, `textDirection`, `slideCount`, `scenes[]`, `assetLib[]` (`id`, `kind`, `jsType`, `url`, `width`, `height`), and variables, questions with correct answers, and assets.
  - Scene keys: `kind`, `lmsId`, `isMessageScene`, `startingSlide`, `sceneNumber`, `slides`, `id`.
  - Scene 0 is a message scene holding internal slides such as `ResumePromptSlide`, which has no `html5url`.
  - Slide entry: `{id, title, lmsId:'Slide1', lmsTitle, html5url:'html5/data/js/<id>.js', slideNumberInScene}`.
  - Sources: [trainingapp #77](https://github.com/ZaxbyHub/trainingapp/issues/77); [Project-Silip StoryDataParser.cs](https://github.com/ClydeQue/Project-Silip/blob/HEAD/ProjectSILIP.Core/Parsing/StoryDataParser.cs); [elabora-core import.md](https://github.com/aureliendossantos/elabora-core/blob/HEAD/docs/architecture/import.md)
- `frame.js` (`globalProvideData('frame', …)`) holds `navData.outline.links[]` with nested `links[]` and `displaytext`. It is the only place scene/section titles appear, and it also holds notes. — [trainingapp #77](https://github.com/ZaxbyHub/trainingapp/issues/77); [elabora-core](https://github.com/aureliendossantos/elabora-core/blob/HEAD/docs/architecture/import.md)
- Per-slide `<id>.js` (`globalProvideData('slide', …)`):
  - `slideLayers[].objects[]`, with `data.vectorData.altText`.
  - `textLib[].vartext.blocks[].spans[].text`. This is per-object, and `vartext` is sometimes raw HTML.
  - `imagelib`, events and action groups, and timeline show times.
  - Sources: [trainingapp #77](https://github.com/ZaxbyHub/trainingapp/issues/77); [elabora-core](https://github.com/aureliendossantos/elabora-core/blob/HEAD/docs/architecture/import.md)
- Sidecars:
  - `story_content/<id>_transcripts.js` and `<id>_captions.js` decode to `{"transcripts":[{"name":"captions","cues":[{"start":<ms>,"text":…}]}]}`.
  - Media are `*.mp4` and `*.mp3`.
  - Source: [trainingapp #77](https://github.com/ZaxbyHub/trainingapp/issues/77)
- Decoding:
  - Read as UTF-8 with BOM.
  - Take the single-quoted argument and unescape only `\\` and `\'`, then JSON-parse.
  - Don't use `unicode_escape`, which corrupts non-ASCII.
  - Source: [trainingapp #77](https://github.com/ZaxbyHub/trainingapp/issues/77)
- A Udemy course lists the output as "per-page javascript, data.js, path.js, story.html". The name `paths.js` vs `path.js` is unconfirmed. — [Udemy JS Fundamentals for Storyline 360](https://www.udemy.com/course/javascript-fundamentals-for-articulate-storyline-360/)
- `story.html` is the single launch file. Separate HTML5 and Flash launch files no longer exist. — [community snippet](https://community.articulate.com/discussions/discuss/uploaded-story-html-file-displays-a-blank-page-on-our-web-page/908245)
- The xAPI launch page is `index_lms.html`, and `tincan.xml` defines the activities. — [Implementing xAPI](https://www.articulatesupport.com/de/article/Implementing-Tin-Can-API-to-Support-Articulate-Content)
- Suspend data:
  - Storyline compresses suspend data so it stays under LMS limits, and it isn't human-readable. This applies to SL1, SL2, SL3 and 360, and there is no documented setting to disable it. — [Articulate Support: Suspend Data Isn't Human-Readable (updated 2026-01-16)](https://www.articulatesupport.com/article/suspend-data-isnt-human-readable)
  - The SCORM 1.2 limit is 4096 chars; SCORM 2004 3rd/4th edition allows ~64000. On SCORM 1.2 overflow, reports disagree between truncation and all data being dropped. Articulate staff suggest disabling resume or switching to 2004. — community snippets ([thread](https://community.articulate.com/discussions/discuss/storyline-suspend-data-compression/837518))
  - One older thread claims the data is NOT compressed, contradicting the official article.
  - Rise uses lzwCompress; that may not apply to Storyline.
  - A third-party "Actyra Storyline suspend_data decoder" claims partial chunk decoding. Its page didn't expose the details when fetched. — [Actyra tool](https://www.actyra.com/tools/storyline-suspend-data-decoder)

### Inferences
- An importer can reconstruct a playable course from published output (elabora-core does this). It can't get back exact authoring fidelity such as layer names: "published layers have no names", per [storyline-review-tools](https://github.com/willswords/storyline-review-tools).
- Producing "compatible LMS packages" doesn't require byte-identical suspend data. Resume data only has to round-trip within your own player. Aim for ≤4096 chars on SCORM 1.2, for example with LZ-string-style compression.

### Gaps
- `lms/` folder contents: training knowledge (unverified this session) says it holds the Rustici SCORM Driver (`scormdriver.js`, `Configuration.js`, `SCORMFunctions.js`, `AICCFunctions.js`, etc.) plus `imsmanifest.xml`, schema `.xsd` files, `metadata.xml`, and `cmi5.xml` for cmi5 builds. I didn't fetch a primary source.
- No public spec exists for the suspend_data format, and the compression algorithm is unconfirmed.
- The analytics frame and the `mobile/` folder (older SL2/SL3 output) are unverified.

## 3. Review 360 and collaboration

### Takeaway
On the Review 360 tab you choose one of three paths: create a new item, publish a new version of an existing item, or publish locally for manual upload. You can optionally upload the .story file, and you set a thumbnail, quality and publish scope. Comments attach to slides, versions accumulate, and the "Integrated Review 360 Comments" panel inside Storyline 360 (since ~July 2023) lets authors read and resolve feedback. Team Slides lets teammates share slides, scenes and projects within an Articulate 360 Team.

### Cited Findings
- Review 360 tab:
  - **Create a new item** (title defaults to the first slide's title placeholder, else the file name; the player shows up to 80 characters).
  - **Publish a new version of an existing item** (personal or team folder).
  - **Publish locally for manual upload**, also used when a firewall blocks direct publishing.
  - Source: [Articulate Support: Publishing a Course to Review 360 (updated 2026-01-16)](https://www.articulatesupport.com/article/Storyline-360-Publishing-a-Course-to-Review-360)
- Options on the tab:
  - An **"Upload project file to Review 360"** checkbox (a source backup that teammates can download).
  - Thumbnail: the first slide by default, or another slide or picture via Web tab > Project Info.
  - Quality and Publish scope, as in Section 1.
  - Source: [same](https://www.articulatesupport.com/article/Storyline-360-Publishing-a-Course-to-Review-360)
- After publishing: **View Project** and **Copy Link**. There is a 5 GB limit per project. — [same](https://www.articulatesupport.com/article/Storyline-360-Publishing-a-Course-to-Review-360)
- Comments are tied to slides. When a slide is deleted, its comments move to a "Scene not found" section. The **Disable comments** option sits in the ellipsis menu. Sharing uses **Share** to copy a public link, an optional **Set a password**, or restriction to specific users. — [same](https://www.articulatesupport.com/article/Storyline-360-Publishing-a-Course-to-Review-360)
- Version behavior:
  - Comments carry forward: you see the selected version's comments plus all earlier ones.
  - Comments on previous versions can't be added, edited, deleted, resolved or reopened.
  - **Restore** is destructive: it deletes newer versions and their comments.
  - I found no built-in version comparison; users request it as a feature.
  - Source: search snippets of [Using Integrated Review 360 Comments](https://community.articulate.com/kb/user-guides/storyline-360-using-integrated-review-360-comments/1130908) and [Review 360 versions idea](https://community.articulate.com/discussions/share-ideas/review-360-versions/1206772)
- The Comments panel inside Storyline 360 works only for courses published to Review 360. You can resolve comments there. It is exclusive to Storyline 360 as of July 2023. — snippet of [New in Storyline 360: Integrated Review 360 Comments](https://community.articulate.com/discussions/discuss/new-in-storyline-360-integrated-review-360-comments/890060)
- Team Slides shares slides, scenes and whole projects with teammates from inside Storyline. Sharing is limited to your own team, not across teams. — snippet of [Articulate 360 Teams: Collaborating](https://community.articulate.com/kb/user-guides/articulate-360-teams-collaborating-on-e-learning-projects/1129891)
- Third-party evidence that version diffing is wanted: the open-source Chrome extension "Storyline Review Tools" adds the following to Review 360.
  - "Changes since an earlier version" (per-slide diffs).
  - Free menu navigation and seekbar or Next/Prev unlocks.
  - Quiz-answer lists, a completion explainer, and per-slide text copy.
  - Source: [willswords/storyline-review-tools](https://github.com/willswords/storyline-review-tools)
- [vladimyr/articulate-review-cli](https://github.com/vladimyr/articulate-review-cli) downloads published story archives from `360.articulate.com/review/content` by storyId.

### Inferences
- A parity clone needs these Review features:
  - Slide-anchored threaded comments.
  - Versions with carried-forward read-only history.
  - Destructive restore.
  - Password or user-restricted share links.
  - An in-editor comments panel with a resolve action.
  - Optionally a version diff, which would beat Articulate.

### Gaps
- I couldn't fetch full Review 360 docs (replies, @mentions, attachments, reviewer guest identity, comment statuses), because the community KB is blocked.
- I found no detail on Team Slides mechanics, such as how updates propagate or whether shared slides are linked or copied, or on 2025–2026 changes.

## 4. .story file format internals and open-source tools

### Takeaway
A `.story` file is an OPC package (ZIP + XML parts + `_rels`, like .pptx) with no encryption. It contains:
- `story/story.xml`: scenes (`sceneLst`/`scene`/`sldId`), variables (`varLst`), the quiz manager, slide size and the media registry.
- `story/_rels/story.xml.rels`.
- `story/slides/slide*.xml`, each with its own `_rels`.
- `story/slideLayouts/` and `story/media/`.
- `[Content_Types].xml` and docProps.

Slides contain `shapeLst`, `stateLst`, `trigLst`, layers (`sldLayerLst` > `sldLayer`/`feedBackLayer`), and question elements named `*Intr`. Rich text is an embedded, escaped XML `Document` string. Two recent open-source projects read the format: elabora-core (Apache-2.0) and storyline_MCP (MIT), which also writes it.

### Cited Findings
- Package basics:
  - Rename the file to `.zip` to see a `story/` folder; `media/` holds graphics and video.
  - Re-zipping and renaming produced a working file for one user. Image refs are scattered, so raw edits are fragile.
  - A .story can't be rebuilt from published output.
  - Sources: community snippets ([1](https://community.articulate.com/discussions/discuss/bulk-export-of-vtt-closed-captions-storyline-360/821031/replies/821060), [2](https://community.articulate.com/discussions/discuss/rebuilding-story-files-from-output-folder-contents/568715/replies/568722), [3](https://community.articulate.com/discussions/discuss/how-do-i-open-in-storyline-from-a-zip-file/283777)); [fileinfo .story](https://fileinfo.com/extension/story)
- From the storyline_MCP `package.py` (Storyline 360 writer, verified against a 294-file corpus, Aug–Sep 2026):
  - Parts: `story/story.xml`, `story/_rels/story.xml.rels`, `story/slides/slide*.xml`, `story/slides/_rels/<slide>.xml.rels`, `story/slideLayouts/*.xml` and `[Content_Types].xml`.
  - XML declaration: `<?xml version="1.0" encoding="utf-8" standalone="yes"?>`.
  - Every XML and .rels part must start with a UTF-8 BOM. Otherwise Storyline reports "This project is invalid or corrupt and cannot be opened."
  - Every slide XML needs a matching .rels file.
  - Some parts are stored uncompressed, so new parts should copy a sibling's compression type.
  - Slides' `layoutG` must reference an existing slideLayout.
  - Namespaced parts (Content_Types, rels) should be written as exact bytes.
  - Storyline locks the file while it's open.
  - Source: [efee7946-cmd/storyline_MCP package.py](https://github.com/efee7946-cmd/storyline_MCP/blob/HEAD/storyline-mcp/storyline_mcp/package.py)
- From elabora-core `storyline-source.ts`, checked on Storyline 3 projects and against storyline_MCP's 360 writer (repo pushed 2026-11-22):
  - **story.xml**:
    - `varLst/var@g,name,type('user'…),dataType(bool|num|…),val`
    - `quizMgr/quiz@passPct`
    - `propLst/sz@w,h`
    - `sceneLst/scene@g,name` > `sldId`, whose text is a rel Id resolved via story.xml.rels
  - **Media registry**: `media|video|audio@g,bytes,displayName,origFile,source,type` with `md5Checksum/stream`. Matched to `story/media/` files by MD5, else by size. Video parts are named `.mpeg` but hold MP4.
  - **Slide**: `@g,name`; `note`; `shapeLst`; `trigLst`; `sldLayerLst`.
  - **Layer**: `sldLayer`/`feedBackLayer`, each a mini-slide with `tmProps`, `tmCtxLst`, `sz`, `bg`, `shapeLst`, `trigLst` and `trans`.
  - **Shapes**:
    - Common: `@g,name,zOrder,initState('Hidden'),assetG,parentG`; `loc@l,t,r,b`; `sldSz@w,h`; `stateLst/state@g,name`; `tmCtxLst/*@start(ms)`; `text` (rich `Document`); `plain`; `alt`.
    - Tags: `pic`, `char`, `video`, `sound`, `btn`, `web`, `textEntry`, `group` (with nested `shapeLst`), `rsltsIntr` (result slide).
  - **Built-in states**: Normal, Hover, Down, Visited, Disabled, Selected, Hidden, Drag Over, Drop Correct, Drop Incorrect, Review, and the combined variants.
  - **Question tags**:
    - Single choice: `multiChoiceIntr`, `trueFalseIntr`, `freePickOneIntr`, `pickOneIntr`.
    - Multiple choice: `multiResponseIntr`, `freePickManyIntr`, `pickManyIntr`.
    - Others: `shortAnswerIntr`, `freeTextEntryIntr`, `fillInIntr`, `dragDropIntr`, `matchDropDownIntr`, `matchDragDropIntr`, `seqDropDownIntr`, `seqDragDropIntr`, `numericEntryIntr`, `hotSpotIntr`, `freeHotSpotIntr`, `wordBankIntr`, `likertIntr`, `essay`.
    - Question structure: `intrProps@titleBoxG,attempts`, `childLst/g`, option `scoreData@correct`.
    - Control parts: `intrTitleTextBox`, `intrTextEntryBox`, `feedBackBtn`, `rsltBtn`, `dragDropPnl`, `radio`, `checkMark`.
  - **Triggers**: `trig@g` > `data@event,action,enabled,target,actSubType`.
    - Events: OnClick, OnStart, OnEnd, OnVariableValueChange, OnMediaComplete, and others.
    - Actions:
      - `jumpToSlide` (`slide@jumpG`; actSubType next/prev)
      - `showSubSlide` / `hideSubSlide` (`sldLayer@showG|hideG`)
      - `adjustVar` (`other@varG,op(ass|add|sub…),useVar,boolVal,dblVal,varVal1`)
      - `changeShapeState` (`shape@setStateName,setStateG,shapeG`)
      - `exitProject`, `executeJavaScript`, `jumpToFileUrl`, `submitInteraction`, `SubmitQuizSL`, `Move` (motion path), `LightboxSlide`
    - Conditions: `condLst/trigCond@varG,op(eq|noteq|gt|gte|lt|lte),andOr,boolVal,floatVal1,strVal1`, or a `shapeState` child.
    - The null GUID is `00000000-0000-0000-0000-000000000000`.
  - **Rich text**: an XML `Document > Content > Block(Style/ListStyle@ListType) > Span@Text > Style@FontFamily,FontSize,FontIsBold,FontIsItalic`, stored as an entity-escaped string (sometimes double-escaped).
  - Source: [elabora-core storyline-source.ts](https://github.com/aureliendossantos/elabora-core/blob/HEAD/packages/core/src/import/storyline-source.ts)
- Tag counts in storyline_MCP's 294-file corpus:
  - freePickOneIntr 476
  - freePickManyIntr 58
  - dragDropIntr 43
  - rsltsIntr 46
  - freeTextEntryIntr 5
  - freeHotSpotIntr 5
  - `matchDropDownIntr` and `seqDropDownIntr` appeared zero times; their names are unverified guesses.
  - Source: [storyline_MCP model.py](https://github.com/efee7946-cmd/storyline_MCP/blob/HEAD/storyline-mcp/storyline_mcp/model.py)
- storyline_MCP ships seed XML for slide parts: `btn.xml`, `layer.xml`, `pic.xml`, `oval.xml`, `line.xml` and question seeds such as `question_freePickOneIntr_2.xml`. It is a useful reference corpus. Its README is in Turkish and says Storyline has no plugin API, so it reads and writes the OPC package directly; it was verified on a clean clone 2026-09-05. — [storyline_MCP](https://github.com/efee7946-cmd/storyline_MCP)
- Other parsers of published output (not .story):
  - [Deux-AI/scorm-search storyline extractor](https://github.com/Deux-AI/scorm-search)
  - [TappNetwork/Filament-LMS ArticulateSlideContentExtractor.php](https://github.com/TappNetwork/Filament-LMS)
  - [Project-Silip](https://github.com/ClydeQue/Project-Silip)
  - [ZaxbyHub/trainingapp packtool](https://github.com/ZaxbyHub/trainingapp)
  - Found via GitHub code search for `globalProvideData`.
- Translation:
  - Storyline exports text as Word (.docx) or XLIFF (1.2 or 2.0) and re-imports it.
  - Articulate recommends XLIFF for lists and custom paragraph spacing.
  - Users report XLIFF line-break and list bugs.
  - Sources: [Articulate Support: Use XLIFF if your project has lists](https://access.articulate.com/support/article/Storyline-and-Studio-Use-XLIFF-Translation-If-Your-Project-Has-Lists-or-Custom-Paragraph-Spacing); community snippets ([1](https://community.articulate.com/discussions/discuss/translation-with-word-vs-xliff-2-0/809360))
- "Articulate Localization" is listed as a separate product in the Articulate Support product menu (observed 2026-11). — [articulatesupport.com nav](https://www.articulatesupport.com/article/Storyline-360-Publishing-a-Course-to-Review-360)

### Inferences
- A .story importer is feasible. Base it on elabora-core's reader (Apache-2.0, permissive) and use storyline_MCP's seeds and writer rules as ground truth for 360-era files. Expect gaps in drag-drop, matching, sequence, hotspot and motion-path detail.
- Exporting a .story requires preserving BOMs, per-slide rels, compression types and valid layout GUIDs.

### Gaps
- I found no documentation of these parts:
  - `[Content_Types].xml` entries.
  - The `docProps` contents.
  - Theme, master and slideLayout schemas.
  - Animation and transition XML.
  - Motion-path geometry.
  - The player or "frame" settings part.
  - Version markers inside the package.
- Backwards compatibility is unverified. It is commonly understood that SL360 files open in SL3 only if saved with "Save as Storyline 3", and older SL files upgrade one-way. I did not confirm this this session.
- The Articulate Localization file format and workflow inside Storyline (2025–2026) and the project templates (.storytemplate) format were not researched successfully.
- I found no evidence of encryption. Some parts are stored uncompressed, but none are obfuscated.
