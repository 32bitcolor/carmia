import { z } from "zod";
import { prisma } from "../../db";
import { accessibleCourses } from "../../access";
import { audit } from "../../audit";
import { PUBLIC_URL } from "../../public-url";
import { type ToolContext, editorUrl, fail, ok } from "../shared";

export function registerScreenshotTools({ user, tool }: ToolContext) {
  /* ---------------------------------------------------------- screenshots */

  const STEP = z.object({ action: z.enum(["goto", "click", "fill", "select", "press", "hover", "scroll", "wait"]), target: z.string().optional().describe("Playwright selector: CSS (#id, .class) or text=Visible text"), value: z.string().optional(), ms: z.number().optional() });
  const RECIPE = {
    name: z.string().describe("What the screenshot shows, e.g. 'Devices list'"),
    url: z.string().describe("Page to open: a path on the app (e.g. /#/devices) or a full address on its allowed domains"),
    steps: z.array(STEP).max(40).optional().describe("Actions before the screenshot (after sign-in), e.g. open a menu or a dialog"),
    width: z.number().int().optional().describe("Window width (default 1440)"),
    height: z.number().int().optional().describe("Window height (default 900)"),
    scale: z.number().optional().describe("Pixel density: 1, 2 (default, retina) or 3"),
    crop: z.string().optional().describe("Selector of the element to frame (default: the whole window)"),
    highlights: z.array(z.object({ target: z.string(), label: z.string().optional(), numbered: z.boolean().optional(), color: z.string().optional() })).max(20).optional().describe("Boxes drawn around elements; numbered ones get 1, 2, 3… callouts"),
    redactions: z.array(z.string()).max(30).optional().describe("Selectors of elements to blur (names, emails, keys)"),
    ignore: z.array(z.string()).max(30).optional().describe("Selectors of dynamic areas (dates, counters) to skip when checking for changes"),
    hide: z.array(z.string()).max(30).optional().describe("Selectors of temporary messaging to hide in this screenshot that the app's automatic cleanup misses (banners, promos)"),
    alt: z.string().optional().describe("Alt text for the image"),
  };
  /** A smaller JPEG of a library image, for the assistant to look at. */
  const previewOf = async (src: string) => {
    const { readFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const { ASSET_DIR } = await import("../../assets");
    const sharp = (await import("sharp")).default;
    const buf = await readFile(join(ASSET_DIR, src.replace(/^\/assets\//, "")));
    return (await sharp(buf).resize({ width: 1280, withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer()).toString("base64");
  };

  tool(
    "list_capture_profiles",
    {
      title: "List apps to screenshot",
      description: "The web apps Carmia can screenshot (capture profiles set up by an organization owner, e.g. a demo tenant's admin portal), with their start address and allowed domains. Use a profile's id with capture_screenshot.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const profiles = await prisma.captureProfile.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, startUrl: true, allowedHosts: true, schedule: true, scheduleHour: true, scheduleDay: true, _count: { select: { recipes: true } } } });
      const { describeSchedule } = await import("@/lib/schedule");
      return ok(profiles.map((p) => ({ id: p.id, name: p.name, start_url: p.startUrl, allowed_domains: p.allowedHosts, screenshots: p._count.recipes, refresh_schedule: describeSchedule(p) })), profiles.length ? undefined : "No apps are set up for screenshots. An organization owner adds them in Admin → Screen capture.");
    },
  );

  tool(
    "capture_screenshot",
    {
      title: "Capture a screenshot of an app",
      description:
        "Sign in to an app (a capture profile) in a headless browser, follow the steps, and save a screenshot to the image library. Returns the image (so you can check it) and its src for add_image or update_block. The recipe is saved, so the screenshot can be refreshed later when the app changes. Tips: wait for something on the page before capturing ({action:'wait', target:'text=Devices'}); highlight what the learner should click, numbered for a sequence; blur personal data. Temporary messaging (pop-ups on arrival, in-app guides, toasts, cookie notices, trial/upgrade banners) is removed automatically when the app's profile has cleanup on; the result lists what was removed. Look at the image: if a banner or pop-up remains, recapture with its selector in hide.",
      inputSchema: { profile_id: z.string(), ...RECIPE },
    },
    async ({ profile_id, ...recipe }: { profile_id: string } & import("../../capture-types").RecipeInput) => {
      if (user.role === "VIEWER") return fail("Your role is Viewer: you can't take screenshots.");
      const { cleanRecipe, captureRecipe } = await import("../../capture");
      const r = await prisma.captureRecipe.create({ data: { ...cleanRecipe(recipe), profileId: profile_id, createdById: user.id } });
      try {
        const shot = await captureRecipe(r.id, user.id);
        await audit(user, "capture.taken", { type: "capture", id: r.id, label: r.name });
        return {
          content: [
            { type: "image", data: await previewOf(shot.src), mimeType: "image/jpeg" },
            { type: "text", text: JSON.stringify({ recipe_id: r.id, src: shot.src, width: shot.width, height: shot.height, version: shot.version, page: shot.pageTitle, alt: r.alt, removed_first: shot.cleaned }) },
          ],
        };
      } catch (e) {
        await prisma.captureRecipe.delete({ where: { id: r.id } }).catch(() => {});
        return fail(e instanceof Error ? e.message : "The capture failed.");
      }
    },
  );

  tool(
    "recapture_screenshot",
    {
      title: "Capture a saved screenshot again",
      description: "Run a saved screenshot recipe again (optionally changing it first) and save the result as its next version. Returns the new image and src. Courses keep using the version they had; image refresh runs (coming) update courses.",
      inputSchema: { recipe_id: z.string(), changes: z.object(RECIPE).partial().optional().describe("Fields to change before capturing") },
    },
    async ({ recipe_id, changes }: { recipe_id: string; changes?: Partial<import("../../capture-types").RecipeInput> }) => {
      if (user.role === "VIEWER") return fail("Your role is Viewer: you can't take screenshots.");
      const { cleanRecipe, captureRecipe } = await import("../../capture");
      const cur = await prisma.captureRecipe.findUnique({ where: { id: recipe_id } });
      if (!cur) return fail("No screenshot recipe with that id.");
      if (changes) await prisma.captureRecipe.update({ where: { id: recipe_id }, data: cleanRecipe({ ...(cur as unknown as import("../../capture-types").RecipeInput), ...changes }) });
      try {
        const shot = await captureRecipe(recipe_id, user.id);
        await audit(user, "capture.taken", { type: "capture", id: recipe_id, label: cur.name });
        return { content: [{ type: "image", data: await previewOf(shot.src), mimeType: "image/jpeg" }, { type: "text", text: JSON.stringify({ recipe_id, src: shot.src, version: shot.version, removed_first: shot.cleaned }) }] };
      } catch (e) {
        return fail(e instanceof Error ? e.message : "The capture failed.");
      }
    },
  );

  tool(
    "list_images",
    {
      title: "Search the image library",
      description:
        "Images in Carmia's library: screenshots (recipe id, app, version, when last checked) and uploaded or imported pictures, with their folder, labels, alt text, when they were added, whether they're stale (not updated or checked within the organization's limit) and how many courses use them. Use an image's src with add_image or in a block's image field. Filter by words, type, folder, labels, freshness, usage and age.",
      inputSchema: {
        query: z.string().optional().describe("Words in the name, alt text, labels, page address or app"),
        kind: z.enum(["all", "screenshots", "uploads"]).default("all"),
        folder_id: z.string().optional().describe("A folder id from list_image_folders, or \"unfiled\" or \"archived\""),
        labels: z.array(z.string()).max(5).optional().describe("Only images with all of these labels"),
        stale: z.boolean().optional().describe("true: only stale images; false: only fresh ones"),
        used: z.boolean().optional().describe("true: only images used in courses; false: only unused ones"),
        added_within_days: z.number().int().min(1).max(3650).optional(),
        sort: z.enum(["added", "added-asc", "updated", "stalest", "name", "size"]).default("added"),
        limit: z.number().int().min(1).max(200).default(30),
      },
      annotations: { readOnlyHint: true },
    },
    async (a: { query?: string; kind: "all" | "screenshots" | "uploads"; folder_id?: string; labels?: string[]; stale?: boolean; used?: boolean; added_within_days?: number; sort: "added" | "added-asc" | "updated" | "stalest" | "name" | "size"; limit: number }) => {
      const { loadLibrary } = await import("../../image-library");
      const { parseFilters } = await import("../../image-library-types");
      const f = parseFilters({ q: a.query, type: a.kind === "uploads" ? "images" : a.kind, folder: a.folder_id, label: a.labels, fresh: a.stale === undefined ? undefined : a.stale ? "stale" : "fresh", usage: a.used === undefined ? undefined : a.used ? "used" : "unused", sort: a.sort });
      const lib = await loadLibrary({ ...f, limit: a.limit });
      let items = lib.items;
      if (a.added_within_days) items = items.filter((i) => Date.now() - Date.parse(i.addedAt) <= a.added_within_days! * 86_400_000);
      const folders = new Map(lib.folders.map((x) => [x.id, x.name]));
      return ok(
        {
          total: lib.total,
          stale_after_days: lib.staleAfterDays,
          images: items.map((i) => ({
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
            ...(i.kind === "screenshot" ? { recipe_id: i.recipeId, app: i.app?.name, version: i.versions, last_checked: i.checkedAt } : {}),
            stale: i.stale,
            used_in_courses: i.courses,
            archived: i.archived,
          })),
        },
        lib.total > items.length ? `Showing ${items.length} of ${lib.total}. Raise limit or narrow the filters for more.` : undefined,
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
    "annotate_image",
    {
      title: "Annotate an image: arrows, callouts, steps, blur, crop",
      description:
        "Draw on an image in the library, as the image editor does, in the brand kit's colors and font. Positions are the original picture's pixels, from the top left; look at the image first, and for a captured screen use view_capture's element boxes (a saved capture is usually 2 pixels per captured pixel: compare its width). Marks: arrow and line (x1,y1 tail → x2,y2 point), rect, ellipse, highlight, spotlight (dims everything else), blur (softens; for private details use redact, which covers completely), text and callout (x,y,w; the height follows the words; a callout points at tx,ty), step (a numbered circle centered on x,y). Leave color out for the brand's main color. It makes a new image (mode copy) or takes the old one's place, also in the courses that use it, where each course's owner reviews it (replace). The marks stay editable for people, and calling this again on the result replaces its marks. Look at the result before using it.",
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
        "Editors: file images into a folder (creating it by name if needed, optionally inside a parent), add or remove labels, set alt text or rename one image, or archive/restore. Image ids come from list_images (\"s:…\" screenshots, \"i:…\" uploads). Doesn't change any course.",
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
    "refresh_screenshots",
    {
      title: "Refresh screenshots and update courses",
      description:
        "Organization owners: capture saved screenshots again (all, one app's, or chosen recipes). Each one that changed beyond the threshold (default 0.002% of pixels, about 100 pixels on a 2x screenshot, outside ignore regions; unchanged pages compare as identical) becomes a new version in the image library, and every course using an older version is updated to it and flagged for its owner to review before publishing. Runs in the background: returns a run id; call get_refresh_report to follow it.",
      inputSchema: { profile_id: z.string().optional(), recipe_ids: z.array(z.string()).max(200).optional(), threshold: z.number().min(0).max(1).optional() },
    },
    async ({ profile_id, recipe_ids, threshold }: { profile_id?: string; recipe_ids?: string[]; threshold?: number }) => {
      if (user.role !== "OWNER") return fail("Only organization owners can refresh screenshots across courses. Use recapture_screenshot for one screenshot.");
      const { startRefresh } = await import("../../capture-refresh");
      const runId = await startRefresh(user, { ...(profile_id && { profileId: profile_id }), ...(recipe_ids?.length && { recipeIds: recipe_ids }) }, threshold ?? 0.00002);
      return ok({ run_id: runId, report: `${PUBLIC_URL}/images/runs/${runId}` }, "Started. Call get_refresh_report with the run id to see progress and results.");
    },
  );

  tool(
    "discover_pages",
    {
      title: "Find an app's pages",
      description:
        "Organization owners: sign in to a capture profile's app and follow its links from the start page to list its pages (address, a suggested screenshot name, and whether it already has a screenshot). Follows links only, never buttons; stays on the profile's allowed domains; never opens sign-out or data-changing links (delete, remove, reset…); pages with ids (one user, one device…) appear once, as an example. Takes up to about two minutes; for big apps use capture_all_pages, which finds pages in the background. Use the result to choose pages for capture_all_pages (urls).",
      inputSchema: {
        profile_id: z.string(),
        max_pages: z.number().int().min(1).max(500).optional().describe("Default 60."),
        max_depth: z.number().int().min(0).max(6).optional().describe("Clicks from the start page. Default 3."),
        exclude: z.array(z.string()).max(30).optional().describe("Skip addresses or link texts matching these (* matches anything), e.g. [\"*/reports/*\", \"#/billing\"]."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ profile_id, max_pages, max_depth, exclude }: { profile_id: string; max_pages?: number; max_depth?: number; exclude?: string[] }) => {
      if (user.role !== "OWNER") return fail("Only organization owners can crawl an app.");
      const { discoverPages } = await import("../../capture");
      const r = await discoverPages(profile_id, { maxPages: max_pages ?? 60, maxDepth: max_depth, exclude, budgetMs: 110_000 });
      return ok(
        { pages: r.pages.map((p) => ({ url: p.url, name: p.name, depth: p.depth, already_captured: p.captured })), stopped_early: r.truncated, links_not_followed: r.skipped },
        r.truncated ? "Stopped at the page or time limit. capture_all_pages without urls finds every page in the background." : undefined,
      );
    },
  );

  tool(
    "capture_all_pages",
    {
      title: "Capture every page of an app",
      description:
        "Organization owners: take a screenshot of every page of a capture profile's app, in the background. Without urls it finds the pages itself (as discover_pages, up to max_pages, default 150); with urls it captures just those. Each page gets its own screenshot recipe in the image library (so refresh runs keep it current); pages that already have one are captured again (refresh_existing, default true) or skipped. Returns a run id: follow it with get_refresh_report. Dialogs, tabs and other states behind clicks still need capture_screenshot with steps.",
      inputSchema: {
        profile_id: z.string(),
        urls: z.array(z.union([z.string(), z.object({ url: z.string(), name: z.string().optional() })])).max(500).optional().describe("Just these pages: addresses, or { url, name } (names from discover_pages make better screenshot names)."),
        max_pages: z.number().int().min(1).max(500).optional(),
        max_depth: z.number().int().min(0).max(6).optional(),
        exclude: z.array(z.string()).max(30).optional(),
        width: z.number().int().min(320).max(3840).optional().describe("Window width, default 1440."),
        height: z.number().int().min(240).max(2400).optional().describe("Window height, default 900."),
        scale: z.union([z.literal(1), z.literal(2)]).optional().describe("Default 2 (sharp on high-resolution screens); 1 makes smaller files."),
        refresh_existing: z.boolean().default(true).describe("Also capture again pages that already have a screenshot (changed ones get a new version and their courses are flagged for review). false: only new pages."),
      },
    },
    async (a: { profile_id: string; refresh_existing?: boolean; urls?: (string | { url: string; name?: string })[]; max_pages?: number; max_depth?: number; exclude?: string[]; width?: number; height?: number; scale?: number }) => {
      if (user.role !== "OWNER") return fail("Only organization owners can capture every page of an app. Use capture_screenshot for one page.");
      const running = await prisma.captureRun.findFirst({ where: { status: "running", startedAt: { gt: new Date(Date.now() - 60 * 60_000) } } });
      if (running) return fail(`A screenshot run is already going (run ${running.id}). Follow it with get_refresh_report, then try again.`);
      const { startCrawl } = await import("../../capture-refresh");
      const runId = await startCrawl(user, a.profile_id, { refreshExisting: a.refresh_existing !== false, urls: a.urls, maxPages: a.max_pages, maxDepth: a.max_depth, exclude: a.exclude, width: a.width, height: a.height, scale: a.scale });
      return ok({ run_id: runId, report: `${PUBLIC_URL}/images/runs/${runId}` }, "Started. Finding pages can take a few minutes, then each page takes a few seconds. Call get_refresh_report with the run id to follow it.");
    },
  );

  tool(
    "inspect_page",
    {
      title: "Inspect a page of an app (find selectors)",
      description:
        "Open a page of a capture profile's app like capture_screenshot does (sign-in, cleanup, steps) and report what it's made of, without taking a screenshot: the element chain under given points (x, y in the window, default 1440×900; it goes into iframes and open shadow roots, and a closed shadow root shows as its host), where given texts appear (main page, each frame, open shadow roots), and the page's frames. Use it to find selectors for steps, hide, crop and highlights, or to see why something isn't removed.",
      inputSchema: {
        profile_id: z.string(),
        url: z.string().describe("Page to open (a path on the app or a full address)"),
        steps: RECIPE.steps,
        points: z.array(z.object({ x: z.number(), y: z.number() })).max(10).optional(),
        texts: z.array(z.string()).max(10).optional(),
        width: z.number().int().min(320).max(3840).optional(),
        height: z.number().int().min(240).max(2400).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (a: { profile_id: string; url: string; steps?: import("../../capture-types").CaptureStep[]; points?: { x: number; y: number }[]; texts?: string[]; width?: number; height?: number }) => {
      if (user.role === "VIEWER") return fail("Your role is Viewer: you can't inspect apps.");
      const { cleanRecipe, inspectPage } = await import("../../capture");
      const r = await inspectPage(a.profile_id, cleanRecipe({ name: "inspect", url: a.url, steps: a.steps, width: a.width, height: a.height }), { points: a.points, texts: a.texts });
      return ok(r);
    },
  );

  tool(
    "get_refresh_report",
    {
      title: "Get a screenshot refresh report",
      description: "A refresh run's report: status, each screenshot (changed with how much, unchanged, new, or failed with why), and the courses updated with their review status (pending, kept, reverted). Without run_id: the latest run.",
      inputSchema: { run_id: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ run_id }: { run_id?: string }) => {
      const run = await prisma.captureRun.findFirst({ where: run_id ? { id: run_id } : undefined, orderBy: { startedAt: "desc" }, include: { updates: true } });
      if (!run) return fail(run_id ? "No refresh run with that id." : "No refresh runs yet.");
      const titles = new Map((await prisma.course.findMany({ where: { id: { in: run.updates.map((u) => u.courseId) } }, select: { id: true, title: true } })).map((c) => [c.id, c.title]));
      return ok({
        run_id: run.id,
        kind: run.trigger === "crawl" ? "capture every page" : run.trigger,
        ...(run.trigger === "crawl" && { pages: (run.scope as { crawl?: unknown }).crawl }),
        status: run.status,
        started: run.startedAt,
        finished: run.finishedAt,
        report: `${PUBLIC_URL}/images/runs/${run.id}`,
        screenshots: run.results,
        course_updates: run.updates.map((u) => ({ course_id: u.courseId, course: titles.get(u.courseId), image: u.recipeName, from: u.fromSrc, to: u.toSrc, places: (u.places as unknown[]).length, review: u.status })),
      });
    },
  );

  tool(
    "list_image_reviews",
    {
      title: "List image updates waiting for review",
      description:
        "Courses whose images were updated by a screenshot refresh run and are waiting for review, with each update (image, before and after src, where in the course). A course with pending updates can't be exported to an LMS or published as a live package until its owner (or an organization owner) reviews and signs off in the editor. Sign-off is deliberately a person's decision: assistants can't do it.",
      inputSchema: { course_id: z.string().optional().describe("Only this course") },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id }: { course_id?: string }) => {
      const ids = [...(await accessibleCourses(user)).keys()];
      const rows = await prisma.courseImageUpdate.findMany({ where: { status: "pending", courseId: course_id ? course_id : { in: ids } }, orderBy: { createdAt: "asc" } });
      const visible = rows.filter((r) => ids.includes(r.courseId));
      const titles = new Map((await prisma.course.findMany({ where: { id: { in: [...new Set(visible.map((r) => r.courseId))] } }, select: { id: true, title: true } })).map((c) => [c.id, c.title]));
      const byCourse = new Map<string, typeof visible>();
      for (const r of visible) byCourse.set(r.courseId, [...(byCourse.get(r.courseId) ?? []), r]);
      return ok(
        [...byCourse].map(([id, us]) => ({ course_id: id, course: titles.get(id), review_in_editor: `${editorUrl(id)}?images=review`, updates: us.map((u) => ({ image: u.recipeName, before: u.fromSrc, after: u.toSrc, places: (u.places as { lessonTitle?: string }[]).map((p) => p.lessonTitle ?? "course settings") })) })),
        byCourse.size ? undefined : "No image updates are waiting for review.",
      );
    },
  );

}
