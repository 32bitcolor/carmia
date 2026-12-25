---
title: Build courses with AI assistants
summary: Connect Claude, ChatGPT, Claude Code or Codex; what they can do; prompts that work; and staying in control.
section: AI assistants
order: 1
---

Carmia speaks the **Model Context Protocol (MCP)**, so AI assistants can create and edit courses directly: outline a course from a PDF, write lessons, add images and questions, apply your brand kit, check the course and export it. Their edits appear live in the editor, marked **(AI)**.

## Connect Claude or ChatGPT

Open **AI connections** in the sidebar and copy the MCP URL.

- **Claude**: Settings → Connectors → Add custom connector → paste the URL.
- **ChatGPT**: Settings → Apps & Connectors → Advanced → Developer mode → Create → paste the URL.

You'll be asked to sign in to Carmia and approve access. The assistant then acts **as you, with your role**: a viewer's assistant can read but not change anything.

![AI connections: the MCP URL, personal tokens and your connected apps.](/help/connections.png "AI connections")

## Connect Claude Code or Codex (terminal)

**AI connections** has a **Connect from the terminal** section with these commands, ready to copy with your server's address. In the commands below, `https://your-carmia/mcp` stands for that address.

**Claude Code**

1. Add Carmia for all your projects:
   `claude mcp add --transport http --scope user carmia https://your-carmia/mcp`
2. Start `claude`, type `/mcp`, choose **carmia** and **Authenticate** (or run `claude mcp login carmia`). Sign in to Carmia in the browser and approve access.
3. `claude mcp list` shows it connected.

**Codex**

1. `codex mcp add carmia --url https://your-carmia/mcp`
2. `codex mcp login carmia`, then sign in and approve in the browser (`--no-browser` prints a link to open elsewhere).
3. `codex mcp list` shows it.

