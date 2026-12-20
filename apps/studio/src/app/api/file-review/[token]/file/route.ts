import { serveVersion } from "@/lib/file-review-http";
import { currentFileReviewer, fileReviewByToken } from "@/lib/file-reviews";
import { linkRoute } from "@/lib/org-links";

/** The file, for a reviewer who has started the review: GET /api/file-review/<token>/file?v=N */
async function GET_handler(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await fileReviewByToken((await params).token);
  if ("error" in r) return new Response(r.error, { status: 404 });
  if (!(await currentFileReviewer(r.review.id))) return new Response("Enter your name to open the file.", { status: 401 });
  const v = Number(new URL(req.url).searchParams.get("v")) || r.review.version;
  return serveVersion(req, r.review.id, Math.min(Math.max(1, v), r.review.version));
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const GET = linkRoute("file-review", "token", GET_handler);
