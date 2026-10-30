# Open-Source Rise Alternative — Research & Build Plan

*Compiled 2026-10-29. Name: **CourseForge** (pending final confirmation). The old CourseSmith codebase was abandoned for quality and none of it is reused.*

---

# PART 1 — RESEARCH: Articulate Rise 360, as of October 2026

## 1.1 What Rise is now

- Browser-based, responsive, block-stacking course authoring. Part of **Articulate 360 AI** (Teams **$1,749/seat/yr**, Personal $1,449; AI avatar/translation credits extra, from $250 per 50k). Five seats cost about $8.7k/yr and 25 seats about $43.7k/yr.
- Articulate is shifting to an AI-first platform: a new prompt-first "AI dashboard" (Course / Scenario / Guide / Training Deck / Interactive Video), the **Nova** agent, and **Frontline** (cheap unlimited-seat AI training kits).
- **Their MCP connector (Sept 2026) is weak.** In Claude or ChatGPT it can only **create a draft outline** and **list or search trainings**. It can't edit blocks, publish, share, or read analytics, and Enterprise plans need an IT admin to enable it. **This is the biggest opening for us.**

## 1.2 Content structure

- **Course** → **Lessons** (Lesson, Quiz, Lesson Template) → **Blocks**. Sections/folders in the sidebar are collapsible.
- **Microlearning** mode: a single page with *continuous scroll* or *stepped* navigation (stepped has an indicator bar).
- Lesson header: lesson count, title, author avatar, and image-style header layouts. Header height is adjustable and any part can be hidden.

## 1.3 Complete block catalog (official names)

| Category | Variants |
|---|---|
| **Text** | Paragraph · Paragraph with heading · Paragraph with subheading · Heading · Subheading · Two column (multi-column) · Table |
| **Statement** | Statement A · B · C · D · **Note** (corner radius, size, bg colour, icon) |
| **Quote** | Quote A · B · C · D · Quote on image · Quote carousel |
| **List** | Numbered · Checkbox · Bulleted |
| **Image** | Image centered · Image full width · Image & text · Text on image · Banner |
| **Gallery** | Carousel · Two/Three/Four column grid |
| **Multimedia** | Audio · Video · Embed · Attachment · Code snippet (with copy button) |
| **Interactive** | Accordion · Tabs · Labeled graphic · Process · Scenario · Sorting activity · Timeline · Flashcard grid · Flashcard stack · Button · Button stack · Storyline (embed) |
| **Knowledge check** | Multiple choice · Multiple response · Fill in the blank · Matching (up to 10 text pairs) · Draw from question bank |
| **Chart** | Bar · Line · Pie (rendered as accessible HTML tables) |
| **Divider** | Continue · Divider · Numbered divider (custom start number) · Spacer |
| **Other** | Block templates (saved/shared) · **Code block** (HTML/CSS/JS) · **Custom block** (canvas, beta) · Survey block (beta) · Math (LaTeX) |

**Per-block detail worth matching:**
- **Labeled graphic:** one image with markers. Markers have a colour picker and open popovers that can hold text, image, audio, video, or embeds.
- **Process:** intro → steps → summary. Step labels can be renamed ("Step" → "Part") or hidden.
- **Scenario:** characters and backgrounds, branching dialogue, responses, feedback, and no character limits. The background blur is adjustable.
- **Sorting:** drag and drop into **at most 4 categories**, with **no feedback** and no font control. These are long-standing complaints.
- **Timeline:** entries can hold text, images, audio, and video.
- **Continue:** gates the rest of the lesson. It can require completing the block above it (knowledge check, interactive, or code block).
- **Button / stack:** links to URLs, lessons, email (mailto), or relative links. Rise uses this to fake branching.
- **Code block:** sandboxed per block, built in an in-app editor or uploaded as a zip with `index.html` at the root (max 5 GB). Completion is signalled with `window.parent.postMessage({type:'complete'},'*')`. Code blocks are **not translatable** and **break in PDF export**.
- **Custom block:** a freeform canvas with shapes, lines, arrows, text, media, alt text, and focus order. The **responsive** version (Labs) uses row/column containers only, with **no overlapping or layering**. **Interactivity is barely there:** no states, variables, triggers, or animations, which users ask for constantly.

**Media by block:** audio can be attached to almost every block. Accordion, tabs, labeled graphic, process, timeline, and KC accept image, audio, video, and embeds. Video supports captions (one file per language, or AI-generated), playback speed, disabling forward seeking, picture-in-picture, and 4K upload. Images can be cropped, uploaded without compression, and drawn from Content Library 360 (12M+ assets).

## 1.4 Block settings (the "Style / Format" menus)

