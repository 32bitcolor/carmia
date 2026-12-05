# StoryForge: an open-source Storyline 360 replacement

**Goal:** a web-based authoring tool that works as close to Articulate Storyline 360 as possible, and runs as CourseForge's interactive sibling (Rise ↔ Storyline). The parity spec is `docs/research/storyline-research.md` (referred to below as "the spec", with § numbers).

"StoryForge" is a working name.

## Principles

1. **Storyline's model and vocabulary, exactly.** Scenes, slides, base layer and layers, states, timeline, cue points, triggers ("Change state of … when user clicks …"), variables, result slides and feedback masters keep Storyline's names, defaults and runtime semantics. Where the spec marks something **U** (unverified), we implement the best guess, tag it `// SPEC-U §n` in code, and list it in `docs/storyforge/VERIFY.md` for checking against a licensed Storyline.
2. **One renderer** (CourseForge ADR 0001). A slide object is rendered by exactly one React component in `packages/story`. The studio stage, preview, published player and the CourseForge block all use it.
3. **The engine is headless.** All runtime semantics (timeline clock, layer stack, states, trigger dispatch, variables, navigation, revisit, quiz scoring) live in pure TypeScript with no DOM. The renderer only draws engine state and reports input events. This is what makes the semantics testable, and lets MCP, the validator and the .story importer reason about projects.
4. **Exceed Storyline only where it is safe** (spec §17): keyboard drag-and-drop, reduced motion, author-set focus order, semantic HTML text, per-element `lang`. Never by changing how a Storyline author's project behaves.
5. **CourseForge rules apply:** tokens for player chrome, animate only transform/opacity/filter/clip-path, MIT for anything that ships in a published package and AGPL for studio/server code, same quality gates.

## Architecture

| Piece | Where | Licence |
|---|---|---|
| Project schema (zod), validator, built-in variable list | `packages/story/src/schema` | MIT |
| Runtime engine (headless) | `packages/story/src/engine` | MIT |
| Renderer: stage, objects, player chrome | `packages/story/src/render` | MIT |
| Published player bundle (web, SCORM 1.2/2004, xAPI, cmi5) | `apps/story-player` (Vite) | MIT |
| Editor (Story View, Slide View, timeline, triggers, states, masters…) | `apps/studio/src/app/stories`, `components/story` | AGPL |
| Collaboration | existing Yjs collab server | AGPL |
| .story and published-output importers | `packages/import/src/storyline` | MIT |
| MCP tools | `apps/studio/src/lib/mcp` | AGPL |

