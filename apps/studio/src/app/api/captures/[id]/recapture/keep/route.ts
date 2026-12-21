import { audit } from "@/lib/audit";
import { editErrorResponse } from "@/lib/capture-edits";
import { keepRecapture } from "@/lib/capture-recapture";
import { captureCaller } from "@/lib/web-captures";

/** Keep the recapture waiting on a capture: it becomes the next version → { version }. 409 if the capture changed since. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  return c.run(async () => {
    try {
      const r = await keepRecapture(c.user, id);
      await audit(c.user, "webcapture.recapture-kept", { type: "capture", id }, { version: r.version });
      return Response.json(r);
    } catch (e) {
      return editErrorResponse(e);
    }
  });
}