- **Padding:** S/M/L presets, or custom top/bottom sliders from 0 to 200px (default 30px) that can be linked or unlinked. **Margins and width can't be changed.**
- **Background:** Light · Gray · Theme · Theme Tint · Dark · Black · Custom hex · Image (with a light/dark overlay at a set opacity).
- **Contrast:** Auto (enforces 4.5:1), Light, or Dark.
- **Block-specific Format options:** labels, media size and position, button and marker colours, interactive behaviour, KC width and colour, and a "required for progress" toggle.
- **Actions:** move, duplicate, delete, copy block URL. A **Manage Blocks** sidebar does bulk select, restyle, move, duplicate, delete, and copy to another lesson or course.
- **Text formatting:** font sizes, line height, letter spacing, alignment, custom list and text colours, hyperlinks to lessons and blocks, and superscript/subscript.

## 1.5 Theme system

- **3 themes:** Rise, Apex, Horizon. Switching keeps your colour, font, and nav choices.
- **Cover page:** 8 layouts per theme. Cover image comes from an upload, AI, or the library, with crop, a light/dark overlay at a set opacity, and alt text. **Logo:** small, medium (1.5×), or large (2×), with crop and constrain-to-square. Start/Resume button and author can each be hidden.
- **Navigation:** Sidebar (default), Compact (a small card at the bottom left), or Overlay (a card at the top). Sidebar can be light or dark, with or without an image, and set to open, closed, or off. Sidebar search is available.
- **Prev/Next buttons:** Full-width, Floating, or off. Colour scheme: White, Dark, or theme colour.
- **Colours:** **one theme colour** (suggested or custom with an eyedropper), a theme tint, and contrast (Auto/Light/Dark).
- **Fonts:** recommended heading/body pairs, mix and match, or custom font upload.
- **Blocks:** **block entrance animations are an on/off toggle for the whole course** (fade/slide on scroll), with reduced-motion support.
- **Brands (new):** org-level fonts, colours, and logos, chosen up front on the dashboard. Custom labels apply to buttons, headers, and screen-reader text.
- **Known hard limits:** you get one accent colour, and the course or lesson background can't change (only block backgrounds). **All-caps default styles can't be changed** (flagged by UW–Madison as an accessibility problem). There's no custom CSS and no motion choices.

## 1.6 Navigation & completion

- Free or restricted (sequential) navigation, with lesson numbers optionally hidden. Learners can mark lessons complete (this can be restricted). Lesson progress shows as a circular fill. Exit buttons can be placed as a block or as a persistent LMS link.
- **Skip-Ahead Quizzes** (Q2 2026): passing a pre-test marks the related lessons complete.

## 1.7 Quizzes & assessment

- MC/MR feedback can be one statement for the whole question or per response. Fill-in-the-blank can be case-sensitive.
- Quiz settings: passing score, retries, timer, shuffle, question banks with random draw, required-to-pass, show selected answers without revealing correct ones, and answer colours separate from the theme.
- Question-level data is sent to the LMS.
- **Top complaints:** no "retry only the missed questions", no free-response or reflection questions, only 4 question types, and a poor learner question experience. One forum post is titled *"Articulate, stop chasing AI for a moment and fix the learner's question experience"*.

## 1.8 Publishing & tracking

- **LMS:** SCORM 1.2, SCORM 2004, AICC, xAPI, cmi5 (Articulate recommends cmi5).
  - Status pairs: Passed/Incomplete, Passed/Failed, Completed/Incomplete, Completed/Failed.
  - Tracking by course completion (% of lessons viewed, with a threshold) or by quiz result.
  - Options: hide the LMS interface, remove the cover page, reset progress on relaunch.
- **Also:** Web export, **PDF export**, Reach 360, **Quick Share** links (password, guestbook, view tracking, survey, analytics), Thinkific.
- **Connected Packages** (Oct 2026): updates push to the LMS copy without re-uploading.
- **Review 360:** stakeholders comment in context and resolve comments.

## 1.9 Collaboration & ops

- Team folders, roles (owner/manager/collaborator), simultaneous editing **at lesson granularity**, snapshots/versions, send a copy to another author, undo/redo (only since Q1/Q2 2026), and shared block templates.
- **Still missing (users have asked since 2017):** **find and replace**, a public feature voting board, and real-time co-editing inside the same block.

## 1.10 AI features (authoring + learner)

