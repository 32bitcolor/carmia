import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { TokenAuth } from "../tokens";
import { SERVER_INSTRUCTIONS } from "./guidance";
import { toolContext } from "./shared";
import { registerCourseTools } from "./tools/courses";
import { registerPreviewTools } from "./tools/preview";
import { registerFolderTools } from "./tools/folders";
import { registerBrandTools } from "./tools/brand";
import { registerQuizTools } from "./tools/quizzes";
import { registerContentTools } from "./tools/content";
import { registerDeckTools } from "./tools/deck";
import { registerMediaTools } from "./tools/media";
import { registerCaptureTools } from "./tools/captures";
import { registerCaptureEditingTools } from "./tools/capture-editing";
import { registerScreenshotTools } from "./tools/screenshots";
import { registerDeliveryTools } from "./tools/delivery";
import { registerLmsTools } from "./tools/lms";
import { registerReviewTools } from "./tools/reviews";
import { registerFileReviewTools } from "./tools/file-reviews";

/**
 * The MCP server: one per request, bound to one authenticated user. Each area's tools live in ./tools and are
 * registered here in a fixed order (the order clients list them in); the helpers they share are in ./shared.
 */
export function buildMcpServer(auth: TokenAuth): McpServer {
  const server = new McpServer({ name: "carmia", title: "Carmia", version: "0.2.0" }, { instructions: SERVER_INSTRUCTIONS, capabilities: { tools: {}, prompts: {} } });
  const ctx = toolContext(auth, server);
  registerCourseTools(ctx);
  registerPreviewTools(ctx);
  registerFolderTools(ctx);
  registerBrandTools(ctx);
  registerQuizTools(ctx);
  registerContentTools(ctx);
  registerDeckTools(ctx);
  registerMediaTools(ctx);
  registerCaptureTools(ctx);
  registerCaptureEditingTools(ctx);
  registerScreenshotTools(ctx);
  registerDeliveryTools(ctx);
  registerLmsTools(ctx);
  registerReviewTools(ctx);
  registerFileReviewTools(ctx);

  /* -------------------------------------------------------------- prompts */

  server.registerPrompt(
    "build-course",
    {
      title: "Build a course",
      description: "Turn a topic or source material into a polished, interactive Carmia course.",
      argsSchema: { topic: z.string().describe("What the course teaches"), audience: z.string().optional().describe("Who it's for"), source: z.string().optional().describe("Source material to base it on (text)") },
    },
    ({ topic, audience, source }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Build a Carmia course about: ${topic}${audience ? `\nAudience: ${audience}` : ""}\n\nFirst call get_design_guidance and list_block_types. Plan 3–5 lessons with clear outcomes, then create the course with create_course (complete lessons and blocks in one call), using a variety of blocks, knowledge checks after key ideas, and free images via search_images/add_image with meaningful alt text. Then run validate_course and fix every error, check two lessons with render_preview, and finish by sharing the editor link.${source ? `\n\nSource material:\n${source}` : ""}`,
          },
        },
      ],
    }),
  );

  return server;
}
