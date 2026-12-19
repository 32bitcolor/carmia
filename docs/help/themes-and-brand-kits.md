---
title: Themes and brand kits
summary: Starter themes, importing your brand from a website or files, locks, fonts, and keeping courses in sync.
section: Building courses
order: 16
---

## Themes

Every course has a theme: fonts, colors, corner shapes, light or dark, and a motion personality (calm, crisp, playful or cinematic). Pick one from the theme menu at the top of the editor: **Starter themes** or your **Brand kits**.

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

Check the result against the preview and adjust: **Colors** (primary, secondary, accent, neutral), **Headings** and **Body text** fonts (1,900+ open fonts, self-hosted), **Corners**, **Motion**, **Default appearance**, and the **Voice and guidance**.

### Fonts and licenses

Open fonts (Google Fonts) are copied into Carmia and served with your courses. A font found on your website that isn't open is only used if you confirm your organization's license allows embedding; otherwise a close open stand-in is suggested.

### Use for new courses

**Use for new courses** makes a kit the default: new courses start in it.

### Locks

Owners can **lock** parts of a kit (colors, typography, shape, light/dark, motion, logo). Courses using a locked kit can't change those parts, whether a person or an AI assistant tries, and only owners can edit a locked kit.

### Keeping courses up to date

Courses keep a copy of the kit they use. When the kit changes, the theme menu shows **Sync brand** on courses using it; choose it to update that course.

### Export a kit

Download a kit as design tokens (DTCG JSON), CSS variables, a Tailwind v4 theme, or a Claude skill package, to use the same brand in other tools.