- **Authoring:** course drafts (with images and a set duration), block generation from source docs, inline write/edit (tone, grammar, readability), quick block-type conversion, Magic Text Import, Magic Quiz Import, KC and quiz generation, summaries, image generation and prompt-based editing, text-to-speech and transcripts, AI captions, AI avatars (credits), bulk content updates across a course, multi-format AI translation with glossaries and formality control, and source-content image extraction.
- **Learner:** **AI Tutor**, a course-aware chatbot (beta).

## 1.11 Accessibility & localization

- WCAG 2.1 AA, keyboard navigation, NVDA/JAWS/VoiceOver/TalkBack/Narrator support, alt text plus a decorative flag, adjustable heading levels, captions and transcripts, reduced motion.
- XLIFF export/import, Articulate Localization, translated screen-reader labels.
- Gaps: forced all-caps; code blocks are the author's problem.

## 1.12 Where Rise is weak (our wedge)

1. **Customisation.** This is G2's #1 complaint. Rise has fixed templates, one accent colour, no margin/width/background control, no CSS, and forced all-caps.
2. **Motion.** One global on/off toggle. No per-block entrances, stagger, scroll-linked effects, micro-interactions, or motion branding.
3. **Interactivity depth.** Custom blocks have no states or triggers. Sorting is capped at 4 piles with no feedback. Scenario is a form, not a graph. There are only 4 question types.
4. **AI control.** The MCP connector only drafts outlines, and the AI lives inside a closed, credit-metered silo.
5. **Price and lock-in.** $1.7k/seat/yr. Courses live in Articulate's cloud, and there's no self-hosting or source export.
6. **Find/replace, real-time block co-editing, and learner question UX** have been requested for years.
7. **Brand.** "Brands" only covers fonts, colours, and logos. There's no import from a site, a token file, or a design-skill package, and no motion or voice tokens.

## 1.13 Open-source landscape

| Tool | Verdict |
|---|---|
| **Adapt Learning** (GPL) | The closest open-source match to Rise: a responsive, page-based framework that exports SCORM. Setup is painful, the authoring UI is dated and has no real WYSIWYG, and motion is weak. |
| **Xerte** | Template pages (15+), SCORM/IMS export, dated UI. |
| **H5P / Lumi** | 50+ standalone interactions, not a course builder. SCORM needs the Lumi wrapper. |
| **Commercial rivals** | Easygenerator ($1.5k/yr), Elucidat (Learning Pool, now "Create by Confirm"), Gomo, Evolve, Mindsmith (AI), Coassemble, 7taps. None is open source, and none competes on motion or design quality. |

**Conclusion:** there is no polished, WYSIWYG, AI-native, self-hostable Rise alternative. That gap is open.

## 1.14 Enabling tech (verified current)

- **MCP Apps** (SEP-1865, stable 2026-01-26): an MCP tool can return an interactive UI (a `ui://` resource rendered in a sandboxed iframe) inside Claude and ChatGPT. Built from MCP-UI plus OpenAI's Apps SDK. **This allows a live course preview inside the chat.**
- **DTCG Design Tokens Format 2025.10:** the first stable spec for interchangeable design tokens (`.tokens.json`), supported by Style Dictionary, Tokens Studio, and Figma.
- **Claude skills:** a folder with `SKILL.md` (YAML frontmatter + markdown) plus reference files. Anthropic publishes a `brand-guidelines` skill as a template: hex colours, typography with fallbacks, usage rules. **Claude Design** imports design systems from repos and files and exports handoff bundles, zip, or HTML.
- **Brand scraping:** *Dembrandt* (open-source Playwright CLI that turns a site into DTCG-style tokens with confidence scores) and Firecrawl's `branding` format (hosted).

---

# PART 2 — THE PLAN

## 2.1 Product thesis

> **The authoring tool AI agents can actually drive, that looks better than anything a human could get out of Rise, that you own.**

Three pillars, each aimed at a documented Rise weakness:
1. **Agent-native.** A complete MCP surface (create, edit, style, brand, preview, validate, publish), with a live in-chat preview through MCP Apps. Claude or ChatGPT can build a finished, published course, not just an outline.
2. **Visual and motion excellence.** A real design system, a motion engine with per-block choreography, and deep but safe customisation.
3. **Brand-first.** Import a brand from a URL, a token file, a Claude/ChatGPT design-skill package, or a design-system repo. Every course is on-brand by default.

## 2.2 Lessons from the abandoned CourseSmith (don't repeat these)

