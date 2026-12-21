---
title: Translation glossaries
summary: Keep product names and key terms consistent in every language. Your organization's approved translations go to translators in the XLIFF file and to AI assistants, and imported translations are checked against them.
section: Sharing and publishing
order: 24.2
---

A translation glossary is your organization's list of terms with their approved translations, plus the names that should never be translated, such as your product and brand names. Use one whenever you [translate a course](/help/translation) and every translation uses the same words for the same things.

## Create a glossary

1. Go to **Brand kits** and select **Translation glossaries**.
2. Select **New glossary**, give it a name (for example "Product terms") and the language its terms are written in, usually your original courses' language.
3. Add terms. For each one, enter the approved translation in each language. Select **Add a language** to add a column. Check **Don't translate** for names that stay as they are in every language. Add a **Note** to give translators context ("the button label, not the verb").
4. Select **Save**.

![A translation glossary: each term with its German, Spanish and French translations, a product name marked Don't translate, and notes for translators.](/help/translation-glossaries.png "Translation glossaries")

Everyone in your organization can see and use glossaries. Editors and owners create and change them.

### Import and export as CSV

Most translation teams keep term lists in spreadsheets. Select **Import CSV…** to replace a glossary's terms with a CSV file, and **Download CSV** to get them back out. **CSV template** downloads an example to start from. The layout is:

| en | fr | de | do not translate | note |
| --- | --- | --- | --- | --- |
| sign in | se connecter | anmelden | | The action, not the page |
| Acme Cloud | | | yes | Product name |

- The first column's header is the language the terms are written in (`en`, `en-GB`…). The terms go below it.
- Each further column is headed by a language tag (`fr`, `de`, `es-MX`, `pt-BR`…) and holds the approved translations.
- **do not translate** (yes or blank) and **note** are optional.

Save the file as UTF-8 CSV so accented letters and other scripts come through.

## Use a glossary when you translate

In the editor, open **Language and translations**. Under **Export for translation**, choose the language and the **Glossary**, then select **Download XLIFF**. If your organization has only one glossary, it's chosen for you.

- **Translators see your terms beside the text.** Each piece of text in the XLIFF file carries the glossary terms it uses with their approved translation, in the standard XLIFF glossary format. Translation tools such as Trados, memoQ and Phrase show them next to the segment. Terms marked **Don't translate** say so.
- **Imports are checked.** When you import the translated file with the same glossary chosen, Carmia lists the places where a term's approved translation wasn't used, or a "don't translate" name was changed. The translation is still imported, so you can fix those places in your translation tool and import again.

A term matches as a whole word, in any capitalization. Longer terms win: in "Acme Cloud", only the "Acme Cloud" entry applies, not "Acme". The language fallback is the same as in the player: a glossary column for `fr` serves `fr-CA` too, unless the glossary also has an `fr-CA` column.

## With an AI assistant

Tell your assistant which glossary to use: "translate this course into French using the Product terms glossary". It calls `get_translation_units` with the glossary, which returns the terms the course uses and what to write for each. `apply_translation` with the same glossary reports any place that doesn't follow it, so the assistant can fix them before it finishes.

Assistants can also manage glossaries: `list_translation_glossaries`, `get_translation_glossary`, `save_translation_glossary` (create, replace, add or change terms, remove terms, or import CSV) and `delete_translation_glossary`.

## Things to know

- A glossary guides translation; it doesn't rewrite text on its own. Changing a glossary doesn't change translations you've already imported. Export again and import the corrected file.
- A glossary holds up to 5,000 terms. Use separate glossaries for separate products or audiences if you need more.
- Glossary terms (this page) are different from a course's **Glossary** of definitions that learners see. Those definitions are part of the course text and are translated with it.
