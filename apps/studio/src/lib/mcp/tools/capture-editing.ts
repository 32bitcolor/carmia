import { z } from "zod";
import { safeFetch } from "../../net";
import { prisma } from "../../db";
import { audit } from "../../audit";
import { PUBLIC_URL } from "../../public-url";
import { captureHelpers } from "./capture-helpers";
import { type ToolContext, fail, ok } from "../shared";

export function registerCaptureEditingTools({ user, agent, tool }: ToolContext) {
  const { noViewers, captureLink } = captureHelpers(user);
  /* ------------------------------------------------------- editing web captures */

  const editUrl = (collectionId: string, captureId: string) => `${PUBLIC_URL}/captures/${collectionId}/${captureId}/edit`;
  const POS = z.enum(["before", "after", "prepend", "append"]);
  const ID = z.string().min(1).max(80).describe("An element's data-cf id, from get_capture_outline");
  /** The edit ops (packages/capture/src/ops.ts), described for assistants. */
  const CaptureOpArg = z.discriminatedUnion("op", [
    z.object({ op: z.literal("TEXT"), id: ID, text: z.string(), field: z.enum(["value", "placeholder"]).optional() }).describe("Replace an element's own text (its child elements stay). On an input or textarea: its value, or with field 'placeholder' its placeholder"),
    z.object({ op: z.literal("HTML"), id: ID, html: z.string() }).describe("Replace an element's inner HTML (sanitized: no script, frames or handlers). New elements get fresh ids; data-cf ids you keep in the markup stay"),
    z.object({ op: z.literal("STYLE"), id: ID, set: z.array(z.object({ property: z.string().describe("CSS name, e.g. background-color, or a custom property --brand"), value: z.string().nullable().describe("null removes it") })).min(1) }).describe("Set or remove inline CSS properties"),
    z.object({ op: z.literal("ATTR"), id: ID, set: z.array(z.object({ name: z.string(), value: z.string().nullable() })).min(1) }).describe("Set or remove attributes (never on* handlers, data-cf or script URLs)"),
    z.object({ op: z.literal("HIDE"), id: ID, hidden: z.boolean() }).describe("Hide (or show again). Appearance only: the content stays in the capture"),
    z.object({ op: z.literal("BLUR"), id: ID, px: z.number().min(0).max(30) }).describe("Blur in px (0 removes). Appearance only: the text stays in the capture and can be read from it. To remove sensitive data use REDACT or DELETE"),
    z.object({ op: z.literal("REDACT"), id: ID }).describe("Rewrite every character of text, input values and alt/title/aria-label/placeholder below the element to placeholder glyphs (Xxxx 000). Removes the data for good; the layout stays"),
    z.object({ op: z.literal("DELETE"), id: ID }).describe("Remove the element and everything in it, for good"),
    z.object({ op: z.literal("DUPLICATE"), id: ID, newId: z.string().describe("The copy's id, by convention `${id}-d1` (then -d2…)") }).describe("Copy the element right after itself; the copy's descendants get ids `${newId}-1`, `-2`…"),
    z.object({ op: z.literal("IMAGE"), id: ID, sha256: z.string().regex(/^[0-9a-f]{64}$/), mime: z.string() }).describe("Point an image at an uploaded image (from upload_capture_image)"),
    z.object({ op: z.literal("BACKGROUND"), id: ID, sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable().describe("null removes the background image"), position: z.string().optional(), size: z.string().optional(), repeat: z.string().optional() }).describe("Background image (from upload_capture_image) and its CSS position/size/repeat"),
    z.object({ op: z.literal("INSERT"), id: ID, position: POS, html: z.string() }).describe("Insert sanitized markup before/after the element or at the start/end inside it (no script, forms or frames). New elements get ids `${id}-i1`, `-i2`…"),
    z.object({ op: z.literal("EMBED"), id: ID, position: POS, url: z.string().url().describe("A YouTube, Vimeo, Loom, Wistia or Vidyard link") }).describe("Insert a video player next to or inside the element"),
    z.object({ op: z.literal("FIND_REPLACE"), kind: z.enum(["text", "image", "color"]), find: z.string().min(1), replace: z.string(), matchCase: z.boolean().optional(), wholeWord: z.boolean().optional() }).describe("Replace across the whole capture. text: visible text, input values, alt/title/aria-label/placeholder and mailto links. image: every use of asset sha256 `find` becomes `replace`. color: every inline or stylesheet color equal to `find` (#hex or rgb()) becomes `replace`. Preview with preview_find_replace"),
    z.object({ op: z.literal("UP_TO_DATE"), id: ID, dateText: z.string().describe("The date exactly as it appears in the element's text"), format: z.string().describe("Its Day.js format, e.g. 'MMM D, YYYY'"), offset: z.object({ unit: z.enum(["hour", "day", "week", "month", "year"]), count: z.number().int().min(0), direction: z.enum(["past", "future"]) }).optional(), rangeStartText: z.string().optional().describe("For a range: the start date's text (the range keeps its length)"), rangeStartFormat: z.string().optional() }).describe("Keep a date current: shown as the viewer's today plus the offset"),
    z.object({ op: z.literal("FORCE_HOVER"), id: ID, on: z.boolean() }).describe("Show the element in its :hover state (e.g. a highlighted menu row)"),
    z.object({ op: z.literal("SCROLL"), id: ID, axis: z.enum(["x", "y"]), offset: z.number().min(0).optional(), lock: z.boolean().optional() }).describe("A scrollable region's starting position in px and/or lock its scrolling"),
    z.object({ op: z.literal("OVERLAY"), id: ID, on: z.boolean() }).describe("Let clicks pass through a blocking overlay (outline flag 'overlay?') to what's behind; on the page's html/body it restores clicks everywhere"),
    z.object({ op: z.literal("TETHER"), id: ID, to: z.string().nullable(), dx: z.number().optional(), dy: z.number().optional() }).describe("Pin a floating element (dropdown, popover) to another element so it moves with it as the page scrolls. to null removes"),
    z.object({ op: z.literal("SCROLL_SYNC"), id: ID, with: z.string().nullable() }).describe("Scroll two regions together. with null removes"),
    z.object({ op: z.literal("ANIMATE_TEXT"), id: ID, delay: z.number().min(0).max(60).nullable() }).describe("Type the element's text out when it comes into view, after delay seconds. null removes"),
  ]);
  const OPS = z.array(CaptureOpArg).min(1).max(500).describe("Edits, applied in order. Ids come from get_capture_outline (or resolve_capture_anchor)");
  // The same edits, checked by the same rules (checkOps), described once: every app reads every tool's inputs.
  const SAME_OPS = z.array(z.record(z.string(), z.unknown())).min(1).max(500).describe("Edits, exactly as apply_capture_edits takes them");
  const EDIT_RULES =
    "HIDE and BLUR only change how it looks: the data stays in the capture. REDACT and DELETE remove it for good (use them for personal data). Edits whose id doesn't exist are skipped and reported, not fatal.";
  const findCapture = async (capture_id: string) => {
    const cap = await prisma.webCapture.findUnique({ where: { id: capture_id }, select: { id: true, name: true, version: true, collectionId: true, draftBase: true, draftOps: true } });
    if (!cap) throw new Error(`No capture with id ${capture_id}. Use get_capture_collection or find_captures to find screen ids.`);
    return cap;
  };
  const edits = () => import("../../capture-edits");
  /** Turn editing errors (conflicts, bad ops) into messages an assistant can act on. */
  const editFail = (e: unknown) => {
    const m = e instanceof Error ? e.message : String(e);
    const v = (e as { data?: { version?: number } })?.data?.version;
    return fail(v !== undefined && v > 0 ? `${m} (current version: ${v})` : m);
  };

  tool(
    "get_capture_outline",
    {
      title: "Get capture outline",
      description:
        "The elements of a captured screen as an indented outline, one line per meaningful element: `#<id> tag(role) \"name\" text \"…\" value \"…\" [flags]`. Ids are the data-cf ids every edit takes. Flags: hidden, blurred, redacted, passthrough, hover, overlay? (looks like an overlay blocking clicks), frame, shadow, date, typing, embed, checked, disabled… Set draft true to see the staged (unpublished) edits, e.g. the ids of inserted elements. Use root to zoom into part of a big page, all to list every element.",
      inputSchema: { capture_id: z.string(), draft: z.boolean().default(false).describe("Outline the draft (staged edits applied) instead of the current version"), root: z.string().optional().describe("Only the subtree under this id"), all: z.boolean().default(false).describe("Every element, not just the meaningful ones"), max_nodes: z.number().int().min(10).max(5000).default(1500) },
      annotations: { readOnlyHint: true },
    },
    async ({ capture_id, draft, root, all, max_nodes }: { capture_id: string; draft: boolean; root?: string; all: boolean; max_nodes: number }) => {
      const cap = await findCapture(capture_id);
      const { outline, outlineText } = await import("@carmia/capture/server");
      const { captureHtml } = await import("../../web-captures");
      const html = draft ? (await (await edits()).draftHtml(capture_id)).html : await captureHtml(capture_id);
      if (!html) return fail("This capture's page is missing.");
      const o = outline(html, { root, all, maxNodes: max_nodes });
      if (root && !o.nodes.length) return fail(`No element with id ${root} in this capture.`);
      const pending = Array.isArray(cap.draftOps) && cap.draftOps.length ? cap.draftOps.length : 0;
      const head = [`Capture "${cap.name}" (${capture_id}), version ${cap.version}${draft ? " + draft" : ""}. ${o.nodes.length} of ${o.total} elements.`, pending && !draft ? `A draft with ${pending} unpublished edit${pending === 1 ? "" : "s"} exists (draft: true shows it).` : ""].filter(Boolean).join(" ");
      return { content: [{ type: "text", text: `${head}\n\n${outlineText(o)}` }], structuredContent: { version: cap.version, draft_edits: pending, total: o.total, truncated: o.truncated } };
    },
  );

  tool(
    "resolve_capture_anchor",
    {
      title: "Find an element in a capture",
      description: "Match a description of an element (\"the Add user button\", \"email field\", 'link \"Devices\"') to ids on a captured screen, best first, with why each matched. Quote the exact text when you know it. Confirm with view_capture when it matters.",
      inputSchema: { capture_id: z.string(), intent: z.string().min(2).max(300), draft: z.boolean().default(false), limit: z.number().int().min(1).max(20).default(5) },
      annotations: { readOnlyHint: true },
    },
    async ({ capture_id, intent, draft, limit }: { capture_id: string; intent: string; draft: boolean; limit: number }) => {
      const cap = await findCapture(capture_id);
      const { outline, resolveAnchor } = await import("@carmia/capture/server");
      const { captureHtml } = await import("../../web-captures");
      const html = draft ? (await (await edits()).draftHtml(capture_id)).html : await captureHtml(capture_id);
      if (!html) return fail("This capture's page is missing.");
      const candidates = resolveAnchor(outline(html, { maxNodes: 20_000 }), intent, limit);
      return ok({ version: cap.version, candidates }, candidates.length ? undefined : "Nothing matched. Try other words, or read get_capture_outline.");
    },
  );

  tool(
    "apply_capture_edits",
    {
      title: "Edit a capture (publish now)",
      description: `Apply edits to a captured screen and publish them at once as a new version (what courses and viewers show). ${EDIT_RULES} Pass expected_version (from get_capture_outline) so you never overwrite someone else's change. To stage edits for a person to review in the editor instead, use save_capture_draft. Check the result with view_capture.`,
      inputSchema: { capture_id: z.string(), ops: OPS, expected_version: z.number().int().positive().optional().describe("Fail if the capture is no longer at this version") },
    },
    async ({ capture_id, ops, expected_version }: { capture_id: string; ops: unknown[]; expected_version?: number }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      const e = await edits();
      try {
        const r = await e.applyAndPublish(user, capture_id, e.checkOps(ops), expected_version);
        await audit(user, "webcapture.edited", { type: "capture", id: capture_id, label: cap.name }, { via: agent, version: r.version, edits: ops.length, skipped: r.skipped.length || undefined });
        return ok(
          { version: r.version, applied: ops.length - r.skipped.length, skipped: r.skipped, ...(r.draftKept && { draft_kept: r.draftKept }), editor_url: editUrl(cap.collectionId, capture_id) },
          `Published version ${r.version}.${r.skipped.length ? ` ${r.skipped.length} edit(s) skipped.` : ""}${r.draftKept ? ` The open draft (${r.draftKept} edits) was kept on top.` : ""} Check it with view_capture.`,
        );
      } catch (err) {
        return editFail(err);
      }
    },
  );

  tool(
    "save_capture_draft",
    {
      title: "Stage capture edits (draft)",
      description: `Add edits to a captured screen's draft without publishing them: the person sees them in the capture editor (editor_url) and publishes or discards them. ${EDIT_RULES} Returns which edits wouldn't apply. See the result with view_capture (draft: true); publish with publish_capture_draft.`,
      inputSchema: { capture_id: z.string(), ops: SAME_OPS, expected_version: z.number().int().positive().optional() },
    },
    async ({ capture_id, ops, expected_version }: { capture_id: string; ops: unknown[]; expected_version?: number }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      const e = await edits();
      try {
        const r = await e.appendToDraft(user, capture_id, e.checkOps(ops), expected_version);
        await audit(user, "webcapture.draft-saved", { type: "capture", id: capture_id, label: cap.name }, { via: agent, edits: ops.length });
        return ok({ base_version: r.version, draft_edits: r.draft.ops.length, skipped: r.skipped, editor_url: editUrl(cap.collectionId, capture_id) }, `Staged ${ops.length - r.skipped.length} edit(s) in the draft (${r.draft.ops.length} in all, not published).`);
      } catch (err) {
        return editFail(err);
      }
    },
  );

  tool(
    "get_capture_draft",
    { title: "Get capture draft", description: "A captured screen's unpublished draft: the edits staged on top of its base version (by the editor or save_capture_draft), or null.", inputSchema: { capture_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ capture_id }: { capture_id: string }) => {
      const cap = await findCapture(capture_id);
      const { version, draft } = await (await edits()).getDraft(capture_id);
      return ok({ version, draft: draft && { base_version: draft.baseVersion, ops: draft.ops, updated_at: draft.updatedAt, stale: draft.baseVersion !== version }, editor_url: editUrl(cap.collectionId, capture_id) });
    },
  );

  tool(
    "discard_capture_draft",
    { title: "Discard capture draft", description: "Throw away a captured screen's unpublished edits (the published versions are untouched). Confirm with the person first if they made the draft.", inputSchema: { capture_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ capture_id }: { capture_id: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      const had = await (await edits()).discardDraft(capture_id);
      if (had) await audit(user, "webcapture.draft-discarded", { type: "capture", id: capture_id, label: cap.name }, { via: agent });
      return ok({ discarded: had }, had ? "Discarded the draft." : "There was no draft.");
    },
  );

  tool(
    "publish_capture_draft",
    { title: "Publish capture draft", description: "Publish a captured screen's draft as a new version (what courses and viewers show), and clear the draft.", inputSchema: { capture_id: z.string() } },
    async ({ capture_id }: { capture_id: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      try {
        const r = await (await edits()).publishDraft(user, capture_id);
        if (!r.published) return ok({ version: r.version, published: false }, "There were no edits to publish.");
        await audit(user, "webcapture.edited", { type: "capture", id: capture_id, label: cap.name }, { via: agent, version: r.version, skipped: r.skipped.length || undefined });
        return ok({ version: r.version, published: true, skipped: r.skipped }, `Published version ${r.version}.`);
      } catch (err) {
        return editFail(err);
      }
    },
  );

  tool(
    "list_capture_versions",
    { title: "List capture versions", description: "A captured screen's versions, newest first: who made each, when, and how (capture, edit, restore, recapture), with the edits in it.", inputSchema: { capture_id: z.string(), include_ops: z.boolean().default(false).describe("Include each version's edit ops") }, annotations: { readOnlyHint: true } },
    async ({ capture_id, include_ops }: { capture_id: string; include_ops: boolean }) => {
      await findCapture(capture_id);
      const rows = await prisma.webCaptureVersion.findMany({ where: { captureId: capture_id }, orderBy: { n: "desc" }, select: { n: true, source: true, ops: true, createdAt: true, createdBy: { select: { name: true, email: true } } } });
      return ok(rows.map((v) => ({ version: v.n, source: v.source, edits: Array.isArray(v.ops) ? v.ops.length : 0, ...(include_ops && { ops: v.ops }), by: v.createdBy.name || v.createdBy.email, at: v.createdAt.toISOString() })));
    },
  );

  tool(
    "restore_capture_version",
    { title: "Restore capture version", description: "Make an earlier version current again, by creating a new version with its page (history is kept, nothing is deleted). An open draft moves onto the new version.", inputSchema: { capture_id: z.string(), version: z.number().int().positive() } },
    async ({ capture_id, version }: { capture_id: string; version: number }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      try {
        const r = await (await edits()).restoreVersion(user, capture_id, version);
        await audit(user, "webcapture.restored", { type: "capture", id: capture_id, label: cap.name }, { via: agent, from: version, version: r.version });
        return ok({ version: r.version }, `Restored version ${version} as version ${r.version}.`);
      } catch (err) {
        return editFail(err);
      }
    },
  );

  tool(
    "get_recapture",
    {
      title: "Get a capture's waiting recapture",
      description: "The recapture waiting on a screen (taken with its recapture_link): when and by whom, how many of its edits carried over to the new screen, and which didn't (their element is gone). Look at it with view_capture(capture_id, recapture: true); compare_url opens the side-by-side compare in Carmia. Then keep_recapture or discard_recapture.",
      inputSchema: { capture_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ capture_id }: { capture_id: string }) => {
      const cap = await findCapture(capture_id);
      const { pendingOf, recaptureSummary } = await import("../../capture-recapture");
      const row = await prisma.webCapture.findUnique({ where: { id: capture_id }, select: { recapture: true, collectionId: true, version: true } });
      const p = pendingOf(row?.recapture);
      if (!p) return ok({ waiting: false, recapture_link: `${captureLink(cap.collectionId)}?recapture=${capture_id}` }, "Nothing is waiting. Recapture the screen with its recapture_link.");
      return ok({ ...recaptureSummary(p), stale: p.base !== row!.version || undefined, compare_url: `${PUBLIC_URL}/captures/${cap.collectionId}/${capture_id}/recapture` });
    },
  );

  tool(
    "list_app_connections",
    {
      title: "List app connections",
      description: "Apps Carmia's server browser can sign in to (server recapture), with their state, and whether you can capture new screens with each (capture_from_server). A signed-out app without a saved sign-in needs a person to sign in at its url.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      const { mayManage, serverRecaptureOn, savedSignInAllowed } = await import("../../app-connections");
      if (user.role === "VIEWER" || !(await serverRecaptureOn())) return fail(user.role === "VIEWER" ? "Viewers can't use app connections." : "Server recapture is off for this organization (an owner turns it on in Admin → Settings).");
      const allowed = await savedSignInAllowed();
      const rows = await prisma.appConnection.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, startUrl: true, allowedHosts: true, status: true, createdById: true, connectedById: true, credentialsAt: true, signInFailedAt: true, collections: { where: { deletedAt: null }, select: { id: true, name: true } } } });
      return ok(rows.map((c) => ({ id: c.id, name: c.name, start_url: c.startUrl, sites: c.allowedHosts, state: c.status === "connected" ? "signed in" : c.status === "expired" ? "signed out" : "never signed in", signs_in_by_itself: allowed && !!c.credentialsAt && !c.signInFailedAt, can_capture: mayManage(user, c) || c.connectedById === user.id, collections: c.collections, url: `${PUBLIC_URL}/captures/connections/${c.id}` })));
    },
  );

  tool(
    "capture_from_server",
    {
      title: "Capture a new screen from Carmia's server",
      description:
        "Capture a screen of a connected app by its address, without Chrome: Carmia's server opens the address with the connection's session (signing in again with its saved sign-in if needed) and adds the screen, as an editable web page, to the end of a collection. It only opens the page: nothing is clicked, so menus and dialogs aren't captured (a person can, in the connection's live view). Pass the address of a page to look at, never one that does something (sign out, delete, approve). The screen shows the real account's data: look at it with view_capture, and replace names, emails and other personal data with apply_capture_edits before it goes in a course. The collection must use the app connection, or none yet (create_capture_collection). If the app signed Carmia out, the result says so with a link: a person must sign in there.",
      inputSchema: { app_connection_id: z.string().describe("From list_app_connections"), collection_id: z.string(), url: z.string().url().describe("The screen's full address, on one of the app's sites"), name: z.string().max(200).optional().describe("The screen's name (default: the page's title)") },
    },
    async ({ app_connection_id, collection_id, url, name }: { app_connection_id: string; collection_id: string; url: string; name?: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const { captureFromServer } = await import("../../server-recapture");
      const r = await captureFromServer(user, app_connection_id, url, { collectionId: collection_id, name });
      if (!r.ok) return fail(r.signedOut && r.connectionId ? `${r.error} Reconnect: ${PUBLIC_URL}/captures/connections/${r.connectionId}?connect=1` : r.error);
      return ok({ id: r.id, name: r.name, missing_files: r.missing, url: `${PUBLIC_URL}${r.url}` }, `Captured "${r.name}". Look at it with view_capture before using it.`);
    },
  );

  tool(
    "recapture_from_server",
    {
      title: "Recapture a screen from Carmia's server",
      description:
        "Server recapture (when the organization has it on and the screen's collection has an app connection that's signed in): Carmia's server opens the screen's address in the app with the saved session and captures it again. Its edits carry over where their elements are found, and it waits like any recapture: check it with get_recapture, then keep_recapture or discard_recapture. A screen reached by clicking (an open menu or dialog) is reached by the clicks recorded with it, only ones that clearly just open something; otherwise the result says where it stopped, and it needs Chrome. If the app signed Carmia out, the result says so with reconnect_url: a person must sign in again there (only they can).",
      inputSchema: { capture_id: z.string() },
    },
    async ({ capture_id }: { capture_id: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      await findCapture(capture_id);
      const { recaptureFromServer } = await import("../../server-recapture");
      const r = await recaptureFromServer(user, capture_id);
      if (!r.ok) return fail(r.signedOut && r.connectionId ? `${r.error} Reconnect: ${PUBLIC_URL}/captures/connections/${r.connectionId}?connect=1` : r.error);
      return ok({ waiting: true, edits: { total: r.total, carried: r.carried, lost: r.lost }, missing_files: r.missing, compare_url: `${PUBLIC_URL}${r.compareUrl}` }, `Recaptured from the server; ${r.carried} of ${r.total} edits carried over. It waits for keep_recapture or discard_recapture.`);
    },
  );

  tool(
    "recapture_collection_from_server",
    {
      title: "Recapture a whole collection from Carmia's server",
      description:
        "Start (or, with run_id, check on) recapturing every screen of a collection from Carmia's server, in the background. Screens that haven't changed are left alone; changed ones wait in review like any recapture (get_recapture, then keep_recapture or discard_recapture). Returns run_id and each screen's state: waiting, changed, unchanged, failed (with why) or skipped. A run takes up to a minute or so per screen: check back rather than waiting. cancel with run_id stops it; screens already done stay.",
      inputSchema: { collection_id: z.string().optional().describe("Start a run for this collection"), run_id: z.string().optional().describe("Check on a run already started"), cancel: z.boolean().default(false).describe("With run_id: stop the run") },
    },
    async ({ collection_id, run_id, cancel }: { collection_id?: string; run_id?: string; cancel: boolean }) => {
      const denied = noViewers();
      if (denied) return denied;
      const { cancelRun, countsOf, itemsOf, RunError, startRun } = await import("../../server-recapture-runs");
      let id = run_id;
      if (cancel && !id) return fail("Give run_id, the run to stop.");
      if (cancel) await cancelRun(user, id!);
      if (!id) {
        if (!collection_id) return fail("Give collection_id to start a run, or run_id to check on one.");
        try {
          id = await startRun(user, collection_id);
        } catch (e) {
          if (e instanceof RunError) return fail(e.message);
          throw e;
        }
      }
      const run = await prisma.serverRecaptureRun.findUnique({ where: { id } });
      if (!run) return fail("No such run.");
      const items = itemsOf(run);
      const c = countsOf(items);
      return ok(
        { run_id: run.id, status: run.status, note: run.note || undefined, counts: c, screens: items.map((i) => ({ capture_id: i.id, position: i.position, name: i.name, state: i.state, why: i.note })), report_url: `${PUBLIC_URL}/captures/${run.collectionId}/runs/${run.id}` },
        run.status === "canceled" ? "The run is stopped." : run.status === "running" ? `Recapturing: ${c.done} of ${c.total} done.` : `${c.changed} changed, ${c.unchanged} unchanged, ${c.failed} not recaptured.`,
      );
    },
  );

  tool(
    "keep_recapture",
    { title: "Keep a recapture", description: "Make the screen's waiting recapture (with its carried-over edits) the current version. The old version stays in the history (restore_capture_version undoes this).", inputSchema: { capture_id: z.string() } },
    async ({ capture_id }: { capture_id: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      try {
        const { keepRecapture } = await import("../../capture-recapture");
        const r = await keepRecapture(user, capture_id);
        await audit(user, "webcapture.recapture-kept", { type: "capture", id: capture_id, label: cap.name }, { via: agent, version: r.version });
        return ok({ version: r.version }, `Kept the recapture as version ${r.version}.`);
      } catch (err) {
        return editFail(err);
      }
    },
  );

  tool(
    "get_capture_courses",
    { title: "Courses showing an older screen", description: "Which of the courses you can open still show an older version of a captured screen (images saved from it with save_capture_as_image before the screen was edited or recaptured), and the screen's current version. Bring them up to date with update_capture_courses.", inputSchema: { capture_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ capture_id }: { capture_id: string }) => {
      await findCapture(capture_id);
      const { captureCourseStatus } = await import("../../capture-course-updates");
      const { accessibleCourses } = await import("../../access");
      const open = await accessibleCourses(user);
      const s = (await captureCourseStatus(capture_id))!;
      const mine = <T extends { id: string }>(list: T[]) => list.filter((c) => open.has(c.id));
      const courses = mine(s.courses);
      return ok({ version: s.version, outdated: s.outdated.map((o) => ({ ...o, courses: mine(o.courses) })).filter((o) => o.courses.length), courses, ...(courses.length < s.courses.length && { other_courses: s.courses.length - courses.length }) });
    },
  );

  tool(
    "update_capture_courses",
    {
      title: "Update courses to a screen's latest version",
      description:
        "After a screen is edited or a recapture is kept: render its current version once per saved image (same name, alt text, folder and click outline) and point every course that used the older image at the new one. Each changed course gets a pending image update that its owner reviews and signs off (the course can't be published to an LMS or a live package until then); after sign-off, publish_live_package sends it to learners. Courses you can't edit are skipped.",
      inputSchema: { capture_id: z.string() },
    },
    async ({ capture_id }: { capture_id: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      await findCapture(capture_id);
      const { updateCaptureCourses } = await import("../../capture-course-updates");
      const { accessibleCourses } = await import("../../access");
      const open = await accessibleCourses(user);
      const { skipped, ...r } = await updateCaptureCourses(user, capture_id);
      const named = skipped.filter((c) => open.has(c.id));
      return ok({ ...r, skipped: named, ...(named.length < skipped.length && { other_skipped: skipped.length - named.length }) }, r.courses.length ? `Updated ${r.courses.length} course(s) to version ${r.version}; each waits for its owner's sign-off.` : "No course needed updating.");
    },
  );

  tool(
    "save_capture_as_image",
    {
      title: "Save a capture as an image",
      description: "Add a captured screen's current (published) version to the image library as a high-resolution image (lossless WebP, edits applied, as people see it), so designers can place it in courses like any image. Returns a Media object (src, alt, width, height) to put in a block, e.g. content.image. It stays linked to the screen; after the screen changes (an edit or a kept recapture), update_capture_courses brings the courses using it up to date.",
      inputSchema: {
        capture_id: z.string(),
        name: z.string().max(180).optional().describe("Library name (default: '<collection> – <screen>')"),
        alt: z.string().max(500).optional().describe("Default alt text (default: the page title or screen name)"),
        folder_id: z.string().optional().describe("An image library folder"),
        show_click: z.boolean().default(false).describe("Outline the element clicked next"),
        scroll_to: z.string().optional().describe("A data-cf id to scroll into view first (say, a row further down a list; get_capture_outline lists them). Default: scrolled as captured"),
      },
    },
    async ({ capture_id, name, alt, folder_id, show_click, scroll_to }: { capture_id: string; name?: string; alt?: string; folder_id?: string; show_click: boolean; scroll_to?: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      const { saveCaptureAsImage, CaptureImageError } = await import("../../capture-image");
      try {
        const r = await saveCaptureAsImage(user, capture_id, { name, alt, folderId: folder_id ?? null, showClick: show_click, show: scroll_to });
        await audit(user, "webcapture.saved-as-image", { type: "capture", id: capture_id, label: cap.name }, { via: agent, key: r.key, version: r.version });
        return ok({ ...r, library_url: `${PUBLIC_URL}/images?open=i:${r.key}` }, `Saved "${r.name}" (${r.width}×${r.height}) to the image library.`);
      } catch (err) {
        return fail(err instanceof CaptureImageError || err instanceof Error ? err.message : String(err));
      }
    },
  );

  tool(
    "discard_recapture",
    { title: "Discard a recapture", description: "Throw away the screen's waiting recapture; the screen stays as it is.", inputSchema: { capture_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ capture_id }: { capture_id: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      await findCapture(capture_id);
      const { discardRecapture } = await import("../../capture-recapture");
      const gone = await discardRecapture(capture_id);
      return ok({ discarded: gone }, gone ? "Discarded the recapture." : "Nothing was waiting.");
    },
  );

  tool(
    "preview_find_replace",
    {
      title: "Preview find and replace in a capture",
      description: "What a FIND_REPLACE edit would change, without changing anything: each match with its element id, where it is (text, value, alt, title, placeholder, href, style, stylesheet, src…) and context. kind text finds words; image finds an asset sha256; color finds a color (#hex or rgb()). Then apply with apply_capture_edits or save_capture_draft and a FIND_REPLACE op.",
      inputSchema: { capture_id: z.string(), kind: z.enum(["text", "image", "color"]), find: z.string().min(1), match_case: z.boolean().default(false), whole_word: z.boolean().default(false), draft: z.boolean().default(false) },
      annotations: { readOnlyHint: true },
    },
    async ({ capture_id, kind, find, match_case, whole_word, draft }: { capture_id: string; kind: "text" | "image" | "color"; find: string; match_case: boolean; whole_word: boolean; draft: boolean }) => {
      const cap = await findCapture(capture_id);
      const { findMatches } = await import("@carmia/capture/server");
      const { captureHtml } = await import("../../web-captures");
      const html = draft ? (await (await edits()).draftHtml(capture_id)).html : await captureHtml(capture_id);
      if (!html) return fail("This capture's page is missing.");
      const r = findMatches(html, kind, find, { matchCase: match_case, wholeWord: whole_word, limit: 200 });
      return ok({ version: cap.version, total: r.total, matches: r.matches }, r.total ? `${r.total} match${r.total === 1 ? "" : "es"}${r.total > r.matches.length ? ` (first ${r.matches.length} shown)` : ""}.` : `No match for "${find}".`);
    },
  );

  tool(
    "upload_capture_image",
    { title: "Upload an image for a capture", description: "Fetch a public https image (PNG, JPEG, GIF, WebP, AVIF or SVG, up to 20 MB) into this organization's capture files. Returns { sha256, mime } for an IMAGE or BACKGROUND edit.", inputSchema: { url: z.string().url() } },
    async ({ url }: { url: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      if (!/^https:\/\//i.test(url.trim())) return fail("Only public https image addresses are allowed.");
      const { storeCaptureImage } = await import("../../web-captures");
      const { CAPTURE_LIMITS } = await import("@carmia/capture");
      const r = await safeFetch(url, { maxBytes: CAPTURE_LIMITS.asset, timeoutMs: 20_000, accept: "image/*" }).catch((e: Error) => {
        throw new Error(/too large/.test(e.message) ? "That image is larger than 20 MB." : e.message);
      });
      const img = await storeCaptureImage(r.body);
      return ok(img, "Use it in an IMAGE op ({ op: \"IMAGE\", id, sha256, mime }) or a BACKGROUND op.");
    },
  );

}
