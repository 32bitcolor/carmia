import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ListToolsResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { TokenAuth } from "../tokens";
import { SERVER_INSTRUCTIONS } from "./guidance";
import { plainSchema } from "./schema-text";
import { toolContext } from "./shared";
import { registerAccountTools } from "./tools/account";
import { registerCourseTools } from "./tools/courses";
import { registerPreviewTools } from "./tools/preview";
import { registerFolderTools } from "./tools/folders";
import { registerBrandTools } from "./tools/brand";
import { registerQuizTools } from "./tools/quizzes";
import { registerContentTools } from "./tools/content";
import { registerEditingTools } from "./tools/editing";
import { registerDeckTools } from "./tools/deck";
import { registerMediaTools } from "./tools/media";
import { registerCaptureTools } from "./tools/captures";
import { registerCaptureEditingTools } from "./tools/capture-editing";
import { registerImageTools } from "./tools/images";
import { registerDeliveryTools } from "./tools/delivery";
import { registerLmsTools } from "./tools/lms";
import { registerReviewTools } from "./tools/reviews";
import { registerFileReviewTools } from "./tools/file-reviews";

/**
 * The MCP server: one per request, bound to one authenticated user. Each area's tools live in ./tools and are
 * registered here in a fixed order (the order clients list them in); the helpers they share are in ./shared.
 */
export function buildMcpServer(auth: TokenAuth): McpServer {
  const server = new McpServer({ name: "carmia", title: "Carmia", version: "0.3.0" }, { instructions: SERVER_INSTRUCTIONS, capabilities: { tools: {}, prompts: {} } });
  const ctx = toolContext(auth, server);
  registerCourseTools(ctx);
  registerPreviewTools(ctx);
  registerFolderTools(ctx);
  registerBrandTools(ctx);
  registerQuizTools(ctx);
  registerContentTools(ctx);
  registerEditingTools(ctx);
  registerDeckTools(ctx);
  registerMediaTools(ctx);
  registerCaptureTools(ctx);
  registerCaptureEditingTools(ctx);
  registerImageTools(ctx);
  registerDeliveryTools(ctx);
  registerLmsTools(ctx);
  registerReviewTools(ctx);
  registerFileReviewTools(ctx);
  registerAccountTools(ctx);

  // The SDK's own list, with each input schema said more briefly.
  const handlers = (server.server as unknown as { _requestHandlers?: Map<string, (req: unknown, extra: unknown) => Promise<unknown>> })._requestHandlers;
  const list = handlers?.get("tools/list");
  if (list)
    handlers!.set("tools/list", async (req, extra) => {
      const r = (await list(req, extra)) as ListToolsResult;
      return { ...r, tools: r.tools.map((t) => ({ ...t, inputSchema: plainSchema(t.inputSchema) })) };
    });

  /* -------------------------------------------------------------- prompts */

  server.registerPrompt(
    "build-course",
    {
      title: "Build a course",
      description: "Turn a topic or source material into a polished, interactive Carmia course: questions first, then a plan, then the course.",
      argsSchema: { topic: z.string().describe("What the course teaches"), audience: z.string().optional().describe("Who it's for"), source: z.string().optional().describe("Source material to base it on (text)") },
    },
    ({ topic, audience, source }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Build a Carmia course about: ${topic}${audience ? `\nAudience: ${audience}` : ""}\n\nFirst call get_design_guidance and list_block_types. Before building, ask me what you still need to know (at most five questions, with your best guess for each), tell me if a course isn't the best answer, and show me a short plan: what people will be able to do, the lessons, and how each is practiced. When I agree, create the course with create_course (complete lessons and blocks in one call), with practice that's about real decisions and free images via search_images/add_image with meaningful alt text.${source ? " Keep the source with the course (add_source_content), then use check_against_source and fix whatever the course drops or changes." : ""} Then run validate_course and fix every error, check two lessons with render_preview, and finish with the editor link, the assumptions you made, and anything I or an expert should confirm.${source ? `\n\nSource material:\n${source}` : ""}`,
          },
        },
      ],
    }),
  );

  return server;
}
