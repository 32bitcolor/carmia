import { currentUser } from "@/lib/auth";
import { serveVersion } from "@/lib/file-review-http";

/** The file of one version, for the studio: GET /api/file-reviews/<id>/file?v=N */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return new Response("Sign in first.", { status: 401 });
  return serveVersion(req, (await params).id, Number(new URL(req.url).searchParams.get("v")) || 1);
}