**With a personal token instead** (machines without a browser, scripts): create a token under **Personal token** (it's shown once). The page then shows the exact Claude Code command and the Codex setup with your token filled in:

- Claude Code: add `--header "Authorization: Bearer YOUR_TOKEN"` to the `claude mcp add` command.
- Codex: put the token in an environment variable (`export CARMIA_TOKEN=...`) and add this to `~/.codex/config.toml`:

  ```toml
  [mcp_servers.carmia]
  url = "https://your-carmia/mcp"
  bearer_token_env_var = "CARMIA_TOKEN"
  ```

Other MCP clients connect the same way: the URL with browser sign-in (OAuth), or with an `Authorization: Bearer` header.

## Connect through your company's AI gateway

If your organization uses an MCP gateway such as JumpCloud's AI Gateway, connect your assistant to the **gateway's URL** (for JumpCloud, `https://ai.jumpcloud.com/mcp`), not to Carmia's. You sign in with your company account, and Carmia appears among the gateway's servers with its tool names prefixed (for example `cf`). The assistant still acts as you, with your role. If you see *This tool isn't allowed*, ask your admin to turn your AI client on in the gateway. Admins: see [Setting up JumpCloud](/help/jumpcloud).

## What assistants can do

- **Build**: create courses and microlearning, outline them, and add, edit, move, duplicate and delete lessons and blocks, including several blocks at once. Start lessons from templates; insert, save and delete block templates; build scenarios with a cast and variables, and custom canvases.
- **Edit a small part and leave the rest alone**: one accordion item, one answer of a quiz question, a table's rows and columns, one glossary entry. People working on the same block at the same time keep their changes. Find words anywhere in a course, and replace them everywhere or only in some lessons.
- **Questions**: write knowledge checks, quizzes and question banks, set a quiz's rules (time limit and extra time included), and use, read or contribute to the shared question library.
- **Alt text**: look at every picture in a course that has none and describe them in one go, or mark them decorative.
- **Media**: search free images and add them with credits; bring in pictures, audio, video, captions and downloadable files from a link; add AI narration where your server has a voice. In the image library: look at images, mark them up, file and label them, and delete the ones no course uses.
- **Design**: apply, import, create and delete brand kits (respecting locks); set the theme, fonts (your organization's own included), cover, navigation, format and LMS tracking; keep the glossary, footnotes and the languages of foreign words; choose where links open.
- **Check**: run the course check and fix what it finds; render lessons as pictures to judge the design; compare the course with its [source content](/help/source-content).
- **Versions**: save snapshots before a big change and restore them.
- **Import and translate**: import Word, PowerPoint, PDF, Markdown, HTML and Rise files as new courses; translate courses, a long one in parts.
- **Library**: search courses, make and share folders, move courses, share them, change who can see one, duplicate, and find and restore deleted ones.
- **Review**: create and turn off review links, ask people to review or withdraw a request, read comments, leave their own for the team, reply, and resolve threads.
- **Captured screens**: read and edit [captures](/help/web-captures), see which are getting old, recapture them, set reminders, and bring the courses that use them up to date.
- **Publish**: export to any format; create live LMS packages, share links and LMS links (LTI), publish updates and set their update options.
- **Results**: see how all your courses are doing, then each link's learners, questions and survey answers, and what the room answered when a deck was presented.
- **Notifications**: tell you what needs your attention, and mark it read.
- **Show you the course, playable, right in the chat** (see below).

The full list, with every input, is the [MCP tool reference](/help/mcp-reference).

### What they leave to you

Some things stay in the studio, whatever your role: members and their roles, passwords, two-factor and single sign-on, organization settings, tokens and connections, deleting something for good that's still in Deleted, signing off updated images before a course is published, signing in to an app for server recapture, presenting live, and uploading files from your computer (assistants can fetch them from a link).

## Questions first, then the course

Ask for a new course and a good assistant won't start straight away. Carmia tells it to find out who the course is for, what they should be able to do afterwards and what's behind the request, and to say so if something simpler would work better: a one-page checklist, a live session, or fixing the process. Then it shows you a short plan.

It offers its best guesses, so a quick "yes" is often enough. In a hurry? Say *"just build it"*, and it lists the assumptions it made at the end.

Building from a policy or a procedure? Attach it as [source content](/help/source-content) and ask the assistant to check the course against it.

## Prompts that work

- "Read this PDF and build a 5-lesson course for new managers on giving feedback. Use our brand kit, a knowledge check after each key idea, a scenario in lesson 4 and a 6-question quiz at the end. Check it and fix any issues."
- "Go through the review comments on *Safety basics*, make the changes and resolve each comment."
- "Make lesson 2 more visual: replace the long text with cards and a before/after."
- "Write alt text for every picture in *Safety basics* that has none."
- "In the travel policy course, find every mention of the $50 limit and change it to $75, except in the quiz."
- "What's new for me in Carmia, and which of my courses have the lowest pass rate?"
- "Translate the course into Spanish as a new course."

## Previews in the conversation

Ask the assistant to "show me the course". In apps that support interactive previews (MCP Apps), such as Claude and Claude Desktop, the course appears inside the conversation and plays exactly as learners will see it: open lessons, flip cards, answer questions. Use **Full screen** for more room, and **Open in editor** to start polishing.

Elsewhere, the assistant gives you the editor link instead, and it can render lessons as images to check and adjust the design itself.

The preview loads the course and the player from your Carmia server, so it needs to be reachable from the internet (as it is for Claude to connect at all). Previews aren't reported to an LMS or counted anywhere.

## Staying in control

- Every change is live, and co-editors see the assistant among the people editing. To take back what it did, use [Undo AI change](/help/editor-basics#undo-ai-change) in the editor. Before a big change, ask it to save a snapshot too.
- Each change is made whole or not at all: if part of it doesn't fit, the course stays as it was.
- An assistant opens and changes only what you can. Deleting asks for the exact name, and apps that support it ask you first.
- Owners can turn AI access off, or off for viewers, and revoke any connection in [Admin → AI access](/help/admin-settings).
- Revoke your own connections on the **AI connections** page.
- Suspending a member stops their assistants immediately.
