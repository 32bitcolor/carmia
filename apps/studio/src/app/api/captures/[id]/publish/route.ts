import { audit } from "@/lib/audit";
import { editErrorResponse, publishDraft } from "@/lib/capture-edits";
import { captureCaller } from "@/lib/web-captures";

/** Publish the draft as a new version: → { version, skipped, published }. 409 when the draft's base is stale. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  return c.run(async () => {
    try {
      const r = await publishDraft(c.user, id);
      if (r.published) await audit(c.user, "webcapture.edited", { type: "capture", id }, { version: r.version, skipped: r.skipped.length || undefined });
      return Response.json(r);
    } catch (e) {
      return editErrorResponse(e);
    }
  });
}
