---
title: Themes and brand kits
summary: Starter themes, importing your brand from a website or files, locks, fonts, and keeping courses in sync.
section: Look and brand
order: 3
---

## Themes

Every course has a theme: fonts, colors, corner shapes, light or dark, and a motion personality (calm, crisp, playful or cinematic). Select **Theme** at the top of the editor to pick one of the **Starter themes** or your **Brand kits**, or to change anything about the look with a live preview. See [Theme mode](/help/theme-mode).

Whatever colors you choose, Carmia solves text and button colors on every background so they meet WCAG AA contrast.

## Brand kits

A brand kit is your organization's theme plus its voice: colors, fonts, logo, shape, motion, and guidance for writers and AI assistants (voice and tone, do's and don'ts, imagery). Find them under **Brand kits** in the sidebar.

![A brand kit with a live preview in the real player.](/help/brand-kits.png "A brand kit")

### Create a kit

**New brand kit** offers four starting points:

- **Website**: paste your site's address. Carmia opens the site, reads its colors, buttons, fonts and logo, and checks every color for contrast. Takes a few seconds.
- **File**: design tokens (DTCG / Tokens Studio / Figma JSON), CSS variables, a Tailwind theme, or a Claude brand skill (`SKILL.md` or `.zip`).
- **Paste**: brand guidelines in Markdown, a `SKILL.md`, token JSON or CSS.
- **Start blank**: set it up yourself.

Check the result against the preview and adjust it. The kit's sections are down the left; the preview shows a sample course in the real player, on a desktop, tablet or phone, in light or dark.

- **Colors**: primary, secondary, accent, neutral and **Headings** (the color of headings and titles; leave it empty for near-black); **Text on the primary color** (Auto, Light text or Dark text, like Rise's Contrast); and the **Brand palette**, extra named colors offered in every color picker of courses that use the kit.
- **Fonts**: **Headings** and **Body text**, from your organization's [font library](/help/font-library) or 1,900+ open fonts, self-hosted.
- **Logo**, **Style** (corners, motion, default appearance), **Voice** (guidance for writers and AI assistants) and **Settings**.

### Fonts and licenses

Open fonts (Google Fonts) are copied into Carmia and served with your courses. A font found on your website that isn't open is only used if you confirm your organization's license allows embedding; otherwise a close open stand-in is suggested. For a licensed family with many weights, upload it once to the [font library](/help/font-library) and choose it in any kit.

### Apply by default

In a kit's **Settings**, owners can turn on **Use for new courses**: new courses start in that kit. One kit at a time is the default; it's marked **Applied by default** on the Brand kits page.

### Who can manage brands

On the Brand kits page, owners choose **Who can manage brands**: **Owners and editors** (the default) or **Owners only**. It covers creating, editing and deleting kits and the font library. Everyone can still apply a kit to the courses they edit.

### Brand colors in color pickers

Every color picker in a course (block backgrounds, text highlights, header colors and so on) offers the course's brand colors, one click away. They come from the kit's colors and palette, and you can change them in [Theme mode](/help/theme-mode) under **Colors**.

### Locks

Owners can **lock** parts of a kit (colors, typography, shape, light/dark, motion, logo). Courses using a locked kit can't change those parts, whether a person or an AI assistant tries, and only owners can edit a locked kit.

### Keeping courses up to date

Courses keep a copy of the kit they use. When the kit changes, **Sync brand** appears at the top of the editor in courses using it; select it to update that course.

### Export a kit

Download a kit as design tokens (DTCG JSON), CSS variables, a Tailwind v4 theme, or a Claude skill package, to use the same brand in other tools.
