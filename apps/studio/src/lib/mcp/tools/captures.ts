import { VIEWPORT_LIMITS } from "@carmia/capture";
import { z } from "zod";
import { CAPTURE_TRASH_DAYS, CaptureTrashError, deleteCapture, deleteCollection, listDeletedCaptures, restoreCapture, restoreCollection } from "../../capture-trash";
import { prisma } from "../../db";
import { audit } from "../../audit";
import { captureHelpers } from "./capture-helpers";
import { OffsetArg, type ToolContext, fail, ok, page } from "../shared";

export function registerCaptureTools({ user, agent, tool }: ToolContext) {
  /* ------------------------------------------------------- web captures (Carmia Capture) */

  /** Owners, or whoever made it, can delete; anyone but a viewer can rename and reorder (as in the studio). */
  const { mayDelete, noViewers, captureUrl, CAPTURES_HELP, captureLink } = captureHelpers(user);

  tool(
    "list_capture_collections",
    { title: "List capture collections", description: `Collections of web captures: screens of a web app captured as real, editable web pages with the Carmia Capture extension, each click marking the element clicked next. ${CAPTURES_HELP}`, inputSchema: { query: z.string().max(200).optional().describe("Words in the name or the app's address"), limit: z.number().int().min(1).max(200).default(100), offset: OffsetArg }, annotations: { readOnlyHint: true } },
    async ({ query, limit, offset }: { query?: string; limit: number; offset: number }) => {
      const words = (query ?? "").split(/\s+/).filter(Boolean).map((w) => ({ contains: w, mode: "insensitive" as const }));
      const rows = await prisma.webCaptureCollection.findMany({ where: { AND: words.map((w) => ({ OR: [{ name: w }, { appUrl: w }] })) }, orderBy: { updatedAt: "desc" }, include: { _count: { select: { captures: { where: { deletedAt: null } } } }, createdBy: { select: { name: true } } } });
      const p = page(rows, offset, limit);
      return ok(p.items.map((r) => ({ id: r.id, name: r.name, screens: r._count.captures, app_url: r.appUrl || undefined, captured_by: r.createdBy.name, updated_at: r.updatedAt.toISOString(), url: captureUrl(r.id), capture_link: captureLink(r.id) })), p.note);
    },
  );

  tool(
    "get_capture_collection",
    { title: "Get capture collection", description: "A collection's screens in order: each screen's page, and what the person clicked next. Look at a screen with view_capture. capture_link starts capturing more into it. Also its settings: screen size, reminders to recapture, the app Carmia's server signs in to, and its schedule and last run (update_capture_collection).", inputSchema: { collection_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ collection_id }: { collection_id: string }) => {
      const col = await prisma.webCaptureCollection.findUnique({ where: { id: collection_id }, include: { createdBy: { select: { name: true } }, appConnection: { select: { id: true, name: true } }, serverRuns: { orderBy: { startedAt: "desc" }, take: 1, select: { id: true, status: true, startedAt: true } }, captures: { where: { deletedAt: null }, orderBy: { position: "asc" }, select: { id: true, position: true, name: true, url: true, title: true, click: true, version: true, viewport: true, kind: true, recapture: true } } } });
      if (!col) return fail(`No capture collection with id ${collection_id}. Use list_capture_collections.`);
      const { captureHtml, describeElement } = await import("../../web-captures");
      const screens = await Promise.all(
        col.captures.map(async (c) => {
          const click = c.click as { cf: string; x: number; y: number } | null;
          const html = click?.cf ? await captureHtml(c.id) : null;
          const clicked_next = !click ? null : click.cf ? { element: (html && describeElement(html, click.cf)) ?? "an element", cf: click.cf } : { element: "a point on the screenshot", at: [click.x, click.y] };
          return { id: c.id, screen: c.position, name: c.name, kind: c.kind === "image" ? "screenshot" : "web", page_url: c.url, page_title: c.title || undefined, viewport: c.viewport, clicked_next, version: c.version, url: captureUrl(col.id, c.id), recapture_link: `${captureLink(col.id)}?recapture=${c.id}`, recapture_waiting: c.recapture !== null || undefined };
        }),
      );
      return ok({ id: col.id, name: col.name, app_url: col.appUrl || undefined, captured_by: col.createdBy.name, screen_size: { width: col.viewportWidth, height: col.viewportHeight }, remind_every_days: col.recaptureEveryDays ?? undefined, app_connection: col.appConnection ?? undefined, server_recapture: col.serverSchedule === "off" ? undefined : col.serverSchedule, last_server_run: col.serverRuns[0] && { run_id: col.serverRuns[0].id, status: col.serverRuns[0].status, started_at: col.serverRuns[0].startedAt.toISOString() }, screens, url: captureUrl(col.id), capture_link: captureLink(col.id), recapture_all_link: `${captureLink(col.id)}?recapture=all` });
    },
  );

  tool(
    "view_capture",
    {
      title: "View capture",
      description: "Look at a captured screen as the person saw it: an image (the element clicked next outlined in coral, unless show_click is false) and an outline of what's visible, one line per element: its data-cf id, kind, text and box [x, y, width, height] in the screen's pixels. The ids name elements exactly, for describing steps and for edits. After editing, look again to check the result: draft true shows the staged (unpublished) edits, version an earlier version. Dates kept up to date show today's dates and scroll settings are applied, as viewers see them.",
      inputSchema: { capture_id: z.string(), show_click: z.boolean().default(true), version: z.number().int().positive().optional().describe("An earlier version (default: the latest)"), draft: z.boolean().default(false).describe("Show the draft: the latest version with the staged edits applied"), recapture: z.boolean().default(false).describe("Show the recapture waiting to be kept (with its carried-over edits)") },
      annotations: { readOnlyHint: true },
    },
    async ({ capture_id, show_click, version, draft, recapture }: { capture_id: string; show_click: boolean; version?: number; draft: boolean; recapture: boolean }) => {
      const cap = await prisma.webCapture.findUnique({ where: { id: capture_id }, include: { collection: { select: { id: true, name: true } } } });
      if (!cap) return fail(`No capture with id ${capture_id}. Use get_capture_collection to find screen ids.`);
      const { captureHtml, describeElement, inlinedCapture } = await import("../../web-captures");
      const { snapshotCapture } = await import("../../renderer");
      if ([draft, !!version, recapture].filter(Boolean).length > 1) return fail("Pass only one of draft, version and recapture.");
      const waiting = recapture ? (await import("../../capture-recapture")).pendingOf(cap.recapture) : null;
      if (recapture && !waiting) return fail("Nothing is waiting for this screen. Recapture it first (its recapture_link from get_capture_collection).");
      const staged = draft ? await (await import("../../capture-edits")).draftHtml(capture_id) : null;
      if (draft && !staged?.draft?.ops.length) return fail("This capture has no draft. Stage edits with save_capture_draft.");
      const html = waiting ? await (await import("../../web-captures")).getHtml(waiting.key) : staged ? staged.html : await captureHtml(capture_id, version);
      if (!html) return fail(version ? `This capture has no version ${version} (latest is ${cap.version}).` : "This capture's page is missing.");
      const click = (waiting ? waiting.click : cap.click) as { cf: string } | null;
      const vp = (waiting ? waiting.viewport : cap.viewport) as { width: number; height: number };
      const { forSnapshot } = await import("@carmia/capture/server");
      const view = forSnapshot(html);
      const baseScroll = waiting ? waiting.scroll : cap.scroll;
      const scroll = [...(Array.isArray(baseScroll) ? (baseScroll as { cf: string; x: number; y: number }[]) : []), ...view.scroll];
      const shot = await snapshotCapture({ html: await inlinedCapture(view.html), viewport: vp, scroll, mark: show_click && click?.cf ? click.cf : null });
      const lines = shot.outline.slice(0, 300).map((o) => `#${o.cf} ${o.kind} “${o.text}” [${o.box.join(", ")}]`);
      const clicked = click?.cf ? describeElement(html, click.cf) : null;
      const head = [
        `Screen ${cap.position} of "${cap.collection.name}": ${cap.name} (${waiting ? `recapture waiting, ${waiting.ops.length} of ${waiting.total} edits carried over` : `version ${version ?? cap.version}`}${staged ? ` + draft of ${staged.draft!.ops.length} edits${staged.skipped.length ? `, ${staged.skipped.length} skipped` : ""}` : ""})`,
        `Page: ${cap.url} (${vp.width}×${vp.height})`,
        clicked ? `Clicked next: ${clicked} (#${click!.cf})${shot.marked ? `, at [${shot.marked.join(", ")}]` : " (not on screen)"}` : "No click recorded for this screen (captured with the Capture button).",
        `Open in Carmia: ${captureUrl(cap.collection.id, cap.id)}`,
      ].join("\n");
      return {
        content: [
          { type: "image", data: shot.image, mimeType: "image/jpeg" },
          { type: "text", text: `${head}\n\nVisible elements (${shot.outline.length}${shot.outline.length > 300 ? ", first 300" : ""}):\n${lines.join("\n")}` },
        ],
      };
    },
  );

  tool(
    "find_captures",
    { title: "Find captures", description: "Search the words on every captured screen (and screen names and page addresses), e.g. to find the screen with an 'Add user' button. Returns up to 30 screens, from the 500 changed last.", inputSchema: { query: z.string().min(2) }, annotations: { readOnlyHint: true } },
    async ({ query }: { query: string }) => {
      const { captureHtml, captureWords } = await import("../../web-captures");
      const q = query.toLowerCase();
      const caps = await prisma.webCapture.findMany({ orderBy: { updatedAt: "desc" }, take: 500, select: { id: true, name: true, url: true, position: true, collection: { select: { id: true, name: true } } } });
      const hits: unknown[] = [];
      for (const c of caps) {
        const meta = `${c.name} ${c.url}`.toLowerCase();
        const words = meta.includes(q) ? "" : captureWords((await captureHtml(c.id)) ?? "", 50_000);
        const at = words.toLowerCase().indexOf(q);
        if (!meta.includes(q) && at < 0) continue;
        hits.push({ capture_id: c.id, collection: c.collection.name, collection_id: c.collection.id, screen: c.position, name: c.name, page_url: c.url, ...(at >= 0 && { context: `…${words.slice(Math.max(0, at - 60), at + q.length + 60)}…` }), url: captureUrl(c.collection.id, c.id) });
        if (hits.length >= 30) break;
      }
      return ok(hits, hits.length ? undefined : `Nothing captured mentions "${query}".`);
    },
  );

  tool(
    "create_capture_collection",
    { title: "Create capture collection", description: `Start an empty collection for the person to capture into (they choose it in the Carmia Capture extension), or for capture_from_server. How capturing works is in list_capture_collections.`, inputSchema: { name: z.string().min(1).max(200), app_url: z.string().url().optional().describe("The app's address, for reference") } },
    async ({ name, app_url }: { name: string; app_url?: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const row = await prisma.webCaptureCollection.create({ data: { name: name.trim(), appUrl: app_url && /^https?:\/\//.test(app_url) ? app_url : "", createdById: user.id } });
      await audit(user, "webcapture.collection-created", { type: "capture-collection", id: row.id, label: row.name }, { via: agent });
      const link = `${captureLink(row.id)}${row.appUrl ? `?url=${encodeURIComponent(row.appUrl)}` : ""}`;
      return ok({ id: row.id, name: row.name, url: captureUrl(row.id), capture_link: link }, `Created "${row.name}". To capture into it, open ${link} in Chrome (with Carmia Capture installed) and select Start capturing.`);
    },
  );

  tool(
    "update_capture_collection",
    {
      title: "Change a capture collection",
      description: "Rename a capture collection, or change how its screens are kept current: the screen size capturing offers, reminders to recapture screens not taken for a while, the app connection Carmia's server signs in with (list_app_connections), and recapturing them all from the server by itself every week or month (results wait for review).",
      inputSchema: {
        collection_id: z.string(),
        name: z.string().min(1).max(200).optional(),
        screen_size: z.object({ width: z.number().int().min(VIEWPORT_LIMITS.minWidth).max(VIEWPORT_LIMITS.maxWidth), height: z.number().int().min(VIEWPORT_LIMITS.minHeight).max(VIEWPORT_LIMITS.maxHeight) }).optional(),
        remind_every_days: z.union([z.literal(30), z.literal(60), z.literal(90), z.literal(180)]).nullable().optional().describe("null: no reminders"),
        app_connection_id: z.string().nullable().optional().describe("null: none"),
        server_recapture: z.enum(["off", "weekly", "monthly"]).optional(),
      },
    },
    async (a: { collection_id: string; name?: string; screen_size?: { width: number; height: number }; remind_every_days?: number | null; app_connection_id?: string | null; server_recapture?: "off" | "weekly" | "monthly" }) => {
      const denied = noViewers();
      if (denied) return denied;
      const col = await prisma.webCaptureCollection.findUnique({ where: { id: a.collection_id }, select: { id: true, name: true, appConnectionId: true } });
      if (!col) return fail(`No capture collection with id ${a.collection_id}. Use list_capture_collections.`);
      const { serverRecaptureOn } = await import("../../app-connections");
      if ((a.app_connection_id || (a.server_recapture && a.server_recapture !== "off")) && !(await serverRecaptureOn())) return fail("Server recapture is off for this organization (an owner turns it on in Admin → Settings).");
      if (a.app_connection_id && !(await prisma.appConnection.findUnique({ where: { id: a.app_connection_id }, select: { id: true } }))) return fail(`No app connection with id ${a.app_connection_id}. Use list_app_connections.`);
      const connection = a.app_connection_id === undefined ? col.appConnectionId : a.app_connection_id;
      if (a.server_recapture && a.server_recapture !== "off" && !connection) return fail("Choose the collection's app first (app_connection_id): the server signs in with it.");
      const data = {
        ...(a.name && { name: a.name.trim() }),
        ...(a.screen_size && { viewportWidth: a.screen_size.width, viewportHeight: a.screen_size.height }),
        ...(a.remind_every_days !== undefined && { recaptureEveryDays: a.remind_every_days, recaptureRemindedAt: null }),
        ...(a.app_connection_id !== undefined && { appConnectionId: a.app_connection_id }),
      };
      if (!Object.keys(data).length && !a.server_recapture) return fail("Nothing to change: give a name or a setting.");
      if (Object.keys(data).length) await prisma.webCaptureCollection.update({ where: { id: col.id }, data });
      if (a.server_recapture) await (await import("../../server-recapture-runs")).setRunSchedule(user, col.id, a.server_recapture);
      const { collection_id: id, ...changed } = a;
      return ok({ id, ...changed, name: a.name?.trim() ?? col.name });
    },
  );

  tool(
    "list_screens_by_age",
    {
      title: "Captured screens by age",
      description: "Which captured screens may no longer match the app: every screen, the longest since it was taken first, with the courses that use it, whether any still shows an older version (update_capture_courses fixes that), and whether a recapture waits for review. Use it to decide what to recapture.",
      inputSchema: { collection_id: z.string().optional(), older_than_days: z.number().int().min(0).default(0), in_courses_only: z.boolean().default(false), behind_only: z.boolean().default(false).describe("Only screens a course shows an older version of"), limit: z.number().int().min(1).max(200).default(50), offset: OffsetArg },
      annotations: { readOnlyHint: true },
    },
    async (a: { collection_id?: string; older_than_days: number; in_courses_only: boolean; behind_only: boolean; limit: number; offset: number }) => {
      const { screensReport } = await import("../../capture-report");
      const { accessibleCourses } = await import("../../access");
      const open = await accessibleCourses(user);
      const rows = (await screensReport({ collectionId: a.collection_id })).filter((r) => r.days >= a.older_than_days && (!a.in_courses_only || r.courses.length) && (!a.behind_only || r.behind));
      const p = page(rows, a.offset, a.limit);
      return ok(
        {
          total: rows.length,
          screens: p.items.map((r) => {
            const courses = r.courses.filter((c) => open.has(c.id));
            return { capture_id: r.id, collection_id: r.collection.id, collection: r.collection.name, screen: r.position, name: r.name, page_url: r.url, days_since_taken: r.days, version: r.version, ...(r.waiting && { recapture_waiting: true }), courses, ...(courses.length < r.courses.length && { other_courses: r.courses.length - courses.length }), ...(r.behind && { courses_showing_older_version: r.behind }), ...(r.livePackages && { live_packages: r.livePackages }) };
          }),
          ...(p.next_offset !== undefined && { next_offset: p.next_offset }),
        },
        rows.length ? p.note : "No screens match.",
      );
    },
  );

  tool(
    "update_capture",
    { title: "Rename or move a captured screen", description: "Give a screen a clearer name (e.g. 'Add user dialog') and/or move it to another position in its collection.", inputSchema: { capture_id: z.string(), name: z.string().min(1).max(200).optional(), screen: z.number().int().positive().optional().describe("New position, 1 = first") } },
    async ({ capture_id, name, screen }: { capture_id: string; name?: string; screen?: number }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await prisma.webCapture.findUnique({ where: { id: capture_id }, select: { id: true, collectionId: true } });
      if (!cap) return fail(`No capture with id ${capture_id}.`);
      if (name) await prisma.webCapture.update({ where: { id: capture_id }, data: { name: name.trim() } });
      if (screen) {
        const ids = (await prisma.webCapture.findMany({ where: { collectionId: cap.collectionId }, orderBy: { position: "asc" }, select: { id: true } })).map((r) => r.id).filter((id) => id !== capture_id);
        ids.splice(Math.min(screen, ids.length + 1) - 1, 0, capture_id);
        // Two passes so the new numbers never collide mid-way.
        await prisma.$transaction([...ids.map((id, i) => prisma.webCapture.update({ where: { id }, data: { position: 10_000 + i } })), ...ids.map((id, i) => prisma.webCapture.update({ where: { id }, data: { position: i + 1 } }))]);
      }
      const now = await prisma.webCapture.findUnique({ where: { id: capture_id }, select: { name: true, position: true } });
      return ok({ id: capture_id, name: now?.name, screen: now?.position });
    },
  );

  tool(
    "delete_capture",
    { title: "Delete a captured screen", description: "Delete one screen from its collection. It can be restored for 30 days (restore_captures), with its versions. Only an owner or whoever captured it can. Confirm with the person first.", inputSchema: { capture_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ capture_id }: { capture_id: string }) => {
      const cap = await prisma.webCapture.findUnique({ where: { id: capture_id }, select: { id: true, name: true, createdById: true, collectionId: true, position: true } });
      if (!cap) return fail(`No capture with id ${capture_id}.`);
      if (!mayDelete(cap.createdById)) return fail("Only an owner or the person who captured it can delete this screen.");
      await deleteCapture(user, capture_id, agent);
      return ok({ deleted: capture_id }, `Deleted screen ${cap.position}, "${cap.name}". It can be restored for ${CAPTURE_TRASH_DAYS} days.`);
    },
  );

  tool(
    "delete_capture_collection",
    { title: "Delete capture collection", description: "Delete a collection and every screen in it. It can be restored for 30 days (restore_captures). Only an owner or whoever made it can. Confirm with the person first.", inputSchema: { collection_id: z.string(), confirm_name: z.string().describe("The collection's exact name, as a safety check") }, annotations: { destructiveHint: true } },
    async ({ collection_id, confirm_name }: { collection_id: string; confirm_name: string }) => {
      const col = await prisma.webCaptureCollection.findUnique({ where: { id: collection_id }, select: { name: true, createdById: true, _count: { select: { captures: { where: { deletedAt: null } } } } } });
      if (!col) return fail(`No capture collection with id ${collection_id}.`);
      if (!mayDelete(col.createdById)) return fail("Only an owner or the person who made this collection can delete it.");
      if (col.name !== confirm_name) return fail(`confirm_name doesn't match. The collection is named "${col.name}".`);
      await deleteCollection(user, collection_id, agent);
      return ok({ deleted: collection_id }, `Deleted "${col.name}" and its ${col._count.captures} screen${col._count.captures === 1 ? "" : "s"}. It can be restored for ${CAPTURE_TRASH_DAYS} days.`);
    },
  );

  tool(
    "restore_captures",
    { title: "Restore deleted captures", description: "Bring back a deleted collection (with its screens) or a deleted screen, within 30 days. With no id: lists what can be restored. Only an owner or whoever made it can.", inputSchema: { collection_id: z.string().optional(), capture_id: z.string().optional() } },
    async ({ collection_id, capture_id }: { collection_id?: string; capture_id?: string }) => {
      try {
        if (collection_id) return ok({ restored: collection_id, url: captureUrl(collection_id) }, `Restored "${(await restoreCollection(user, collection_id, agent)).name}" and its screens.`);
        if (capture_id) {
          const r = await restoreCapture(user, capture_id, agent);
          return ok({ restored: capture_id, position: r.position, url: captureUrl(r.collectionId, capture_id) }, `Restored screen ${r.position}, "${r.name}".`);
        }
      } catch (e) {
        if (e instanceof CaptureTrashError) return fail(e.message);
        throw e;
      }
      const rows = await listDeletedCaptures(user);
      return ok({ deleted: rows.map((r) => ({ kind: r.kind, id: r.id, name: r.name, detail: r.detail, deleted_at: r.deletedAt.toISOString(), days_left: r.left })) }, rows.length ? undefined : "Nothing to restore.");
    },
  );

}