**CourseForge integration:** a new `story` block in CourseForge renders a StoryForge project inline (lazy chunk, so the course player's 150 KB budget is unaffected) and reports completion and score to the host course. This replaces uploading published Storyline zips for new content; the existing Storyline block stays for legacy publishes. The two products share brand kits (→ themes and masters), the asset library, question banks, LMS adapters, translation (XLIFF) and MCP.

**Stage model:** a slide has a fixed size in px (default 1920×1080, spec §1) and the stage scales to fit the player, like Storyline. Text renders as real HTML text (Storyline renders SVG by default and offers "accessible text" as an opt-in; we render HTML by default and keep that setting as a no-op flag for import fidelity).

## Phases

Each phase ends deployed to dev with its tests green. Prod follows only when the owner asks.

### Phase 0: model and engine (foundation) — DONE 2026-11-25
- Project schema: project → scenes → slides → base layer + layers → objects; states; timeline (start, duration, show until end, show always, cue points); layer properties (all of spec §2); slide properties (advance, when revisiting, navigation controls); project variables + built-ins (spec §5); triggers (action, when, conditions with AND/OR, Else).
- Engine: timeline clock per layer, layer stack and every layer property, state resolution (built-in Hover/Down/Selected/Visited/Disabled/Hidden), trigger dispatch with Storyline's ordering (master first, panel order, jump ends the list), variables with "variable changes", revisit (automatically decide / resume / reset), navigation (next/previous/jump/lightbox), built-in variables (Project.*, Scene.*, Slide.*, Menu.*), elapsed time.
- Validator (dangling references, unreachable slides, triggers that can never fire).
- Exit: engine test suite covers every action and event in spec §5 with a documented interpretation.

### Phase 1: renderer and player — first pass DONE 2026-11-25 (Stage, Modern player, apps/story-player, 3 Playwright journeys with axe). Still to do: slide transitions, volume/captions controls, Restrict/Lock Next-Previous, visual baselines
- React stage and objects (shape, text, image, button, hotspot, group), states and variable references (`%Var%`), slide transitions (fade first).
- Modern player: title, sidebar menu (auto-generated from scenes), prev/next/submit, seekbar (drag / read-only / after completion), play/pause, volume, captions toggle, resume prompt, Restricted/Locked navigation, accessibility settings (zoom to fit, keyboard shortcuts Ctrl+Alt+…).
- `apps/story-player` builds a web publish and loads a project JSON. Playwright: axe 0, keyboard journeys, visual baselines.

### Phase 2: editor core (studio)
- Story View (scenes, slides, starting-scene flag, branch lines), Slide View with tabs, stage editing (select, move, resize, rotate, align, snap to 8 px grid, guides), Insert ribbon, format panel, Timeline panel (rows, eye/lock/a11y, drag timing, cue points, scrubbing), Slide Layers panel with layer properties, States panel + Edit States, Triggers panel + trigger wizard (inline editing of underlined tokens), Variables window, slide properties, preview (slide / scene / project), undo/redo, Storyline keyboard shortcuts (spec §1).
- Yjs collaboration, autosave, version history.

### Phase 3: motion
- 15 entrance + 15 exit effects with Effect Options, 12 emphasis effects (auto-created click trigger), 10 motion paths with path options + Move action + intersection events, 17 transitions + Morph, zoom regions, Animation Painter. Reduced-motion fallback.

### Phase 4: interactive objects
- Buttons and button sets, check boxes, radio buttons, sliders, dials, hotspots, markers, scrolling panels, text/numeric entry, web objects, mouse cursors, 360° images, freeform drag and drop (with keyboard and click-to-place alternatives).

### Phase 5: assessment and tracking
- All 26 question types (form view + freeform), feedback layers and feedback masters, question banks (draw, shuffle, lock), result slides (graded, survey, blank, combined), review/retry/print, quiz timer, Results variables.
- Tracking: slides viewed / quiz / complete-course trigger (first criterion wins), reporting statuses, SCORM 1.2/2004/cmi5/xAPI through CourseForge's adapters, Storyline-compatible xAPI statements + Send xAPI statement action.

### Phase 6: masters, themes and media
- Slide masters and layouts with placeholders, feedback masters, themes (colours + fonts), text styles (Normal, Heading 1–4, Hyperlink; publish as p/h1–h4/blockquote), brand-kit → theme.
- Audio and video objects + editors (trim, cut, silence, volume), background audio, TTS (CourseForge narration), closed captions (import SRT/VTT/SBV/SUB, editor, export), screen recording (video, and View/Try/Test step slides).

### Phase 7: player completeness, accessibility, localization
- Glossary, resources, notes, Classic player style, text labels in all languages, custom colours/fonts, focus order dialog, Accessibility Checker, multi-language projects and XLIFF.

### Phase 8: compatibility and integration
- `.story` importer (OPC zip: story.xml, slides, rels, media) and published-output importer; PowerPoint import.
- JavaScript: Execute JavaScript + `GetPlayer().GetVar/SetVar` + the Advanced JS API (`object()`, `update`, `addToTimeline`, pointer/key helpers) in a sandbox.
- CourseForge `story` block, MCP tools for the whole model, review links and comments, Team Slides.

## What needs the owner

- A licensed Storyline 360 session (or screenshots) to close the 30 open gaps in spec §16, especially the trigger wizard lists, effect options and transition names. Until then, best guesses are tagged `SPEC-U`.
- Real `.story` files for the importer (Phase 8).