| Old failure | New rule |
|---|---|
| Each block written **3 times** (React editor, React view, separate vanilla-JS export player), so it drifted and degraded | **One renderer.** Each block is one package. The same React view runs in the editor canvas, preview, and exported player. Export ships a prebuilt player bundle plus course JSON. |
| Bolted onto IDStudio's shell (boards, sprints, and so on, never stripped) | Fresh, purpose-built monorepo. No inherited modules. |
| Form-builder editing retrofitted into WYSIWYG late | WYSIWYG-on-the-real-surface from day one. |
| Many blocks built quickly, none great | **Quality gates before quantity:** design spec and motion spec first, then each block must pass visual, a11y, and performance gates before the next one starts. |
| System-font-only themes | Bundled open-licence fonts (Google Fonts/Fontsource, OFL) embedded in exports, plus custom upload. |

## 2.3 Architecture

```
apps/
  studio/        Next.js 16 (App Router): editor, dashboard, review, admin
  player/        Vite-built learner runtime (React): static bundle used by preview, web share, SCORM/xAPI/cmi5 exports
packages/
  schema/        Course document model: Zod → JSON Schema (single source of truth; also feeds MCP tool schemas)
  blocks/        One folder per block: schema, defaults, View, inline-edit affordances, variants, a11y notes, xAPI verbs, MCP doc
  design/        Tokens → theme engine (OKLCH palettes, contrast solver, type scale, spacing, radii, elevation, motion tokens)
  motion/        Choreography engine (entrances, stagger, scroll-linked, springs, reduced-motion policy)
  brand/         Brand-kit model + importers (URL scraper, DTCG, Style Dictionary, Figma vars, skill-package, Tailwind/CSS vars)
  mcp/           MCP server (tools/resources/prompts) + MCP Apps UI resources
  export/        SCORM 1.2 / 2004 4th / xAPI / cmi5 / web / PDF / XLIFF packagers + LMS runtime adapter
  collab/        Yjs document + persistence + awareness
  ui/            Editor chrome components (shadcn/Radix + Tailwind v4)
```

- **Data:** Postgres (Prisma 7) holds users, orgs, and courses. The course **content** is a **Yjs CRDT document** persisted as snapshots and updates. This gives us:
  - true real-time co-editing *inside* a block (Rise only locks per lesson)
  - per-user undo/redo for free
  - **MCP edits that appear live in any open editor, so you can watch Claude build the course**
- **Rich text:** Tiptap (ProseMirror) with the Yjs binding, inside text-bearing blocks.
- **Assets:** S3-compatible storage (MinIO for self-host). Image pipeline: sharp produces AVIF/WebP plus responsive srcsets and a focal point. Video uses ffmpeg in a worker (HLS optional, thumbnails, captions in VTT).
- **Jobs:** BullMQ + Redis for exports, media, brand scraping, and screenshots.
- **Headless renderer:** Playwright service for PDF export, screenshots for MCP visual QA, and brand scraping.
- **Deploy:** `docker compose up` (studio, worker, postgres, redis, minio). Helm chart later. Fits your Proxmox/Cloudflare-tunnel setup as-is.
- **Licensing (recommended):** studio under **AGPL-3.0** (stops closed SaaS forks), **player, schema, and blocks under MIT** so exported courses carry zero copyleft burden into customers' LMSes.

## 2.4 Design system & visual quality

- **Theme engine instead of themes.** A brand kit produces a full token set: OKLCH tonal palettes for primary, secondary, accent, neutral, and semantic colours; a light/dark surface ladder; a modular type scale; spacing; radii; elevation; borders; and motion.
  - The **contrast solver** guarantees WCAG 2.2 AA (and reports APCA) on every surface and block variant automatically, so authors can't create an unreadable combination.
- **Layout freedom Rise lacks:**
  - per-block content width (narrow, standard, wide, full-bleed) and margins
  - backgrounds per block, section, lesson, and course: colour, gradient, image, video loop, pattern
  - section grouping (several blocks sharing one background band)
  - corner and border styles, card vs flat, density (compact, comfortable, airy)
  - **no forced all-caps**
- **Starter themes:** 8–10 art-directed themes that show off the engine. Each defines a full system (type pairing, surfaces, motion personality), not just colours.
- **Advanced:** scoped custom CSS per course (sanitised, applied to the player only). Token overrides use CSS variables.
- **Exports embed fonts and assets.** No network calls at runtime, so courses work in locked-down LMSes.

## 2.5 Motion system (Rise has one toggle; we have choreography)

- **Engine:** **Motion** (motion.dev, MIT) for springs, layout/FLIP, shared-element and gesture effects. Native CSS **scroll-driven animations** and **View Transitions** where supported, with a JS fallback.
  - *Avoid GSAP.* It's free to use but under a proprietary licence, with terms about use in competing visual builders, which is a risk for an open-source authoring tool.
