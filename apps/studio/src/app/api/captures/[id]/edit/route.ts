import { editErrorResponse, editState } from "@/lib/capture-edits";
import { captureCaller } from "@/lib/web-captures";

/** Everything the capture editor opens with: the capture, its draft (or null) and its versions (newest first). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req);
  if (c instanceof Response) return c;
  return c.run(async () => {
    try {
      return Response.json(await editState(id), { headers: { "cache-control": "no-store" } });
    } catch (e) {
      return editErrorResponse(e);
    }
  });
}
