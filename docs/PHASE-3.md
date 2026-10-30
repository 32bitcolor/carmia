# Phase 3: Brand kits

**Exit criterion (plan §2.11):** import jumpcloud.com and a Claude brand skill. Each should produce a correct, AA-compliant kit, and an agent should be able to apply it to a course in one MCP call.

## Model

A brand kit (`packages/brand`, MIT) is an org-level document stored in Postgres (`BrandKit`). It is versioned: every save increments `version`.

| Part | Contents |
|---|---|
| colours | `primary`, `secondary`, `accent` and `neutral` (the tint of the greys), plus every discovered colour as a reference palette |
| typography | heading and body faces: family, fallback category, heading weight, source (bundled / google / upload / site / system), asset-backed `@font-face` files, licence status |
| shape, mode, motion, base | Corner style, light/dark, motion personality, and the starter theme whose structure the kit builds on (card style, heading scale) |
| logos | Primary, on-dark and mark images. Transparent WebP, captured from the element itself |
| guidance | Voice and tone, do/don't lists, imagery style. Agents read this before writing |
| locks | colours / typography / shape / mode / motion / logo. Course authors and agents can't override a locked part |
| provenance | Source, origin, a confidence per field, and importer notes |

**Applying a kit:** this snapshots it into `course.theme`, adding `brand.*`, `fonts` (font faces) and `kit {id, name, version, locks}`. It also sets `course.cover.logo`. The course document stays self-contained, so exports carry the fonts and logo, and the player needs no network. `themeToCss` emits the `@font-face` rules, so the editor canvas, the preview and exports all load brand fonts the same way.

## Importers

Each importer produces a draft kit with confidence scores and notes, which a person then reviews in the editor.

1. **Website URL:** the renderer gets a `/scrape` endpoint that drives Playwright. It honours robots.txt and blocks private addresses on every request. It reads:
   - CSS custom properties
   - computed styles of body, headings, links, CTA buttons and the header
   - colours weighted by area
   - `@font-face` declarations
   - logo candidates, screenshotted as transparent PNGs
   - `theme-color`

   Inference then assigns the roles.
2. **Token files:** DTCG (`$value`), Tokens Studio / Style Dictionary (`value`), Figma variable exports. Aliases are resolved.
3. **Code:** CSS variable sheets, Tailwind v4 `@theme`, shadcn HSL triplets.
4. **Claude/ChatGPT skill package:** a zip or folder, or pasted `SKILL.md` text. The parse is deterministic. Hex codes take their roles from the line and heading context. Font names are read from the typography lines. Voice, do/don't and imagery come from their headings. Code blocks go back through the token and CSS parsers. Logos and fonts packed in the zip are imported. Over MCP, the agent can also pass structured fields itself, so the agent acts as the LLM-assisted extractor and no separate API key is needed.
5. **Manual:** the kit editor, with a live preview.

Brand PDF import is deferred.

**Fonts:**
- Families available on Google Fonts (OFL) are downloaded as woff2 and self-hosted.
- Site-only web fonts are flagged as "licence unknown". They are imported only when a person confirms they hold the licence; otherwise a substitute is suggested.
- Uploads accept woff2, woff, ttf and otf (magic bytes are checked).

## Exports

- DTCG `tokens.json`
- CSS variables
- Tailwind v4 `@theme`
- A **Claude skill package** (zip with `SKILL.md`, logo, fonts, tokens and CSS), so the same brand drives Claude's other work

## Studio

- **Brand kits page:** a list of kits, an import dialog (URL / file / blank), and a default kit for new courses.
- **Kit editor:** a form with confidence badges, the live preview (real blocks rendered with the kit), an AA report (what the solver moved, and why), locks, exports, and version.
- **Course workspace:** a theme picker that lists brand kits, lock indicators on overridden controls, and a "kit updated, sync" prompt.

## MCP

New tools:
- `list_brand_kits`, `get_brand_kit` (includes the voice guidance)
- `import_brand_kit` (URL / files / text)
- `create_brand_kit`, `update_brand_kit`
- `apply_brand_kit` (one call)
- `preview_brand_kit` (screenshot of a sample lesson)

Changes to existing tools: `create_course` accepts `brand_kit_id`, and `set_theme` refuses changes to locked parts.

## Steps

1. Brand package: model, importers, inference and exporters, with fixtures and tests. Theme engine: font faces, neutral tint and fallbacks.
2. Studio storage: Prisma `BrandKit`, font uploads, Google Fonts fetcher, logo assets, DNS-checked remote fetch, renderer `/scrape`.
3. Studio UI: kits page, editor, preview, course theme picker, locks and sync.
4. MCP tools and the exit-criterion e2e (jumpcloud.com + a skill package), then docs and deploy to dev.