- **Motion tokens in the brand kit:** duration scale, easing curves, spring presets, and a **personality** setting (Calm, Crisp, Playful, Cinematic) that tunes everything at once.
- **Per-block entrance:**
  - effects: fade, rise, slide (4 directions), scale, blur-in, clip/iris, flip, mask-wipe, split-text, counter-roll
  - controls: delay, **stagger children** (list items, cards, gallery tiles), trigger (on enter, on scroll-progress, on click)
- **Scroll storytelling:** parallax media, sticky "scrollytelling" sections (text steps while the media pins and changes), a progress-linked reading bar.
- **Micro-interactions:**
  - spring-physics accordions, tabs with a shared-underline glide, 3D card flips with real depth and lighting
  - drag/drop with magnetic snap and settle, satisfying answer feedback (shake, confetti-lite, check draw-on)
  - smooth lesson-to-lesson page transitions (View Transitions)
- **Lottie and Rive** blocks for designer-made animation.
- **Performance and a11y contract:**
  - only `transform`/`opacity`/`filter`; nothing animates layout properties
  - a 60fps budget enforced in CI on a throttled-CPU profile
  - `prefers-reduced-motion` turns everything into cross-fades, plus a learner-side "reduce motion" toggle in the player
- **Editor motion preview:** scrub and replay any block's entrance in place, plus a "play the whole lesson" preview.

## 2.6 Brand kits

**Canonical model** (`brand.json`, superset of DTCG 2025.10):
- **Tokens (DTCG):** colours, typography, spacing, radii, shadows, motion
- **Assets:** logo variants (primary, mark, light/dark), favicon, fonts (files + licence), pattern/texture images
- **Guidance:** voice and tone, do/don't rules, imagery style (photo vs illustration, prompt style for AI images), iconography set
- **Mapping:** how tokens map onto course roles (cover, headings, accent, interactive, feedback colours)

**Importers (each produces a draft brand kit with confidence scores for human review):**
1. **Website URL.** A Playwright crawl of 1–5 pages reads:
   - computed styles and CSS custom properties
   - `@font-face` declarations and font files
   - logo candidates (header SVG/IMG, `og:image`, favicons, apple-touch-icon)
   - button and link styles, border radii, shadows
   - the dominant palette from screenshots (k-means in OKLCH)

   Then clustering and naming roles (primary, accent, neutral). It respects robots.txt and font licences (flag web fonts the user may not be licensed to embed).
2. **Design-token files:** DTCG `.tokens.json`, Style Dictionary, Tokens Studio, Figma variables export.
3. **Claude / ChatGPT design-skill package:** a zip or folder with `SKILL.md` plus references. A deterministic parse picks up hex, fonts, and token blocks, then optional LLM-assisted extraction (BYO key) handles prose rules (voice, do/don't). Also accepts **Claude Design handoff bundles**.
4. **Code design systems:** Tailwind config/v4 `@theme`, CSS variable sheets, shadcn themes, a GitHub repo URL.
5. **Brand PDF guidelines:** text and colour extraction (best-effort).
6. **Manual** editor with live preview across a sample course.

**Export too:** brand kit → DTCG tokens, CSS vars, Tailwind theme, **and a Claude skill package**. That way the same brand drives Claude's other work. Kits are org-level, lockable (authors can't override locked tokens), and versioned.

## 2.7 MCP, the headline feature

**Transport and auth:**
- Built-in **Streamable HTTP** endpoint at `/mcp`.
- **OAuth 2.1** with dynamic client registration, so it works as a custom connector in Claude.ai/Desktop and ChatGPT (developer-mode apps).
- Personal API tokens for Claude Code and CLI use.
- `npx courseforge-mcp` stdio shim for local use.
- Scoped permissions per token (read, edit, publish).

**Tools (high-level first, so agents succeed in few calls):**
- *Discover:*
  - `list_block_types` returns every block with its JSON Schema, variants, and best-use guidance
  - `get_design_guidance` returns instructional-design rules (block variety, chunking, interaction cadence)
- *Courses:* `create_course` (accepts a full outline, or a whole course in one call), `get_course`, `list_courses`, `duplicate_course`, `delete_course`
- *Structure:* `add_lesson`, `reorder_lessons`, `add_blocks` (batch, positioned), `update_block` (JSON-patch), `move_block`, `delete_block`, `convert_block` (change type while preserving content)
- *Content:* `find_replace`, `bulk_rewrite` (apply tone or audience to a scope), `import_document` (docx/pdf/md/pptx → structured lessons), `generate_question_bank`
- *Design:* `list_themes`, `set_theme`, `update_tokens`, `set_block_style`, `set_motion`
- *Brand:* `import_brand_from_url`, `import_brand_package` (skill zip / DTCG / Tailwind), `apply_brand_kit`, `export_brand_skill`
- *Media:* `upload_asset_from_url`, `search_stock` (Openverse/Unsplash/Pexels), `set_alt_text`
- *QA (the agent checks its own work):*
  - `render_preview` returns **screenshots** of a lesson or block at desktop/tablet/mobile, so the model can look at what it built
  - `validate_course` returns an a11y lint (contrast, alt text, heading order, reading level), broken links, empty blocks, and pedagogy warnings
