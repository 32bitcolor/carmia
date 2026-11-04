---
title: MCP tool reference
summary: Every tool the CourseForge MCP server offers AI assistants, with its inputs. Generated from the server itself.
section: Developers
order: 70
---

CourseForge's [Model Context Protocol](https://modelcontextprotocol.io) server lets AI assistants build and edit real courses. This page lists every tool, generated from the running server, so it always matches your version.

- **Endpoint:** `https://<your-courseforge>/mcp` (Streamable HTTP, stateless).
- **Authentication:** OAuth 2.1 with dynamic client registration (Claude, ChatGPT and other apps sign in by themselves), or a personal token sent as `Authorization: Bearer cf_…` (Claude Code, scripts). Both are managed under **AI connections**, and an assistant always acts with its member's role.
- **Edits are live:** changes appear immediately in any open editor, labelled with the assistant's name, and go through the same validation as the editor.
- **Interactive preview:** `preview_course` declares an [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview) view (`ui://courseforge/course-preview.html`), so apps that support it show the playable course in the conversation.

Connecting an assistant is covered in [Using AI assistants](/help/ai-assistants). The server also sends instructions and a design guide (`get_design_guidance`) that teach assistants how to build a good course.

## Tools

{{mcp-tools}}
