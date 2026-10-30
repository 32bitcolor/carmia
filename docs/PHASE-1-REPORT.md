# Phase 1 report: core editor and player

*2026-10-30*

## Exit criteria

| Criterion | Status |
|---|---|
| Auth / orgs | ✅ Single organisation (decided). Owner setup protected by `SETUP_TOKEN`, sign-in, **members** (owner adds editors/viewers with one-time passwords, changes roles, removes), account password change. Viewers are read-only end to end. |
| Course and lesson CRUD | ✅ Create from blank/sample, rename, export; lessons add/reorder/rename/duplicate/delete, undoable |
| Yjs document | ✅ `packages/collab`: validated operations with rollback; Hocuspocus server with per-course tokens and debounced persistence |
| WYSIWYG canvas | ✅ Editing on the real renderer: inline text and rich text, toolbar, drag reorder, inserters, `/` picker, schema-generated inspector, undo/redo, keyboard shortcuts |
| 12 core blocks | ✅ **17 blocks**: text, statement, note, quote, list, image, **gallery**, stats, **video**, accordion, tabs, flashcards, process, **button**, knowledge check, divider, continue |
| Motion engine v1 | ✅ Personalities, per-block entrances, stagger, scroll-past reveal, count-ups, reduced motion |
| Web export | ✅ Self-contained `.zip` that opens from `file://` (classic-script player build) or any static host, with exactly the media the course uses |
| All blocks pass every gate | ✅ See below |
| Real-time two-user editing | ✅ Tested with two **different** accounts (owner and editor): presence names, live edits, viewer read-only, removal signs out |

## Gates (all green)

- **Unit:** 30 tests (contrast contract across 96 brand colours × 4 themes × 2 modes, collab operations including concurrent merges, lesson management, Rise import).
- **Player, 66 Playwright tests:**
  - axe: 40 runs, 0 WCAG 2.2 AA violations (4 themes × light/dark × cover + 4 lessons)
  - keyboard: 9 journeys (incl. lightbox, carousel, button lesson jump)
  - visual: 15 baselines
  - frame timing: p95 16.7 ms at 4× CPU throttle
- **Studio:** axe on login, dashboard, members, account, editor, inspector (both tabs), block picker, lesson menu, preview chrome, stock picker, and an editor containing every block type: 0 violations. Members/collaboration flow passes.
- **Player budget:** 146.6 KB gzipped (limit 150). Web exports use a separate self-contained build (~203 KB gz) and don't count against it.

## Also shipped in Phase 1

- Live learner preview (desktop/tablet/mobile) fed the unsaved document.
- Uploads streamed to disk (images to WebP via sharp; MP4/WebM video ≤95 MB; WebVTT captions), with byte-range serving for video.
- Free stock images: Openverse with Wikimedia Commons fallback, commercial-safe licences only, imported with credit.
- Push-to-deploy dev/prod VMs, public hostnames, edge proxy that survives redeploys.

## Bugs found by the gates and fixed

- Unlayered CSS reset beat Tailwind utilities (unreadable formatting toolbar, reported in your review).
- Inner block classes collided with block section classes (tiny video; latent in stats/gallery/process).
- Hidden carousel slides were still focusable (`inert` now).
- Requests through `proxy.ts` were capped at 10 MB, which would truncate uploads (uploads now bypass it and stream).
- Expression-bodied effects returned values React called as cleanup.
- Undo merged discrete actions.
- nginx kept stale container IPs after deploys.
- Openverse page-size limit and outages (Commons fallback, cached result metadata).

## Known limitations (carried forward)

- Two people typing in the *same* field resolve last-writer-wins (per-field text CRDTs later).
- Videos are capped at 95 MB by Cloudflare's free-plan request limit (chunked uploads later). Captions don't load from `file://` (browser rule); they work on any web host.
- Assets live on local disk (S3 adapter later). No SCORM/xAPI/cmi5 yet (Phase 4).
- Prod is still on Phase 0 by your choice.

## Next: Phase 2, MCP

`/mcp` (Streamable HTTP + OAuth) with discovery, course/structure/design tools, `render_preview` screenshots and `validate_course`, so Claude and ChatGPT can build a complete course end to end.
