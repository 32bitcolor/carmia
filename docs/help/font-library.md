---
title: Font library
summary: Upload your organization's own font families - every weight and italic - and use them in brand kits and courses.
section: Look and brand
order: 4
---

The **font library** holds your organization's own fonts, for brands that use fonts that aren't in Carmia or Google Fonts. Open it from **Brand kits → Font library**.

## Upload a font family

![The Font library: the upload area, and Lato with its Regular, Italic, Bold and Bold Italic styles converted to WOFF2](/help/font-library.png "Font library")

Fonts usually come as a family: Regular, Medium, Semibold, Bold, their italics and so on. Upload the whole family at once:

1. Confirm that your organization's font license allows embedding the fonts in web pages and e-learning. Most desktop-only licenses don't.
2. Drop the files on the upload area, or select **Choose files**. You can upload a **.zip** of the family, or several **.ttf**, **.otf**, **.woff** or **.woff2** files.

Carmia reads each file to find its family name, its weight (Thin 100 to Black 900) and whether it's italic, and groups the files into families. A variable font (one file with every weight) works too. Files are converted to WOFF2, the smallest web format, where possible.

Limits: 10 MB per font file, 40 MB per zip, up to 48 styles per family and 200 families.

## Manage families

Each family shows every style it has, drawn in the font. You can:

- Type your own **sample** text.
- **Rename** the family.
- Choose its **Fallback** (sans serif, serif or monospace): what shows for a moment while the font loads.
- **Remove** a single style, or **Delete** the whole family.

Deleting a font from the library doesn't change courses that already use it: they keep their own copy.

## Use your fonts

Library fonts appear first in every font picker: in a brand kit's **Fonts**, and in [Theme mode](/help/theme-mode)'s **Fonts**. To use one for just a few words, select them and pick it under **Font** in the [formatting toolbar](/help/editor-basics#formatting-text). When you choose one, the course takes only the weights and styles it needs.

When you export a course (SCORM, xAPI, cmi5 or a web package), the font files it uses go into the package, so the course looks right in any LMS, even offline.

## Who can upload

Owners and editors can manage the font library and brand kits, unless an owner has chosen **Owners only** under **Who can manage brands** on the Brand kits page.
