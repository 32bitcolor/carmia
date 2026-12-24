import { z } from "zod";
import { prisma } from "../../db";
import { accessibleCourses, listedCourseIds } from "../../access";
import { PUBLIC_URL } from "../../public-url";
import { audit } from "../../audit";
import { OffsetArg, type ToolContext, editorUrl, fail, ok, okList, page } from "../shared";

export function registerImageTools({ user, agent, tool }: ToolContext) {
  tool(
    "list_images",
    {
      title: "Search the image library",
      description:
        "Images in Carmia's library: screenshots (saved from Carmia Capture screens: which screen, the version shown and its latest, when last checked) and uploaded or imported pictures, with their folder, labels, alt text, when they were added, whether they're stale (not updated or checked within the organization's limit) and how many courses use them. Put an image's src in a block's image field. Look at one with view_image. Filter by words, type, folder, labels, freshness, usage and age.",
      inputSchema: {
        query: z.string().optional().describe("Words in the name, alt text, labels or captured screen"),
        kind: z.enum(["all", "screenshots", "uploads"]).default("all"),
        folder_id: z.string().optional().describe("A folder id from list_image_folders, or \"unfiled\" or \"archived\""),
        labels: z.array(z.string()).max(5).optional().describe("Only images with all of these labels"),
        stale: z.boolean().optional().describe("true: only stale images; false: only fresh ones"),
        used: z.boolean().optional().describe("true: only images used in courses; false: only unused ones"),
        added_within_days: z.number().int().min(1).max(3650).optional(),
        sort: z.enum(["added", "added-asc", "stalest", "name", "size"]).default("added"),
        limit: z.number().int().min(1).max(200).default(30),
        offset: OffsetArg,
      },
      annotations: { readOnlyHint: true },
    },
    async (a: { query?: string; kind: "all" | "screenshots" | "uploads"; folder_id?: string; labels?: string[]; stale?: boolean; used?: boolean; added_within_days?: number; sort: "added" | "added-asc" | "stalest" | "name" | "size"; limit: number; offset: number }) => {
      const { loadLibrary } = await import("../../image-library");
      const { parseFilters } = await import("../../image-library-types");
      const f = parseFilters({ q: a.query, type: a.kind === "uploads" ? "images" : a.kind, folder: a.folder_id, label: a.labels, fresh: a.stale === undefined ? undefined : a.stale ? "stale" : "fresh", usage: a.used === undefined ? undefined : a.used ? "used" : "unused", sort: a.sort });
      const lib = await loadLibrary({ ...f, limit: Number.MAX_SAFE_INTEGER });
      const since = a.added_within_days ? Date.now() - a.added_within_days * 86_400_000 : 0;
      const found = lib.items.filter((i) => Date.parse(i.addedAt) >= since);
      const p = page(found, a.offset, a.limit);
      const folders = new Map(lib.folders.map((x) => [x.id, x.name]));
      return okList(
        {
          total: found.length,
          stale_after_days: lib.staleAfterDays,
          images: p.items.map((i) => ({
            id: i.id,
            kind: i.kind,
            name: i.name,
            src: i.src,
            width: i.width,
            height: i.height,
            alt: i.alt,
            labels: i.labels,
            folder: i.folderId ? { id: i.folderId, name: folders.get(i.folderId) } : null,
            added: i.addedAt,
            ...(i.capture && { capture: { id: i.capture.id, name: i.capture.name, version: i.capture.version, latest: i.capture.latest }, last_checked: i.checkedAt }),
            stale: i.stale,
            used_in_courses: i.courses,
            ...(i.archived && { archived: true }),
          })),
          ...(p.next_offset !== undefined && { next_offset: p.next_offset }),
        },
        p.note,
      );
    },
  );

  tool(
    "list_image_folders",
    {
      title: "List image library folders",
      description: "The image library's folders (nested: parent_id), with how many images each holds, and the labels in use with their counts.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const { loadLibrary } = await import("../../image-library");
      const { parseFilters } = await import("../../image-library-types");
      const lib = await loadLibrary({ ...parseFilters({}), limit: 1 });
      return ok({ folders: lib.folders.map((x) => ({ id: x.id, name: x.name, parent_id: x.parentId, images: x.count })), labels: lib.labels, totals: lib.totals });
    },
  );

  tool(
    "view_image",
    {
      title: "Look at an image",
      description: "See a picture from the image library or from a course (its /assets/ address or library id), with its real size, alt text, and where it's used in the courses you can open. Use it before writing alt text, choosing a picture or marking one up (annotate_image).",
      inputSchema: { image: z.string().describe("Its address (/assets/…) or id (i:…)") },
      annotations: { readOnlyHint: true },
    },
    async ({ image }: { image: string }) => {
      const { onePicture, readPicture } = await import("../../picture-sheet");
      const src = image.startsWith("i:") ? `/assets/${image.slice(2)}` : image.replace(/^https?:\/\/[^/]+(?=\/assets\/)/, "");
      const data = await readPicture(src);
      if (!data) return fail("That image isn't in this Carmia's library. list_images finds images; pictures still on other websites can't be shown.");
      const pic = await onePicture(data);
      const key = src.startsWith("/assets/") ? src.slice(8) : null;
      const row = key ? await prisma.asset.findUnique({ where: { key }, select: { name: true, alt: true, labels: true, archivedAt: true } }) : null;
      const { findImageUsage } = await import("../../image-usage");
      const uses = (await findImageUsage([src], [...(await accessibleCourses(user)).keys()])).get(src) ?? [];
      return {
        content: [
          { type: "image", data: pic.data, mimeType: "image/jpeg" },
          ...ok({ src, ...(key && { id: `i:${key}` }), ...(row && { name: row.name, alt: row.alt, labels: row.labels, ...(row.archivedAt && { archived: true }) }), width: pic.width, height: pic.height, ...(pic.shown.width !== pic.width && { shown_at: `${pic.shown.width}×${pic.shown.height}` }), used_in: uses.slice(0, 50).map((u) => ({ course_id: u.courseId, course: u.courseTitle, ...(u.lessonTitle && { lesson: u.lessonTitle }), ...(u.blockId && { block_id: u.blockId }) })) }, pic.shown.width !== pic.width ? "Shown smaller than it is: positions for annotate_image count in its real pixels." : undefined).content,
        ],
      };
    },
  );

  tool(
    "delete_images",
    {
      title: "Delete unused images",
      description: "Delete images from the library for good. Images any course uses are kept and counted, also in courses you can't open. To put images out of the way instead, archive them (organize_images). Confirm with the user first.",
      inputSchema: { image_ids: z.array(z.string()).min(1).max(500).describe("From list_images (used: false finds unused ones)"), confirm_count: z.number().int().describe("How many images you mean to delete, as a safety check") },
      annotations: { destructiveHint: true },
    },
    async ({ image_ids, confirm_count }: { image_ids: string[]; confirm_count: number }) => {
      if (user.role === "VIEWER") return fail("Viewers can't change the image library.");
      const ids = [...new Set(image_ids)];
      if (ids.length !== confirm_count) return fail(`confirm_count doesn't match: you gave ${ids.length} images.`);
      if (ids.some((id) => !id.startsWith("i:"))) return fail("Image ids start with i: (from list_images).");
      const r = await (await import("../../image-library")).deleteUnused(ids);
      if (r.deleted) await audit(user, "images.deleted", { type: "images", label: `${r.deleted} image${r.deleted === 1 ? "" : "s"}` }, { ...r, via: agent });
      return ok({ deleted: r.deleted, kept_in_use: r.inUse });
    },
  );

  tool(
    "update_image_folder",
    {
      title: "Rename, move or delete an image folder",
      description: "Change a folder of the image library: a new name, another parent (null: the top), or delete it. Deleting loses nothing: its images and subfolders move up to the folder above. organize_images makes new folders.",
      inputSchema: { folder_id: z.string(), name: z.string().min(1).max(80).optional(), parent_id: z.string().nullable().optional(), delete: z.boolean().default(false) },
      annotations: { destructiveHint: true },
    },
    async (a: { folder_id: string; name?: string; parent_id?: string | null; delete: boolean }) => {
      if (user.role === "VIEWER") return fail("Viewers can't change the image library.");
      const lib = await import("../../image-library");
      const folders = await prisma.imageFolder.findMany({ select: { id: true } });
      for (const id of [a.folder_id, a.parent_id]) if (id && !folders.some((f) => f.id === id)) return fail(`No image folder with id ${id}. Use list_image_folders.`);
      if (a.delete) {
        const f = await lib.deleteFolder(a.folder_id);
        await audit(user, "images.folder-deleted", { type: "image-folder", id: a.folder_id, label: f.name }, { via: agent });
        return ok({ deleted: a.folder_id });
      }
      if (a.name === undefined && a.parent_id === undefined) return fail("Give name, parent_id or delete.");
      if (a.name !== undefined) await lib.renameFolder(a.folder_id, a.name);
      if (a.parent_id !== undefined) await lib.moveFolder(a.folder_id, a.parent_id);
      return ok({ folder_id: a.folder_id, ...(a.name !== undefined && { name: a.name }), ...(a.parent_id !== undefined && { parent_id: a.parent_id }) });
    },
  );

  tool(
    "annotate_image",
    {
      title: "Annotate an image: arrows, callouts, steps, blur, crop",
      description:
        "Draw on an image in the library, as the image editor does, in the brand kit's colors and font. Positions are the original picture's pixels, from the top left; look at the image first (view_image), and for a captured screen use view_capture's element boxes (a saved capture is usually 2 pixels per captured pixel: compare its width). Marks: arrow and line (x1,y1 tail → x2,y2 point), rect, ellipse, highlight, spotlight (dims everything else), blur (softens; for private details use redact, which covers completely), text and callout (x,y,w; the height follows the words; a callout points at tx,ty), step (a numbered circle centered on x,y). Leave color out for the brand's main color. It makes a new image (mode copy) or takes the old one's place, also in the courses that use it, where each course's owner reviews it (replace). The marks stay editable for people, and calling this again on the result replaces its marks. Look at the result before using it.",
      inputSchema: {
        image: z.string().describe("Its address (/assets/…) or id (i:…)"),
        marks: z
          .array(
            z.object({
              type: z.enum(["arrow", "line", "rect", "ellipse", "highlight", "spotlight", "blur", "redact", "text", "callout", "step"]),
              x: z.number().optional(), y: z.number().optional(), w: z.number().optional(), h: z.number().optional(),
              x1: z.number().optional(), y1: z.number().optional(), x2: z.number().optional(), y2: z.number().optional(),
              tx: z.number().optional(), ty: z.number().optional(),
              text: z.string().max(2000).optional(),
              n: z.number().int().min(1).max(999).optional().describe("step: its number (default: 1, 2, 3… in order)"),
              color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
              size: z.number().optional().describe("text, callout: letter height; step: circle width (px)"),
              width: z.number().optional().describe("Line thickness (px)"),
              fill: z.boolean().optional(),
            }),
          )
          .max(100),
        crop: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).optional(),
        brand_kit_id: z.string().optional().describe("Default: the organization's default kit"),
        mode: z.enum(["copy", "replace"]).default("copy"),
        name: z.string().max(180).optional(),
      },
    },
    async (a: { image: string; marks: Record<string, unknown>[]; crop?: { x: number; y: number; w: number; h: number }; brand_kit_id?: string; mode: "copy" | "replace"; name?: string }) => {
      if (user.role === "VIEWER") return fail("Viewers can't edit images.");
      const { ImageEditError, loadImageEdit, saveImageEdit } = await import("../../image-edit");
      const { Markup, unit } = await import("../../image-markup");
      try {
        const cur = await loadImageEdit(a.image.replace(/^i:/, "").replace(/^.*\/assets\//, ""));
        const kit = a.brand_kit_id ? cur.kits.find((k) => k.id === a.brand_kit_id) : (cur.kits.find((k) => k.isDefault) ?? cur.kits[0]);
        if (a.brand_kit_id && !kit) return fail("There's no brand kit with that id. Use list_brand_kits.");
        const u = unit(cur.markup);
        let step = 0;
        const shapes = a.marks.map((m, i) => ({
          ...(m.type === "text" || m.type === "callout" ? { size: 22 * u, w: 300 * u } : m.type === "step" ? { size: 40 * u, n: ++step } : { width: 6 * u }),
          color: m.type === "redact" ? "#111827" : m.type === "highlight" ? "#fde047" : (kit?.colors[0] ?? "#e11d48"),
          ...(m.type === "blur" && { amount: 9 * u }),
          ...Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined)),
          id: `a${i}`,
        }));
        const parsed = Markup.safeParse({ ...cur.markup, crop: a.crop ?? null, font: kit?.font ?? null, kitId: kit?.id ?? null, shapes });
        if (!parsed.success) {
          const p = parsed.error.issues[0]!;
          return fail(`Mark ${Number(p.path[1] ?? 0) + 1} (${String(a.marks[Number(p.path[1] ?? 0)]?.type ?? "?")}): ${String(p.path[2] ?? "")} ${p.message}. The picture is ${cur.markup.width}×${cur.markup.height} px.`);
        }
        const r = await saveImageEdit(user, cur.key, parsed.data, { mode: a.mode, name: a.name });
        return ok({ src: r.src, name: r.name, width: r.width, height: r.height, courses_updated: r.courses || undefined, courses_skipped: r.skipped || undefined, editor_url: `${PUBLIC_URL}/images/edit/${r.key}` }, `Saved "${r.name}" (${r.width}×${r.height}). Look at it before using it.`);
      } catch (e) {
        if (e instanceof ImageEditError) return fail(e.message);
        throw e;
      }
    },
  );

  tool(
    "organize_images",
    {
      title: "Organize images: folders, labels, alt text, archive",
      description:
        "Editors: file images into a folder (creating it by name if needed, optionally inside a parent), add or remove labels, set alt text or rename one image, or archive/restore. Image ids come from list_images. Doesn't change any course.",
      inputSchema: {
        image_ids: z.array(z.string()).min(1).max(500),
        folder_id: z.string().nullable().optional().describe("Move into this folder; null takes them out of folders"),
        new_folder: z.object({ name: z.string().min(1).max(80), parent_id: z.string().optional() }).optional().describe("Create a folder (or use the existing one with this name there) and move them into it"),
        add_labels: z.array(z.string()).max(10).optional(),
        remove_labels: z.array(z.string()).max(10).optional(),
        archived: z.boolean().optional(),
        alt: z.string().max(500).optional().describe("Alt text (one image only)"),
        name: z.string().max(180).optional().describe("New name (one image only)"),
      },
    },
    async (a: { image_ids: string[]; folder_id?: string | null; new_folder?: { name: string; parent_id?: string }; add_labels?: string[]; remove_labels?: string[]; archived?: boolean; alt?: string; name?: string }) => {
      if (user.role === "VIEWER") return fail("Viewers can't change the image library.");
      const lib = await import("../../image-library");
      let folderId = a.folder_id;
      if (a.new_folder) {
        const existing = await prisma.imageFolder.findFirst({ where: { parentId: a.new_folder.parent_id ?? null, name: { equals: a.new_folder.name.trim(), mode: "insensitive" } } });
        folderId = existing?.id ?? (await lib.createFolder(user, a.new_folder.name, a.new_folder.parent_id)).id;
      }
      if ((a.alt !== undefined || a.name !== undefined) && a.image_ids.length !== 1) return fail("alt and name apply to one image at a time.");
      const count = await lib.organize(a.image_ids, { folderId, addLabels: a.add_labels, removeLabels: a.remove_labels, archived: a.archived });
      if (a.alt !== undefined || a.name !== undefined) await lib.updateItem(a.image_ids[0]!, { alt: a.alt, name: a.name });
      return ok({ updated: count, ...(folderId !== undefined && { folder_id: folderId }) });
    },
  );

  tool(
    "list_image_reviews",
    {
      title: "List image updates waiting for review",
      description:
        "Courses whose images were updated to a newer version and are waiting for review, with each update (image, before and after src, where in the course). A course with pending updates can't be exported to an LMS or published as a live package until its owner (or an organization owner) reviews and signs off in the editor. Sign-off is deliberately a person's decision: assistants can't do it.",
      inputSchema: { course_id: z.string().optional().describe("Only this course") },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id }: { course_id?: string }) => {
      // A named course needs only access; the list shows what the person's own lists do.
      const ids = course_id ? [...(await accessibleCourses(user)).keys()] : await listedCourseIds(user);
      const rows = await prisma.courseImageUpdate.findMany({ where: { status: "pending", courseId: course_id ? course_id : { in: ids } }, orderBy: { createdAt: "asc" } });
      const visible = rows.filter((r) => ids.includes(r.courseId));
      const titles = new Map((await prisma.course.findMany({ where: { id: { in: [...new Set(visible.map((r) => r.courseId))] } }, select: { id: true, title: true } })).map((c) => [c.id, c.title]));
      const byCourse = new Map<string, typeof visible>();
      for (const r of visible) byCourse.set(r.courseId, [...(byCourse.get(r.courseId) ?? []), r]);
      return ok(
        [...byCourse].map(([id, us]) => ({ course_id: id, course: titles.get(id), review_in_editor: `${editorUrl(id)}?images=review`, updates: us.map((u) => ({ image: u.imageName, before: u.fromSrc, after: u.toSrc, places: (u.places as { lessonTitle?: string }[]).map((p) => p.lessonTitle ?? "course settings") })) })),
        byCourse.size ? undefined : "No image updates are waiting for review.",
      );
    },
  );
}
