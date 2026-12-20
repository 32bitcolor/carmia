import { audit } from "@/lib/audit";
import { checkOps, discardDraft, DRAFT_LIMITS, editErrorResponse, saveDraft } from "@/lib/capture-edits";
import { captureCaller, readBody } from "@/lib/web-captures";

/**
 * Autosave the editor's draft: { baseVersion, ops } → { draft }. 409 { version, draft } when the capture
 * moved on since baseVersion (reload and reapply).
 */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  let body: { baseVersion?: unknown; ops?: unknown };
  try {
    body = JSON.parse(await readBody(req, DRAFT_LIMITS.bytes));
  } catch (e) {
    const big = e instanceof Error && (e.message === "TOO_LARGE" || /maxOutputLength/.test(e.message));
    return Response.json({ error: big ? "Those edits are too large." : "Send { baseVersion, ops }." }, { status: big ? 413 : 400 });
  }
  if (!Number.isInteger(body.baseVersion)) return Response.json({ error: "baseVersion must be the version the edits build on." }, { status: 400 });
  return c.run(async () => {
    try {
      const draft = await saveDraft(c.user, id, body.baseVersion as number, checkOps(body.ops));
      return Response.json({ draft });
    } catch (e) {
      return editErrorResponse(e);
    }
  });
}

/** Discard the draft. */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  return c.run(async () => {
    try {
      if (await discardDraft(id)) await audit(c.user, "webcapture.draft-discarded", { type: "capture", id });
      return new Response(null, { status: 204 });
    } catch (e) {
      return editErrorResponse(e);
    }
  });
}
