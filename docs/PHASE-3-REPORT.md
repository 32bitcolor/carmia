# Phase 3 report: Brand kits

**Status:** complete, deployed to dev (prod stays on Phase 0). Plan: [`PHASE-3.md`](PHASE-3.md).

## Exit criterion

> Import jumpcloud.com and a Claude brand skill. Each should produce a correct, AA-compliant kit, and an agent should be able to apply it to a course in one MCP call.

`apps/studio/tests/brand.e2e.mjs` drives the real MCP server with the official SDK client. All 19 checks pass.

| Check | Result |
|---|---|
| `import_brand_kit { url: "jumpcloud.com" }` | 4.6 s. Name "JumpCloud", primary `#002b49` (JumpCloud navy), accent `#485fc7`, slate neutral `#202d38`, header logo captured as a transparent image, heading weight 600 |
| JumpCloud's typeface | Canada Type Gibson (Adobe Fonts, licensed) is recorded as the *intended* font. Mulish (OFL, self-hosted) stands in for it. Adobe Fonts files are never offered for download |
| `import_brand_kit { files: { "SKILL.md": … } }` (a Claude brand-guidelines skill) | Primary `#d97757`, secondary `#6a9bcc`, accent `#788c5d`, neutral `#b0aea5`. Poppins and Lora are self-hosted from Google Fonts, with Lora detected as a serif from "(with Georgia fallback)". Voice and don'ts extracted |
| AA | 96 of 96 colour pairs pass for both kits (6 surfaces × 2 modes × 8 pairs) |
| `apply_brand_kit { course_id, kit_id }` | One call. The course theme snapshot carries the kit reference, colours and font files, and the reply includes the kit's voice guidance so the agent writes on-brand |
| Locks | With colours locked, `set_theme` changing the primary is refused, while unlocked parts (mode) still change |
| Skill export round trip | The JumpCloud kit exported as a Claude skill package (167 KB: SKILL.md, tokens, CSS, Tailwind, logo PNGs, Mulish woff2) and re-imported gives the same colours, fonts and logo |

**Other real sites:** the same scraper was run on four more sites.