- *Ship:* `export_course` (SCORM 1.2/2004/xAPI/cmi5/web/PDF → signed download URL), `publish_share_link`, `create_review_link`, `list_review_comments`, `resolve_comment`
- **Resources:** `course://{id}` (full doc), `block-schema://{type}`, `brand://{id}`, `theme://{id}`
- **Prompts:** "Build a course from this document", "Convert this slide deck", "Make this lesson more interactive", "Audit for accessibility"
- **MCP Apps UI:** `render_preview` and `create_course` return an inline interactive player inside Claude/ChatGPT. You see and click through the course in the chat. There's also a block picker UI and a brand-kit preview card.
- **Rise compatibility:** the Code block accepts Rise's `postMessage({type:'complete'})` completion signal, so existing Rise code-block content works unchanged.

Every tool's input schema is generated from `packages/schema`, so a new block is automatically available to agents. This is the single-source rule again.

*In-app AI:* optional and later, with your own key (Anthropic/OpenAI/local). MCP is the primary AI path. This avoids the in-app assistant churn you hit in Tavoro.

## 2.8 Block library roadmap

**Tier 1, Rise parity (each at the higher quality bar):**
- Text: paragraph, heading, columns 2–4, table with sort and sticky header
- Statement A–D + Note/Callout
- Quote ×4 + on-image + carousel
- Lists: numbered, bulleted, checklist (persisted)
- Image ×5 with focal point and zoom
- Gallery: carousel and grids with a lightbox
- Media: audio (waveform), video (captions, chapters, speed, no-seek, PiP), embed (oEmbed), attachment, code snippet
- Interactive: accordion, tabs, labeled graphic, process, timeline, flashcard grid/stack, button/stack, sorting (**unlimited categories + feedback**), scenario
- Knowledge checks: MC, MR, fill-in, matching (**text and images**), question-bank draw
- Charts (animated, accessible table fallback)
- Dividers: continue, divider, numbered, spacer
- Code block (sandboxed), Math (KaTeX), block templates

**Tier 2, beyond Rise:**
- *Questions:* ordering/sequence, hotspot (click region), drag-to-image, slider/numeric, likert/poll, **free response / reflection** (no right answer, optional rubric), confidence-rated answers, **retry only missed questions**, skip-ahead pre-tests
- *Scenario 2.0:* **visual node-graph editor**, variables/scoring, character library, emotion states
- *Interactive video:* chapters, in-video questions, hotspots, branching
- *Storytelling:* scrollytelling section, before/after slider, stat counters, card grid, hero cover blocks, glossary terms with inline tooltips, footnotes
- *Rich media:* Lottie/Rive, 3D model viewer (`<model-viewer>`), maps, Mermaid diagrams, PDF viewer, code playground
- *Custom block canvas* that does what Rise's can't: responsive grid **with layering**, **states, triggers (click, hover, enter), variables, timeline animation**
- *Learner aids:* certificate block, notes/bookmarks, AI tutor (BYO key, later)

## 2.9 Platform features

- **Editor:**
  - WYSIWYG on the real themed surface, with hover chrome, slash-command insert, and a block shortcut bar
  - drag/drop with smooth layout animation, multi-select and bulk ops
  - global **find and replace**, keyboard-first operation, command palette
  - outline view, device preview (phone/tablet/desktop + dark mode), version history with visual diff
- **Collaboration:** real-time presence and cursors, comments on any block, suggestion mode, roles (owner/editor/reviewer/viewer), team folders.
- **Review:** public review links (password optional) with pinned comments and status workflow, like Review 360, but self-hosted and free.
- **Learner experience:**
  - navigation: sidebar, compact, overlay, top bar, or none; continuous or stepped; restricted or free; resume; search
  - learner preferences: text size, dark mode, reduced motion, dyslexia-friendly font
  - offline-capable web export (PWA)
