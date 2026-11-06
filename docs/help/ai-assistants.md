---
title: Build courses with AI assistants
summary: Connect Claude, ChatGPT, Claude Code or Codex; what they can do; prompts that work; and staying in control.
section: AI assistants
order: 30
---

CourseForge speaks the **Model Context Protocol (MCP)**, so AI assistants can create and edit courses directly: outline a course from a PDF, write lessons, add images and questions, apply your brand kit, check the course and export it. Their edits appear live in the editor, marked **(AI)**, and you can undo them like your own.

## Connect Claude or ChatGPT

Open **AI connections** in the sidebar and copy the MCP URL.

- **Claude**: Settings → Connectors → Add custom connector → paste the URL.
- **ChatGPT**: Settings → Apps & Connectors → Advanced → Developer mode → Create → paste the URL.

You'll be asked to sign in to CourseForge and approve access. The assistant then acts **as you, with your role**: a viewer's assistant can read but not change anything.

![AI connections: the MCP URL, personal tokens and your connected apps.](/help/connections.png "AI connections")

## Connect Claude Code or Codex (terminal)

**AI connections** has a **Connect from the terminal** section with these commands, ready to copy with your server's address. In the commands below, `https://your-courseforge/mcp` stands for that address.

**Claude Code**

1. Add CourseForge for all your projects:
   `claude mcp add --transport http --scope user courseforge https://your-courseforge/mcp`
2. Start `claude`, type `/mcp`, choose **courseforge** and **Authenticate** (or run `claude mcp login courseforge`). Sign in to CourseForge in the browser and approve access.
3. `claude mcp list` shows it connected.

**Codex**

1. `codex mcp add courseforge --url https://your-courseforge/mcp`
2. `codex mcp login courseforge`, then sign in and approve in the browser (`--no-browser` prints a link to open elsewhere).
3. `codex mcp list` shows it.

**With a personal token instead** (machines without a browser, scripts): create a token under **Personal token** (it's shown once). The page then shows the exact Claude Code command and the Codex setup with your token filled in:

- Claude Code: add `--header "Authorization: Bearer YOUR_TOKEN"` to the `claude mcp add` command.
- Codex: put the token in an environment variable (`export COURSEFORGE_TOKEN=...`) and add this to `~/.codex/config.toml`:

  ```toml
  [mcp_servers.courseforge]
  url = "https://your-courseforge/mcp"
  bearer_token_env_var = "COURSEFORGE_TOKEN"
  ```

Other MCP clients connect the same way: the URL with browser sign-in (OAuth), or with an `Authorization: Bearer` header.

## What assistants can do

- Create and outline courses; add, edit, move and delete lessons and blocks.
- Write questions, quizzes and question banks; build scenarios with a cast and variables.
- Search free images and add them with credits; upload images from a URL.
- Apply, import and create brand kits (respecting locks).
- Insert and save block templates; set the glossary and footnotes.
- **Check** the course and fix what it finds; take screenshots of lessons to judge the design.
- Import Word, PowerPoint, PDF, Markdown and Rise files as new courses, and translate courses.
- **Show you the course, playable, right in the chat** (see below).
- Create review links, read and resolve comments, and export to any format.

## Prompts that work

- "Read this PDF and build a 5-lesson course for new managers on giving feedback. Use our brand kit, a knowledge check after each key idea, a scenario in lesson 4 and a 6-question quiz at the end. Check it and fix any issues."
- "Go through the review comments on *Safety basics*, make the changes and resolve each comment."
- "Make lesson 2 more visual: replace the long text with cards and a before/after."
- "Translate the course into Spanish as a new course." 

## Previews in the conversation

Ask the assistant to "show me the course". In apps that support interactive previews (MCP Apps), such as Claude and Claude Desktop, the course appears inside the conversation and plays exactly as learners will see it: open lessons, flip cards, answer questions. Use **Full screen** for more room, and **Open in editor** to start polishing.

Elsewhere, the assistant gives you the editor link instead, and it can render lessons as images to check and adjust the design itself.

The preview loads the course and the player from your CourseForge server, so it needs to be reachable from the internet (as it is for Claude to connect at all). Previews aren't reported to an LMS or counted anywhere.

## Staying in control

- Every change is live and undoable; co-editors see the AI's cursor.
- Owners can turn AI access off, or off for viewers, and revoke any connection in [Admin → AI access](/help/admin-settings).
- Revoke your own connections on the **AI connections** page.
- Suspending a member stops their assistants immediately.