| Site | Primary | Others |
|---|---|---|
| stripe.com | `#533afd` ✓ | secondary `#061b31` (Stripe's deep navy) |
| duolingo.com | `#58cc02` ✓ | accent `#1cb0f6` |
| atlassian.com | `#1868db` ✓ | — |
| anthropic.com | `#d97757` ✓ | warm neutral `#5e5d59` |

## What was built

**`packages/brand` (MIT, 29 tests)**
- **Model:** `BrandKit` holds:
  - colours: four roles plus a reference palette
  - heading and body fonts: source, embedded files, licence status, intended family, site files
  - shape, mode, motion and base theme
  - logos: light, dark and mark
  - guidance: voice, do/don't, imagery
  - locks
  - provenance: source, a confidence per field, notes, and a screenshot of the source page
- **Inference:** `inferColors()` weighs explicit roles, then token names, then surrounding words, then prominence. It rejects pale tints of the primary as secondary colours and prefers tinted greys over pure black for neutrals. It leaves a role empty rather than guess.
- **Importers:**
  - site facts
  - DTCG 2025.10 (aliases, colour objects), Tokens Studio, Style Dictionary, Figma variables
  - CSS variables, Tailwind v4 `@theme`, shadcn HSL triplets, `tailwind.config.js` (scanned, never executed)
  - Markdown skill packages: tables, "Label: #hex" lines, typography lines, guidance sections, code fences, plus logo and font files in zips
- **Exporters:** DTCG tokens, CSS variables, Tailwind v4 `@theme`, Claude skill `SKILL.md`.
- **Applying:** `kitToTheme` and `applyKit` produce a self-contained snapshot. `lockViolations` enforces locks. `contrastReport` explains in plain language what the solver moved. `brandSampleCourse` is the preview course.

**Theme engine**
- Self-hosted `@font-face`, emitted by `themeToCss` with unicode-range subsets. The editor canvas, preview and exports all get brand fonts the same way. Exported courses load them offline from `file://` (verified).
- The brand neutral tints every grey, and font fallback category and heading weight are supported.
- Buttons now use the **exact** brand colour when its label passes AA and the button has 3:1 against its background; before, they used the darkened link colour. All player gates still pass, visual baselines included.

**Renderer:** a new `/scrape` endpoint:
- Visible colours weighted by area; fixed overlays such as cookie banners and chat widgets are ignored.
- CTA buttons, including fills painted by pseudo-elements.
- Link colours, heading and body fonts.
- `:root` variables and `@font-face` rules read from the raw stylesheets.
- The logo, screenshotted with a transparent background, plus icons and `og:image`.
- It takes about 4 s per site.

**Studio**
- **Brand kits page:** logo, swatch strip, fonts and default badge.
- **Import dialog:** website, upload (zip / json / css / md / tailwind config), paste, or blank.
- **Kit editor:**
  - import notes and an AA report
  - colour roles with "Check" badges on low-confidence guesses, and the found palette ("use as…")
  - font cards: search across 1,900+ Google Fonts, self-hosted on pick; upload files; or confirm a licence to import the website's own font
  - three logo slots, style controls, voice and guidance
  - locks (owners), versions, the download menu, and a live preview in the real player (lesson or cover, light or dark)
- **Course workspace:** the theme menu lists brand kits above starter themes. It is disabled with a lock icon when the course's kit is locked, and shows a "Sync brand" button when the kit has a newer version.
- **New courses** start from the default kit, in both the UI and MCP.
- **Assets:** font uploads, with magic bytes checked. SVG uploads are accepted but always rasterised; they are never stored or served as SVG.

**MCP:** 7 new tools: `list_brand_kits`, `get_brand_kit`, `import_brand_kit`, `create_brand_kit`, `update_brand_kit`, `apply_brand_kit`, `preview_brand_kit`.
- `create_course` takes `brand_kit_id`.
- `set_theme` respects locks.
- The server instructions tell agents to check for a kit first and to follow its voice guidance.

## Decisions worth knowing

- **Courses snapshot their kit.** Editing a kit doesn't silently restyle published courses. The editor offers "Sync brand", and `apply_brand_kit` re-applies.
- **Font licensing is conservative:**
  - Google Fonts (OFL) and bundled fonts are embedded automatically.
  - A website's own fonts are only downloaded after a person ticks "my organisation has a licence that allows embedding".
  - Adobe Fonts, fonts.com and Hoefler CDN files are never offered.
  - Commercial typefaces get a matched stand-in (e.g. Proxima Nova → Montserrat, Söhne → Inter, Gibson → Mulish), and the real name is kept so it can be swapped later.
- **"LLM-assisted extraction" is the agent itself.** Over MCP, Claude or ChatGPT reads brand guidelines and passes structured fields to `create_brand_kit` or `update_brand_kit`, so no API key is stored in CourseForge. The deterministic parser covers uploads made without an agent.
- **Who can edit kits:** owners can edit any kit. Editors can edit unlocked kits. Only owners can lock or unlock a kit and choose the default.

## Security

- User and agent URLs: http(s) only, no credentials, no IP literals or internal TLDs, and every DNS answer must be public. This is re-checked on each redirect hop and the body is size-capped (`lib/net.ts`).
- Scraping honours robots.txt (CourseForgeBot-specific rules first, then `*`).
- The renderer re-checks every request the page makes, aborts any to private addresses, and refuses a page whose redirect chain touched one. It blocks media, websockets and service workers.
- Zip uploads are capped at 400 files and 60 MB unzipped, with only expected file types extracted.
- Font family names and URLs are escaped in generated CSS, so they can't break out of the `<style>` element.
- **Residual risk:** DNS rebinding between the check and the connection is possible in principle, and Chromium follows redirects before the renderer can veto them. The worst case is a blind GET; the response is discarded and nothing is returned. Pinning resolved addresses would close it, and is a later hardening item.

## Tests

| Gate | Result |
|---|---|
| Unit (`pnpm test`) | 72 passing (29 new brand tests, including a captured jumpcloud.com scrape as a regression fixture, and a contrast-contract sweep over 7 neutrals × 18 primaries × 2 modes) |
| Typecheck | clean (11 packages) |
| Studio Playwright | 4 passing (new: brand pages, import dialog, kit editor and font picker have zero axe violations) |
| Player Playwright | 66 passing (axe, keyboard, visual, motion) |
| Brand e2e over MCP | 19 of 19 |
| Dev | Deployed. Migration applied; scraper reaches the internet from the renderer container; private addresses refused; Google Fonts reachable from the studio |

## Known limitations / next

- **Brand PDF import** (plan §2.6 item 5) is deferred.
- **Scraping reads one page.** Secondary colours that only appear in images or gradients (e.g. Stripe's gradient) aren't detected.
- **Kit lists aren't live.** Kits changed elsewhere appear in an open course editor after a reload.
- **The validator doesn't yet check voice guidance:** agents receive it, but `validate_course` doesn't score it.
