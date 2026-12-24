---
title: MCP tool reference
summary: Every tool the Carmia MCP server offers AI assistants, with its inputs. Generated from the server itself.
section: AI assistants
order: 3
---

Carmia's [Model Context Protocol](https://modelcontextprotocol.io) server lets AI assistants build and edit real courses. This page lists every tool, generated from the running server, so it always matches your version.

- **Endpoint:** `https://<your-carmia>/mcp` (Streamable HTTP, stateless).
- **Authentication:** OAuth 2.1 with dynamic client registration (Claude, ChatGPT and other apps sign in by themselves), or a personal token sent as `Authorization: Bearer cf_…` (Claude Code, scripts). Both are managed under **AI connections**, and an assistant always acts with its member's role.
- **Edits are live:** changes appear immediately in any open editor, labeled with the assistant's name, and go through the same validation as the editor.
- **Whole or not at all:** a call that can't make all of its changes makes none. Fields the course format doesn't have come back as `ignored_fields`.
- **Long lists come in parts:** when there's more, the answer has `next_offset`; pass it back as `offset`.
- **Hints for apps:** every tool says whether it only reads, may delete, can safely be repeated, or reaches other websites, so apps know when to ask you.
- **Interactive preview:** `preview_course` declares an [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview) view (`ui://courseforge/course-preview.html`), so apps that support it show the playable course in the conversation.

Connecting an assistant is covered in [Using AI assistants](/help/ai-assistants). The server also sends instructions and a design guide (`get_design_guidance`) that teach assistants how to build a good course.

## Tools

{{mcp-tools}}