- **Tracking:** SCORM 1.2, SCORM 2004 4th Ed, xAPI, cmi5, plus AICC only if asked.
  - All Rise status/threshold options, plus question-level interactions
  - **Live packages:** a thin SCORM shim that loads the latest published version from your server (like Rise's Connected Packages)
  - Built-in lightweight analytics for share links (views, completion, per-question stats)
  - LTI 1.3 later
- **Localization:** XLIFF 2.0 export/import (**including code-block strings**), per-language variants of one course, an RTL-correct player, AI translation through MCP with glossaries.
- **Import:** Markdown, DOCX, PPTX, PDF → lessons. **Rise web/SCORM export → CourseForge** (Rise packages embed the course data as JSON; feasibility to be verified in Phase 0). That's a migration path off Articulate.
- **Accessibility target:** WCAG **2.2** AA, beating Rise's 2.1. Axe runs in CI for every block × variant × theme. Optional "accessibility mode" export.

## 2.10 Quality system (the reason this attempt won't end like the last one)

- **Phase 0 design spec before code:**
  - a Figma-free spec doc (or a Claude Design project) for the type scale, spacing, surfaces, all block anatomies, and motion personalities
  - reference course "golden samples" that every change is compared against
- **Gates per block (all required before merge):**
  1. Schema + defaults + MCP description
  2. Visual regression: Playwright screenshots × 3 viewports × 3 themes × light/dark
  3. axe a11y: zero violations; keyboard path tested
  4. Motion: 60fps trace on a 4×-throttled CPU; reduced-motion snapshot
  5. Export parity: the block renders identically in the exported SCORM package. Tested in **SCORM Cloud** + a stub LMS in CI.
  6. MCP round-trip: an agent creates, edits, and validates the block via tools
- **Performance budgets:** player JS < 150 KB gz initial; LCP < 1.5s on the exported course; images lazy with blur-up placeholders.
- **Dogfood:** rebuild 2–3 real JumpCloud University-style courses in it, side by side with their Rise versions.

## 2.11 Phased roadmap

| Phase | Scope | Exit criteria |
|---|---|---|
| **0 — Foundations** (~2 wk) | Name/licence decisions, design + motion spec, monorepo, schema package, theme engine prototype, Rise-import feasibility spike | Spec signed off; 3 golden-sample lessons rendered statically and judged "better than Rise" |
| **1 — Core editor + player** (~4 wk) | Auth/orgs, course/lesson CRUD, Yjs doc, WYSIWYG canvas, 12 core blocks (text family, statement, quote, list, image, gallery, accordion, tabs, divider/continue, button, video, KC-MC/MR), motion engine v1, web export | All 12 blocks pass every gate; real-time 2-user editing works |
| **2 — MCP v1** (~2 wk) | `/mcp` HTTP + OAuth, discovery/course/structure/design tools, `render_preview` screenshots, `validate_course` | Claude.ai and ChatGPT each build a 5-lesson course end-to-end from a PDF, with no human edits needed to make it look good |
| **3 — Brand kits** (~3 wk) | Brand model, URL scraper, DTCG/Tailwind/skill-package importers, contrast solver, brand lock, skill export | Import jumpcloud.com + a Claude brand skill and get a correct, AA-compliant kit; apply it to a course in one MCP call |
| **4 — LMS + parity** (~4 wk) | SCORM 1.2/2004/xAPI/cmi5, quiz lessons + banks, remaining Tier-1 blocks, PDF export, review links + comments | SCORM Cloud passes for all formats; full Rise block parity |
| **5 — Beyond Rise** (~6 wk) | Tier-2 questions, Scenario graph editor, scrollytelling, interactive video, custom block canvas w/ triggers, MCP Apps inline player, live packages, XLIFF, importers incl. Rise | Public v1.0 launch: repo, docs site, demo course, one-line Docker install |
| **6 — Ecosystem** | Block SDK (third-party blocks), template/theme gallery, LTI 1.3, analytics, optional BYO-key AI tutor | — |

*Timelines assume focused AI-assisted build sessions like your Tavoro cadence; treat them as relative sizing.*

## 2.12 Risks

- **Scope.** Rise is 10 years of work. *Mitigation:* the quality gates force depth over breadth, and MCP plus brand kits are the differentiators to ship early.
- **Trademark.** Never use "Rise" or "Articulate" in the product name or branding. "Rise-compatible import" in docs is fine (nominative use).
- **Font licensing in brand scraping.** Detect and warn, and substitute the closest OFL font when the licence is unknown.
- **LMS quirks.** Test against SCORM Cloud, Moodle, Canvas, Docebo, Cornerstone, and Workday Learning early.
- **MCP Apps client support varies.** Text and screenshot tools must work everywhere; inline UI is an enhancement.

## 2.13 Decisions (made 2026-10-29)

- **Name:** CourseForge (npm free; .com/.io/.app/.dev/.org all registered; GitHub org `courseforge` taken; no trademark found in a web search, but USPTO not checked)
- **Licence:** AGPL-3.0 for the studio, MIT for the course player, schema and blocks
- **Deployment:** self-hosted, single org first
- **Repo:** private until v1

### Original questions

1. **Name.** Keep "CourseSmith" or pick a new one? (Check npm/GitHub/domain availability.)
2. **Licence.** AGPL studio + MIT player (recommended), or fully MIT/Apache?
3. **Deployment shape.** Self-host-first single-org (recommended), or multi-tenant SaaS-ready from day one?
4. **Repo.** Public GitHub from the start (32bitcolor/…), or private until v1?

---

## Sources

- Articulate: [Rise All Features](https://www.articulate.com/360/rise/all/) · [Lesson & Block Types](https://www.articulatesupport.com/article/Rise-Lesson-and-Block-Types) · [Media by Block](https://www.articulatesupport.com/article/Rise-Media-Supported-by-Lesson-and-Block-Type) · [Personalize the Theme](https://www.articulatesupport.com/article/Rise-360-Personalize-the-Theme) · [Manage Block Settings](https://www.articulatesupport.com/article/Rise-360-Manage-Block-Settings) · [Code Block](https://www.articulatesupport.com/article/Rise-360-How-to-Use-Code-Block) · [Version History](https://cdn.articulate.com/assets/kb/360/en-Rise-360-Version-History.html) · [AI features table](https://www.articulatesupport.com/article/AI-Assistant-Storyline-360-and-Rise-360-Features) · [What's New Oct 2026](https://www.articulate.com/360/whats-new/) · [Q2 2026](https://www.articulate.com/blog/announcing-new-articulate-features-q2-2026/) · [Q1 2026](https://www.articulate.com/blog/articulate-feature-release-whats-new-in-q1-2026/) · [Q4 2025](https://www.articulate.com/blog/articulate-360s-newest-feature-releases-q4-2025/) · [Choose lesson/block types](https://help.rise.com/en/articles/2059261-choose-lesson-and-block-types)
- Articulate community: [Entrance animations per block](https://community.articulate.com/discussions/rise-360/rise-entrance-animations-per-block) · [Responsive Custom Blocks (Labs)](https://community.articulate.com/discussions/labs/new-in-labs-responsive-custom-blocks/1269578) · [Custom block interactivity request](https://community.articulate.com/discussions/discuss/feature-idea-rise-360-custom-block-responsive--interactivity-%F0%9F%8E%A8/1270471) · [Sorting activity](https://community.articulate.com/discussions/discuss/sorting-activity-in-rise/423176) · [Retake missed questions](https://community.articulate.com/discussions/discuss/rise-360-option-to-only-retake-incorrect-quiz-answers/1231926/replies/1239209) · [Find & replace](https://community.articulate.com/discussions/rise-360/find-and-replace-in-rise?page=4) · [Learner question experience](https://community.articulate.com/discussions/discuss/articulate-stop-chasing-ai-for-a-moment-and-fix-the-learners-question-experience/1265290)
- MCP/AI: [Articulate MCP explained (TicTac Learn)](https://www.tictaclearn.net/news/articulate-360-ai-integrations-what-they-do-and-how-to-use-them) · [MCP Apps announcement](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/) · [SEP-1865](https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp) · [Package brand guidelines in a skill](https://claude.com/resources/use-case/package-your-brand-guidelines-in-a-skill) · [Claude Design](https://anthropic.com/news/claude-design-anthropic-labs) · [Claude Design brand controls (TechRepublic)](https://techrepublic.com/article/news-anthropic-claude-design-overhaul-enterprise-teams)
- Tokens/brand: [DTCG 2025.10 stable](https://www.w3.org/community/design-tokens/2025/10/28/design-tokens-specification-reaches-first-stable-version/) · [Dembrandt](https://landscape.jimmysong.io/zh/projects/dembrandt/) · [Firecrawl branding v2](https://www.firecrawl.dev/blog/branding-format-v2)
- Market: [G2 Articulate 360 reviews](https://www.g2.com/products/articulate-360/reviews) · [UW–Madison a11y notes](https://kb.wisc.edu/149837) · [Self-hosted H5P vs Adapt vs Xerte](https://www.pistack.xyz/posts/2026-06-08-self-hosted-elearning-authoring-h5p-adapt-xerte/) · [Open-source authoring tools 2026](https://www.compozer.com/post/open-source-elearning-authoring-tools) · [Articulate pricing 2026](https://ahaslides.com/blog/articulate-360-pricing-alternative/) · [Easygenerator alternatives](https://www.easygenerator.com/en/blog/e-learning/articulate-360-alternatives/)
