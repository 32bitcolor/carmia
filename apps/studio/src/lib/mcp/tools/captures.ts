import { z } from "zod";
import { CAPTURE_TRASH_DAYS, CaptureTrashError, deleteCapture, deleteCollection, listDeletedCaptures, restoreCapture, restoreCollection } from "../../capture-trash";
import { prisma } from "../../db";
import { audit } from "../../audit";
import { captureHelpers } from "./capture-helpers";
import { type ToolContext, fail, ok } from "../shared";

export function registerCaptureTools({ user, agent, tool }: ToolContext) {
  /* ------------------------------------------------------- web captures (Carmia Capture) */

  /** Owners, or whoever made it, can delete; anyone but a viewer can rename and reorder (as in the studio). */
  const { mayDelete, noViewers, captureUrl, CAPTURES_HELP, captureLink } = captureHelpers(user);

  tool(
    "list_capture_collections",
    { title: "List capture collections", description: `Collections of web captures: screens of a web app captured as real, editable web pages with the Carmia Capture extension, each click marking the element clicked next. ${CAPTURES_HELP}`, annotations: { readOnlyHint: true } },
    async () => {
      const rows = await prisma.webCaptureCollection.findMany({ orderBy: { updatedAt: "desc" }, take: 200, include: { _count: { select: { captures: { where: { deletedAt: null } } } }, createdBy: { select: { name: true } } } });
      return ok(rows.map((r) => ({ id: r.id, name: r.name, screens: r._count.captures, app_url: r.appUrl || undefined, captured_by: r.createdBy.name, updated_at: r.updatedAt.toISOString(), url: captureUrl(r.id), capture_link: captureLink(r.id) })));
    },
  );

  tool(
    "get_capture_collection",
    { title: "Get capture collection", description: "A collection's screens in order: each screen's page, and what the person clicked next. Look at a screen with view_capture. capture_link starts capturing more into it.", inputSchema: { collection_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ collection_id }: { collection_id: string }) => {
      const col = await prisma.webCaptureCollection.findUnique({ where: { id: collection_id }, include: { createdBy: { select: { name: true } }, captures: { where: { deletedAt: null }, orderBy: { position: "asc" }, select: { id: true, position: true, name: true, url: true, title: true, click: true, version: true, viewport: true, kind: true, recapture: true } } } });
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
      return ok({ id: col.id, name: col.name, app_url: col.appUrl || undefined, captured_by: col.createdBy.name, screens, url: captureUrl(col.id), capture_link: captureLink(col.id), recapture_all_link: `${captureLink(col.id)}?recapture=all` });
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
    { title: "Find captures", description: "Search the words on every captured screen (and screen names and page addresses), e.g. to find the screen with an 'Add user' button.", inputSchema: { query: z.string().min(2) }, annotations: { readOnlyHint: true } },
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
    { title: "Create capture collection", description: `Start an empty collection for the person to capture into (they choose it in the Carmia Capture extension). ${CAPTURES_HELP}`, inputSchema: { name: z.string().min(1).max(200), app_url: z.string().url().optional().describe("The app's address, for reference") } },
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
    { title: "Rename capture collection", description: "Rename a capture collection.", inputSchema: { collection_id: z.string(), name: z.string().min(1).max(200) } },
    async ({ collection_id, name }: { collection_id: string; name: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const col = await prisma.webCaptureCollection.findUnique({ where: { id: collection_id }, select: { id: true } });
      if (!col) return fail(`No capture collection with id ${collection_id}.`);
      await prisma.webCaptureCollection.update({ where: { id: collection_id }, data: { name: name.trim() } });
      return ok({ id: collection_id, name: name.trim() });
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
