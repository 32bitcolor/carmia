---
title: Multi-language courses (one package, every language)
summary: Publish a course and its translations together in one LMS package, website, share link, live package or LMS link. Learners choose their language at launch and can switch any time, keeping their progress.
section: Sharing and publishing
order: 24.5
---

Once a course has [translations](/help/translation), you don't need a separate package for each language. One package can hold them all: an LMS package, a website, a share link, a live package or an LMS link. Learners choose their language when they open the course, and they can switch later from the menu. Your LMS sees one course, with one completion and one score, whichever language each learner uses.

## Publish every language together

Publish from the original course (the one you translated from). Wherever you publish, a **Languages** field lists the course's translations. Tick the ones to include:

- **Export → LMS package…** for a full or live SCORM 1.2, SCORM 2004, xAPI or cmi5 package.
- **Export → Share link…** for a public web link.
- **Export → LMS link (LTI)…** to offer the course to your connected LMSs.
- **Export → Language and translations… → Publish every language together** for a website (.zip). All translations are ticked here to begin with.

![The Languages field in the Share link dialog: English (this course, always included), with Arabic and French ticked.](/help/publish-languages.png "Languages")

The Languages field appears only when the course has translations. Open a translation's publish dialogs and you'll see a link back to the original instead: languages are published together from there.

## What learners see

- **A language picker at first launch.** It lists each language in its own words (English, Français, العربية…) with the course title in that language. The learner's browser language is selected to begin with if the package has it. Otherwise the original's language is.
- **Language in the menu.** The course menu (or the display settings button in microlearning and Training Decks) has a **Language** entry. The cover page has one too. The choice is saved with the learner's progress, so they aren't asked again.
- **Training Decks.** A presenter picks the language in the deck; its presenter view opens in that language and follows any change. Live questions (**Ask the room**) are presented from the editor, so they use the language of the course you present: present a translation to ask the room in its language. See [Training Decks](/help/training-decks).
- **Everything follows the language.** That includes the content, the player's own buttons and messages, number formats, and text direction. An Arabic or Hebrew translation is laid out right to left, and switching back to English lays it out left to right again. The picker's own words (**Language**, **Choose your language**, and the note about finished lessons) are translated like the rest of the player's text. A translation made before they existed shows built-in wording for about 25 common languages until you translate them yourself: export its XLIFF again, or use `get_translation_units` with `only_untranslated`, to pick them up.

![The language picker at first launch: English, العربية and Français, each with the course title in that language. French, the browser's language, is selected.](/help/player-language-picker.png "Language picker")

![The same course switched to Arabic from the menu: the lesson, the menu and the player's own labels in Arabic, laid out right to left.](/help/player-arabic.png "Arabic, right to left")

- **A direct link to one language.** Add `?lang=` and a language tag to a share link, for example `…/s/abc123?lang=fr`. It opens in that language without asking.

## Progress when switching

Every language is built from the original course's current structure, with that translation's text, at the moment you publish. All languages therefore have the same lessons, blocks and questions. When a learner switches language, they keep everything: completed lessons, where they were, and quiz attempts. Their result counts once.

This has a few consequences:

- **Content that isn't translated yet** shows in the original's language in that translation, just as it does in the translation course itself. Finish the translation (with XLIFF or an AI assistant), then publish again.
- **Structure comes from the original.** Lessons or blocks added only to a translation aren't published. Add them to the original, then update the translation.
- **Progress is never thrown away.** Should a learner's saved progress ever include lessons that a language doesn't have, the picker says so under that language ("Some lessons you finished aren't in this language"). That progress is kept and counts again when they switch back.

## Updating

- **Live packages, share links and LMS links:** **Publish update** republishes the original and every language in the package, each from its current translation. To add or remove languages, choose **Change languages** on the package, tick the languages, then select **Publish with these languages**. If a translation was deleted, it's left out of the next update.
- **Full LMS packages and websites:** export again and replace the old one. Learners' saved language and progress carry over, as for any updated package.

## In your LMS

- **One course, one result.** SCORM packages have one SCO. xAPI and cmi5 packages use one activity ID, whichever language a learner uses. Statements and question descriptions are in the learner's language.
- **Titles in every language.** The cmi5 course structure and the xAPI `tincan.xml` file name the course in each language included, for LMSs that show titles in the learner's language. The SCORM manifest uses the original's title.
- **The learner's language** is saved in the progress data, under SCORM's 4,096-character limit.

## With an AI assistant

Ask your assistant to "publish this course with its French and German translations as a SCORM package", or "share it in every language". The publishing tools take a `languages` list: language tags such as `["fr", "de"]`, or `["all"]`. Those tools are `export_course`, `create_live_package`, `publish_live_package`, `create_share_link`, `publish_share_link`, `offer_course_to_lms` and `publish_lms_link`. Each package's languages are listed by `list_live_packages`, `list_share_links` and `list_lms_links`. See the [MCP tool reference](/help/mcp-reference).

## Things to know

- **The package size grows** with each language, mostly by its text. Pictures and media that are the same in every language are included only once.
- **Fonts and theme** come from the original course, so every language looks the same. For scripts your brand fonts don't cover, the learner's device supplies matching system fonts.
- **PDF exports and course files** are one language each. Export them from the translation you need.
