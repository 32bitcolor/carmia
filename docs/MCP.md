# Carmia MCP server

Carmia exposes a [Model Context Protocol](https://modelcontextprotocol.io) server, so AI assistants can build and edit real courses. The assistant acts as you (with your role), its edits appear **live** in any open editor (labeled "… (AI)"), and every change goes through the same validation as the editor, so it can't produce an invalid course.

- **Endpoint:** `https://<your-carmia>/mcp` (Streamable HTTP, stateless, JSON responses)
- **Auth:** OAuth 2.1 (Claude.ai, ChatGPT) or a personal API token (Claude Code, scripts). Manage both under **AI connections** in the studio.

## Connect

**Claude Code**: create a token under AI connections, then:

```bash
claude mcp add --transport http carmia https://web.carmia.io/mcp \
  --header "Authorization: Bearer cf_…"
```

**Claude (claude.ai / Desktop)**: Settings → Connectors → Add custom connector → `https://web.carmia.io/mcp`. You'll sign in to Carmia and approve access.

**ChatGPT**: Settings → Apps & Connectors → Advanced → Developer mode → Create → the same URL, OAuth.

Try: *"Use Carmia to build a 3-lesson course on giving feedback for new managers, with knowledge checks and images, then validate it and show me a preview of lesson 1."*

## Tools

| Group | Tools |
|---|---|
| Account | `get_account` (who the assistant acts for, their role, what's switched on), `list_notifications`, `mark_notifications_read` |
| Discovery | `get_design_guidance`, `list_block_types`, `get_block_schema`, `list_themes` |
| Courses | `list_courses` (search, folder, status, deleted ones), `get_course` (outline, or only the lesson, blocks or bank asked for in full), `create_course` (a whole course in one call; `brand_kit_id`, or the default kit), `update_course`, `set_theme` (refuses locked brand parts), `update_glossary` (single glossary terms, footnotes and phrases in other languages), `delete_course` (requires the exact title), `restore_course` |
| Brand | `list_brand_kits`, `get_brand_kit` (incl. voice, do/don't, imagery guidance), `import_brand_kit` (website URL, skill-package files, or pasted tokens/CSS/Markdown), `create_brand_kit`, `update_brand_kit` (owners can set locks), `apply_brand_kit` (one call), `preview_brand_kit` (sample lesson screenshot), `delete_brand_kit` (requires the exact name), `list_fonts` (the organization's, built-in and Google Fonts) |
| Lessons | `add_lesson`, `update_lesson`, `move_lesson`, `delete_lesson` |
| Blocks | `add_blocks` (batch, validated before insert), `update_block`, `move_block`, `duplicate_block`, `delete_block`, `manage_blocks`, `copy_blocks`, `edit_content` (single fields and list items of a block, quiz or question bank), `edit_table` (rows, columns, cells), `find_in_course`, `find_replace` (everywhere, or in some lessons or blocks) |
| Media | `search_images` (Openverse → Wikimedia Commons, commercial-safe licenses), `add_image`, `upload_image_from_url`, `upload_media_from_url` |
| Image library | `list_images`, `view_image` (the picture, and where it's used), `annotate_image`, `organize_images`, `list_image_folders`, `update_image_folder`, `delete_images` (only ones no course uses), `list_image_reviews` |
| Quality | `get_alt_text` (every picture without alt text, on a numbered sheet) and `set_alt_text`, `validate_course` (accessibility, broken links, empty content, design heuristics), `render_preview` (screenshot in the real player: desktop/tablet/mobile, in sections) |
| Quizzes | `get_question_schema` (9 kinds + quiz settings), `update_quiz`, `create_question_bank`, `update_question_bank`; the shared question library: `list_library_banks`, `get_library_bank`, `delete_library_bank`, `create_library_bank`, `update_library_bank`, `use_library_bank` (adds a linked copy to a course, or updates it), `save_bank_to_library`; quiz lessons via `create_course` / `add_lesson` (`type: "quiz"`) |
| Review | `create_review_link` (snapshot, optional password/expiry), `update_review_link` (publish the latest changes as a new version), `list_review_links`, `revoke_review_link`, `set_review_comments` (turn comments off/on), `request_review` (email invites with a message and due date), `list_review_requests` (who has opened, commented, finished), `cancel_review_request`, `list_review_comments` (pinned to blocks; `format: "csv"`), `add_comment`, `resolve_comment` (optionally replying) |
| Source content | `list_source_content`, `get_source_content` (a slice at a time), `add_source_content` (text, or a file from a public address), `delete_source_content`: the reference files attached to a course, with their extracted text; `check_against_source`: what a source requires (duties, prohibitions, deadlines, figures, contacts) that the course leaves out or changes (`packages/quality/src/coverage.ts`: words and figures, no AI) |
| Web captures | Screens a person captured with the Carmia Capture extension (see `docs/help/web-captures.md`): `list_capture_collections`, `get_capture_collection` (its screens in order, naming each clicked element), `view_capture` (an image of the screen as seen, the clicked element outlined, plus every visible element with its `data-cf` id and box; rendered with no network), `find_captures` (search the words on screens), `create_capture_collection`, `update_capture_collection` (name, screen size, reminders, server recapture), `list_screens_by_age` (what may no longer match the app), `update_capture` (rename, reorder), `delete_capture`, `restore_captures`, `delete_capture_collection` (requires the exact name). Each collection has a `capture_link`: an assistant that operates the person's Chrome (Claude in Chrome), with the extension installed, opens it, selects Start capturing, clicks through the app (Alt+Shift+C captures without a click) and selects Finish on the bar. |
| Capture editing | Typed edits on a captured screen's `data-cf` ids (`packages/capture/src/ops.ts`: TEXT, HTML, STYLE, ATTR, HIDE, BLUR, REDACT, DELETE, DUPLICATE, IMAGE, BACKGROUND, INSERT, EMBED, FIND_REPLACE, UP_TO_DATE, FORCE_HOVER, SCROLL, OVERLAY, TETHER, SCROLL_SYNC, ANIMATE_TEXT): `get_capture_outline` (indented element outline with ids, roles, text, values and flags; `draft`, `root`, `all`), `resolve_capture_anchor` (a description → ranked ids), `apply_capture_edits` (save and publish as one new version; `expected_version`; reports skipped ops with reasons), `save_capture_draft` (stage edits for a person to review in the editor, not published), `get_capture_draft`, `publish_capture_draft`, `discard_capture_draft`, `list_capture_versions`, `restore_capture_version` (a new version with an earlier page), `preview_find_replace` (text, image or color matches with ids and context, no change), `upload_capture_image` (a public https image, SSRF-guarded, → `{ sha256, mime }` for IMAGE/BACKGROUND), and `view_capture` with `draft: true` to see staged edits rendered. HIDE and BLUR keep the data; REDACT and DELETE remove it. Publishing, restoring and discarding are audited. |
| Recapture | Keep screens current when the app changes. `get_capture_collection` gives each screen a `recapture_link` (and the collection a `recapture_all_link`): opened in the person's Chrome with the extension, Start recapturing, set the page up as the screen was, Recapture on the bar, Finish. The new screen waits with the old one's edits carried over (matched by element, `packages/capture/src/reanchor.ts`; edits whose element is gone are listed, never moved to another element): `get_recapture` (carried and lost edits, compare_url), `view_capture` with `recapture: true`, `keep_recapture` (a new version, source "recapture"), `discard_recapture`. With server recapture on, `list_app_connections` lists connected apps and `capture_from_server` captures a new screen by its address into a collection (nothing is clicked). With server recapture on and the collection's app connection signed in, `recapture_from_server`, `recapture_collection_from_server` (a whole collection in the background, and how it went) does the same from Carmia's server (by the screen's address; a signed-out app returns a reconnect URL only a person can use). Keeping is audited. Then `get_capture_courses` lists courses still showing an older version (images from `save_capture_as_image`), and `update_capture_courses` renders the new version and points them at it, each as a pending image update for the course owner's sign-off before an LMS or live-package publish. |
| Captures in courses | `save_capture_as_image`: a screen's current version (edits applied, 2× resolution, lossless WebP) into the image library, linked back to the screen; returns a Media object for a block's image. |
| Ship | `export_course` (1-hour signed link: SCORM 1.2, SCORM 2004, xAPI, cmi5, PDF, self-contained website or `.json`); tracking via `update_course` `tracking`; live packages, share links and LMS links |
| Results | `get_analytics` (every course's links, and decks presented live), `get_share_results`, `get_lms_link_results`, `get_question_results`, `get_survey_results` |

Prompt: `build-course` (topic, audience, source material). It walks the assistant through the full workflow.

## Conventions

- A write runs as one Yjs transaction (`atomic` in `packages/collab`): all of it or nothing, and co-editors get it as one change. Edits touch only the fields they name, so other people's typing stays. (The editor's Undo covers a person's own changes. An assistant's are kept in `AssistantChange` by `withLiveDoc`, and **Undo AI change** takes them back: `packages/collab/src/revert.ts`.)
- Fields the course format doesn't have aren't written, and come back as `ignored_fields` (`lib/mcp/given.ts`).
- Lists that can grow take `limit` and `offset`, and answer with `next_offset` while there's more.
- `lib/mcp/annotations.ts` says which tools only add, can be repeated, or reach outside; read-only and destructive tools say so themselves.
- `lib/mcp/published-tools.json` holds every tool and input assistants may rely on. `tools.test.ts` fails when one goes missing, and when the whole list outgrows its budget: every app loads all of it before the first question.
- What a tool may do comes from the same functions as the studio (`assertCourse`, `lib/library-ops`, …). `mcp-editing.e2e.mjs` tries every tool that takes a course against one the person can't open.

Left to people, on purpose: members and roles, passwords and sign-in settings, organization settings, tokens and app sign-ins, deleting for good from Deleted, signing off updated images, and presenting live.

## How it works

- `apps/studio/src/app/mcp/route.ts`: MCP over the SDK's web-standard transport; a fresh server per request, bound to the authenticated user.
- `apps/studio/src/lib/live-docs.ts`: the studio server joins the course's Yjs document through the collab server, exactly like a browser editor, so AI edits sync live and are persisted by the collab server.
- `apps/renderer`: headless Chromium service that loads the real player (`/demo/index.html?embed=1`) to take screenshots. Internal only; authenticated with `INTERNAL_SECRET`.
- `packages/quality`: the validator (also usable in the studio).
- `packages/brand`: the brand-kit model, importers (site facts, DTCG/Tokens Studio/Figma tokens, CSS/Tailwind/shadcn, skill packages) and exporters (DTCG, CSS, Tailwind, Claude skill). The renderer's `/scrape` endpoint reads live websites for `import_brand_kit`.

## OAuth details

- Discovery: `401` from `/mcp` with `WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource/mcp"`. Authorization-server metadata at `/.well-known/oauth-authorization-server`.
- Dynamic client registration (`/oauth/register`), authorization code with mandatory PKCE S256 (`/oauth/authorize` → sign in → consent), `/oauth/token` (authorization_code, refresh_token with rotation).
- Access tokens last 1 hour, refresh tokens 30 days, codes 10 minutes and single use. Only SHA-256 hashes of tokens are stored. Redirect URIs must match registration exactly; post-login redirects are relative-only.
- Revoking a connection in AI connections removes its access and refresh tokens immediately.

## Tests

`apps/studio/tests/mcp.e2e.mjs` (tools, live edits seen in a browser, validation, images, signed export), `mcp-editing.e2e.mjs` (single-field edits beside someone typing, tables, alt text, the image library, and what an owner, an editor and a viewer may do), `apps/studio/tests/oauth.e2e.mjs` (full OAuth flow plus attack cases) and `apps/studio/tests/brand.e2e.mjs` (Phase 3 exit criterion: import jumpcloud.com and a Claude brand skill, apply in one call, locks, skill round-trip) run against the local stack.
