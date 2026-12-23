import { captureCourseStatus, updateCaptureCourses } from "@/lib/capture-course-updates";
import { captureCaller } from "@/lib/web-captures";
import { errorText } from "@/lib/error-text";

/** Which courses still show an older version of this screen → { version, outdated, courses }. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req);
  if (c instanceof Response) return c;
  return c.run(async () => {
    const s = await captureCourseStatus(id);
    return s ? Response.json(s) : Response.json({ error: "Capture not found." }, { status: 404 });
  });
}

/** Bring those courses up to date (pending image updates for each course's review) → { version, images, courses, skipped }. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  return c.run(async () => {
    try {
      return Response.json(await updateCaptureCourses(c.user, id));
    } catch (e) {
      return Response.json({ error: errorText(e, "That didn't work.") }, { status: 400 });
    }
  });
}
