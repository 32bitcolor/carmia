# Phase 2 report: MCP (AI agents build courses)

*2026-10-30*

## Exit criterion

> Claude.ai and ChatGPT each build a 5-lesson course end-to-end from a document, with no human edits needed to make it look good.

**Status: infrastructure complete and verified; connecting the real hosts needs your account.** I couldn't sign in to Claude.ai or ChatGPT on your behalf. As a proxy, an agent-style client built a full course using only the MCP tools (`apps/studio/tests/mcp-demo-build.mjs`): *Spotting Phishing*, 5 lessons, 21 blocks, 3 knowledge checks, 5 openly licensed images, `validate_course` clean (0 errors, 0 warnings), every lesson checked with `render_preview`, and exported as a website. The full OAuth flow Claude.ai uses was exercised end to end (below).

## What shipped

- **`/mcp`** (Streamable HTTP, stateless, JSON responses): 26 tools + a `build-course` prompt. See `docs/MCP.md` for the full list.
- **Live editing:** the studio server joins the course's Yjs document through the collab server, so AI edits appear instantly in open editors ("… (AI)" presence), go through the same validated operations as the editor, and respect roles.
- **Agent ergonomics:**
  - whole-course creation in one call
  - ids generated (including list items)
  - validation errors name exact field paths
  - undefined fields never erase content
  - design guidance and server instructions
  - `search_images` returns a numbered **contact sheet** so agents choose images by looking, not by title (added after the demo picked poor images blind)
- **Auth:**
  - **OAuth 2.1 authorization server:** RFC 9728 protected-resource metadata, RFC 8414 AS metadata, RFC 7591 dynamic registration, mandatory PKCE S256, consent page, refresh rotation, exact redirect matching
  - personal API tokens for Claude Code
  - SHA-256 token storage, revocation
- **AI connections page:** connector URL, Claude Code command, tokens, connected apps, revoke.
- **`packages/quality`:** validator for accessibility, broken links and lesson jumps, empty content, and design heuristics (practice, interactivity, text walls, statement overuse). It found a real gap in our own sample (a non-decorative avatar without alt text).
- **`apps/renderer`:** headless Chromium screenshots in the real player (desktop/tablet/mobile, sectioned). Internal, secret-authenticated, routed through the edge so media resolves.
- **Signed export links:** 1 hour, verified server-side, tamper-proof.

## Verification

- `mcp.e2e.mjs`:
  - precise validation errors and whole-course creation
  - add, update and theme edits **seen live in a browser editor** (with AI presence)
  - outline, find/replace, validation, image search and import
  - signed export works and a tampered link gets 401
- `oauth.e2e.mjs` (12 checks):
  - discovery chain from the 401, DCR, sign-in → consent → code, PKCE exchange, MCP with the OAuth token, refresh rotation
  - rejection of: wrong verifier, code reuse, non-localhost http redirects, unregistered redirects, denied consent, `//evil` login redirects, revoked tokens
- Studio axe gate extended to AI connections and the consent page: 0 violations. Unit tests: 43.
- **On dev:** public discovery returns correct HTTPS metadata; the renderer produced a screenshot inside the deployed network (renderer → edge → player + media).

## To try (needs you)

1. https://courseforge-dev.lanternbay.net → **AI connections** → copy the connector URL.
2. Claude → Settings → Connectors → Add custom connector → paste → sign in → **Allow**.
3. Ask: *"Use CourseForge to build a 4-lesson course on <topic> with knowledge checks and images, validate it, preview lesson 1, and give me the editor link."* Keep the editor open to watch it build.

## Known limitations

- `search_images` contact sheets take a few seconds (thumbnails come from Openverse/Commons).
- MCP Apps (interactive UI inside chat) isn't implemented yet; text and image tools work in every host.
- Whole-course `get_course(detail="full")` can be large for big courses; agents should prefer the outline.
