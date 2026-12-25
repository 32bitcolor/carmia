---
title: Languages and translation
summary: Set a course's language (including right-to-left), send it to translators as XLIFF, and import translated copies.
section: Translation
order: 1
---

Every course has a language. A translation is a copy of the course in another language, linked to the original. You can make one with your translators' tools (XLIFF files) or with an AI assistant.

![The Language and translations dialog: the course language, the list of translations, XLIFF export and import](/help/translations.png)

Open it from **Export → Language and translations…**.

## The course's language

**Course language** tells browsers and screen readers what language the course is in. It also sets:

- **Text direction.** Arabic, Hebrew, Persian and Urdu courses are laid out right to left. The menu moves to the right, text starts from the right, and arrows point the way the text reads. Pictures, videos and before/after sliders aren't mirrored.
- **Number formats** and plural rules for the player's own text, such as "1 lesson" and "3 lessons".
- **The player's buttons and messages** ("Start course", "Question 2 of 5"…). They're translated along with the course content. A course in English uses the English defaults.

## Translating with XLIFF

XLIFF is the standard file format of translation tools such as Trados, memoQ, Phrase, Crowdin and Weblate.

1. Under **Export for translation**, choose the language to translate into and, if your organization has one, a [translation glossary](/help/translation-glossaries). Then select **Download XLIFF**.
2. Send the `.xlf` file to your translators. It holds every piece of text learners see: titles, body text, choices and feedback, alt text, glossary terms, footnotes, and the player's own buttons and messages. Formatting and links travel as protected tags, so translators can move them but not break them. File names, links and code stay out of the file.
3. When the translated file comes back, choose **Import a translation**. Carmia creates the translation as a new course, or updates it if it already exists, and tells you how much was translated.

The translation opens like any other course, and it's listed in this dialog. If someone hasn't shared a translation with you, you see its language but not its title, and you can't publish it with the course. Its theme, pictures, quiz answers and tracking settings come from the original course.

## Keeping translations up to date

A translation is always rebuilt from the original course's current content plus the translated text. So:

- **New content comes along.** Blocks added to the original appear in the translation in the original's language until they're translated. Export again: the file is filled in with the existing translation, so translators only need to work on what's new.
- **Changed text is flagged.** If text changed in the original after the file was exported, the import tells you how many pieces were affected, so you can check them.
- **Edit the original, not the translation.** Edits made directly in a translation are replaced at the next import. Fix wording in your translation tool and import again.

## With an AI assistant

Ask your assistant to "translate this course into German". It uses `get_translation_units` to read the text and `apply_translation` to create or update the translation. It can work through a long course in several passes. The same rules apply as for XLIFF imports. Mention your glossary ("use the Product terms glossary") and the assistant follows its approved terms and checks its work against them.

## Things to know

- Translations are listed only on the original course. A translation's dialog links back to its original.
- Text that's identical in both languages (names, product terms) counts as untranslated in the summary. That's harmless: it reads the same either way.
- To publish the course and its translations **in one package** (learners choose their language at launch), see [Multi-language courses](/help/multi-language-publishing).
- Review links work for translations too: create them from the translated course. Reviewers can [suggest new wording](/help/preview-and-review#suggested-wording), which you apply with one click. So do one-language packages and share links.
