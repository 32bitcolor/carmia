import { audit } from "@/lib/audit";
import { editErrorResponse, restoreVersion } from "@/lib/capture-edits";
import { captureCaller } from "@/lib/web-captures";

/** Restore version n: a new version with its page (history is kept). → { version } */
export async function POST(req: Request, ctx: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  return c.run(async () => {
    try {
      const r = await restoreVersion(c.user, id, Number(n));
      await audit(c.user, "webcapture.restored", { type: "capture", id }, { from: Number(n), version: r.version });
      return Response.json(r);
    } catch (e) {
      return editErrorResponse(e);
    }
  });
}
