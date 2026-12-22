import { readCourse } from "@carmia/collab";
import { validateCourse } from "@carmia/quality";
import { z } from "zod";
import { importUrlImage, importUrlMedia } from "../../asset-import";
import { renderLesson } from "../../renderer";
import { contactSheet, importStock, searchStock } from "../../stock";
import { type ToolContext, fail, ok } from "../shared";

export function registerMediaTools({ user, tool, live }: ToolContext) {
  /* ---------------------------------------------------------------- media */

  tool(
    "search_images",
    {
      title: "Search free images",
      description:
        "Search openly licensed images (Openverse, falling back to Wikimedia Commons), limited to licenses that allow commercial use and modification. Returns a numbered contact sheet of the images plus their ids: look at the sheet, pick the image that best fits the lesson, then call add_image with its id. If the result says it fell back to Wikimedia Commons, expect more documentary photos: use concrete, visual queries (\"server racks\", \"padlock\") and skip anything off-topic. source forces one library.",
      inputSchema: { query: z.string().min(1), page: z.number().int().min(1).max(10).default(1), source: z.enum(["auto", "openverse", "commons"]).default("auto").describe("auto tries Openverse first, then Wikimedia Commons") },
      annotations: { readOnlyHint: true },
    },
    async ({ query, page, source }: { query: string; page: number; source: "auto" | "openverse" | "commons" }) => {
      const r = await searchStock(query, page, source);
      const results = r.results.slice(0, 12);
      const listing = ok({
        source: r.source,
        ...(r.fellBack && { note: "Openverse didn't respond, so these results come from Wikimedia Commons. Try again later for Openverse, or keep queries concrete and visual." }),
        results: results.map((x, i) => ({ number: i + 1, id: x.id, title: x.title, size: x.width && x.height ? `${x.width}×${x.height}` : undefined, creator: x.creator, license: x.license })),
      });
      // Show the agent the images themselves (numbered to match), so it can choose by looking.
      const sheet = await contactSheet(results).catch(() => null);
      if (sheet) listing.content.unshift({ type: "image", data: sheet, mimeType: "image/jpeg" });
      return listing;
    },
  );

  tool(
    "add_image",
    { title: "Import a free image", description: "Import a search_images result into this Carmia (with credit and license) and return a Media object to put in a block, e.g. content.image. Improve its alt text to describe what matters in the lesson.", inputSchema: { image_id: z.string().describe("An id from search_images, e.g. ov:… or wm:…") } },
    async ({ image_id }: { image_id: string }) => {
      if (user.role === "VIEWER") return fail("Viewers can't add images.");
      const m = await importStock(image_id, user.id);
      return ok({ src: m.src, alt: m.alt, credit: m.credit, width: m.width, height: m.height });
    },
  );

  tool(
    "upload_image_from_url",
    { title: "Upload image from URL", description: "Download an image from a public https URL into this Carmia and return a Media object. By default it is optimized (resized to 2400 px at most, metadata stripped, WebP). keep_original: store the file exactly as it is (PNG, JPEG, GIF, WebP or AVIF; for screenshots, diagrams or images that must stay pixel-exact; embedded metadata stays). Only use images you have the right to use.", inputSchema: { url: z.string().url(), alt: z.string().default(""), keep_original: z.boolean().default(false) } },
    async ({ url, alt, keep_original }: { url: string; alt: string; keep_original: boolean }) => {
      if (user.role === "VIEWER") return fail("Viewers can't upload.");
      return ok({ ...(await importUrlImage(url, user.id, keep_original)), alt });
    },
  );
  tool(
    "upload_media_from_url",
    {
      title: "Upload media from URL",
      description:
        "Download an audio file (MP3, M4A, OGG, WAV; for audio blocks, narration and canvas audio), a video (MP4, WebM; video blocks, interactive video, canvas video), WebVTT captions (.vtt) or a document learners download (PDF, Office, CSV, ZIP… for the attachment block) from a public https URL into this Carmia. Returns the src path to put in the block. Only use files you have the right to use.",
      inputSchema: { url: z.string().url() },
    },
    async ({ url }: { url: string }) => {
      if (user.role === "VIEWER") return fail("Viewers can't upload.");
      return ok(await importUrlMedia(url, user.id));
    },
  );


  /* -------------------------------------------------------------- quality */

  tool(
    "validate_course",
    { title: "Validate course", description: "Check a course for accessibility problems (missing alt text, captions), broken links and lesson jumps, empty content, and instructional-design issues. Fix errors before sharing; consider warnings and suggestions. It doesn't know what the course should say: for a course built from a source, also use check_against_source.", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => ok(validateCourse(await live(course_id, (doc) => readCourse(doc)))),
  );

  tool(
    "render_preview",
    {
      title: "Preview lesson",
      description: "Screenshot a lesson exactly as learners see it, so you can check layout and visual quality. Long lessons are captured in sections (use `section`).",
      inputSchema: { course_id: z.string(), lesson_id: z.string().optional().describe("Default: first lesson"), device: z.enum(["desktop", "tablet", "mobile"]).default("desktop"), section: z.number().int().min(1).max(10).default(1) },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, lesson_id, device, section }: { course_id: string; lesson_id?: string; device: "desktop" | "tablet" | "mobile"; section: number }) => {
      const course = await live(course_id, (doc) => readCourse(doc));
      const lesson = course.lessons.find((l) => l.id === lesson_id) ?? course.lessons[0]!;
      const shot = await renderLesson(course, lesson.id, device, section);
      return {
        content: [
          { type: "image", data: shot.data, mimeType: "image/jpeg" },
          { type: "text", text: `Lesson "${lesson.title}" on ${device}, section ${section} of ${shot.sections}.${shot.sections > section ? ` Call again with section=${section + 1} to see more.` : ""}` },
        ],
      };
    },
  );

}
