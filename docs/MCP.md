# CourseForge MCP server

CourseForge exposes a [Model Context Protocol](https://modelcontextprotocol.io) server, so AI assistants can build and edit real courses. The assistant acts as you (with your role), its edits appear **live** in any open editor (labelled "… (AI)"), and every change goes through the same validation as the editor, so it can't produce an invalid course.

- **Endpoint:** `https://<your-courseforge>/mcp` (Streamable HTTP, stateless, JSON responses)
- **Auth:** OAuth 2.1 (Claude.ai, ChatGPT) or a personal API token (Claude Code, scripts). Manage both under **AI connections** in the studio.

## Connect

**Claude Code**: create a token under AI connections, then:

```bash
claude mcp add --transport http courseforge https://courseforge-dev.lanternbay.net/mcp \
  --header "Authorization: Bearer cf_…"
```

**Claude (claude.ai / Desktop)**: Settings → Connectors → Add custom connector → `https://courseforge-dev.lanternbay.net/mcp`. You'll sign in to CourseForge and approve access.

**ChatGPT**: Settings → Apps & Connectors → Advanced → Developer mode → Create → the same URL, OAuth.

Try: *"Use CourseForge to build a 3-lesson course on giving feedback for new managers, with knowledge checks and images, then validate it and show me a preview of lesson 1."*

## Tools

| Group | Tools |
|---|---|
| Discovery | `get_design_guidance`, `list_block_types`, `get_block_schema`, `list_themes` |
| Courses | `list_courses`, `get_course` (outline or full), `create_course` (a whole course in one call), `update_course`, `set_theme`, `delete_course` (requires the exact title) |
| Lessons | `add_lesson`, `update_lesson`, `move_lesson`, `delete_lesson` |
| Blocks | `add_blocks` (batch, validated before insert), `update_block`, `move_block`, `duplicate_block`, `delete_block`, `find_replace` |
| Media | `search_images` (Openverse → Wikimedia Commons, commercial-safe licences), `add_image`, `upload_image_from_url` |
| Quality | `validate_course` (accessibility, broken links, empty content, design heuristics), `render_preview` (screenshot in the real player: desktop/tablet/mobile, in sections) |
| Ship | `export_course` (1-hour signed link: self-contained website `.zip` or `.json`) |

Prompt: `build-course` (topic, audience, source material). It walks the assistant through the full workflow.

## How it works

- `apps/studio/src/app/mcp/route.ts`: MCP over the SDK's web-standard transport; a fresh server per request, bound to the authenticated user.
- `apps/studio/src/lib/live-docs.ts`: the studio server joins the course's Yjs document through the collab server, exactly like a browser editor, so AI edits sync live and are persisted by the collab server.
- `apps/renderer`: headless Chromium service that loads the real player (`/demo/index.html?embed=1`) to take screenshots. Internal only; authenticated with `INTERNAL_SECRET`.
- `packages/quality`: the validator (also usable in the studio).

## OAuth details

- Discovery: `401` from `/mcp` with `WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource/mcp"`. Authorization-server metadata at `/.well-known/oauth-authorization-server`.
- Dynamic client registration (`/oauth/register`), authorization code with mandatory PKCE S256 (`/oauth/authorize` → sign in → consent), `/oauth/token` (authorization_code, refresh_token with rotation).
- Access tokens last 1 hour, refresh tokens 30 days, codes 10 minutes and single use. Only SHA-256 hashes of tokens are stored. Redirect URIs must match registration exactly; post-login redirects are relative-only.
- Revoking a connection in AI connections removes its access and refresh tokens immediately.

## Tests

`apps/studio/tests/mcp.e2e.mjs` (tools, live edits seen in a browser, validation, images, signed export) and `apps/studio/tests/oauth.e2e.mjs` (full OAuth flow plus attack cases) run against the local stack.
