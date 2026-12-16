import { rm } from "node:fs/promises";
import { currentUser } from "@/lib/auth";
import { fail, receiveUpload } from "@/lib/file-review-http";
import { addFileReviewVersion } from "@/lib/file-reviews";

/** Upload a new version of the file (raw body): POST /api/file-reviews/<id>/versions?name=<filename> */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const up = await receiveUpload(req, user.id);
  if (up instanceof Response) return up;
  try {
    return Response.json({ version: await addFileReviewVersion(user, (await params).id, up) });
  } catch (e) {
    return fail(e, 422);
  } finally {
    await rm(up.tmp, { force: true });
  }
}
